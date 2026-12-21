// ZIP writing (streaming, via fflate) and an independent ZIP reader used by
// the validator. The reader does NOT reuse the writer: it parses the archive
// from the bytes on disk, so a broken writer cannot hide its own mistakes.
import { Zip, ZipDeflate, ZipPassThrough, Inflate, Deflate } from 'fflate'
import { Sha256 } from './sha256'

// ---------------------------------------------------------------- CRC-32 (ZIP's own checksum)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
export class Crc32 {
  private c = 0xffffffff
  update(d: Uint8Array) {
    let c = this.c
    for (let i = 0; i < d.length; i++) c = CRC_TABLE[(c ^ d[i]) & 0xff] ^ (c >>> 8)
    this.c = c
    return this
  }
  value() {
    return (this.c ^ 0xffffffff) >>> 0
  }
}

/**
 * Collects one table's JSON as COMPRESSED bytes, row by row, while computing
 * its SHA-256, CRC-32 and size. Raw rows are never kept, so memory use is the
 * compressed size of one table (typically a tenth of the raw JSON).
 * If the table must be re-read, the buffer is simply thrown away.
 */
export class TableBuffer {
  private chunks: Uint8Array[] = []
  private deflate = new Deflate({ level: 6 }, (c) => this.chunks.push(c))
  private sha = new Sha256()
  private crc = new Crc32()
  private enc = new TextEncoder()
  size = 0
  compressed = 0
  push(text: string) {
    const b = this.enc.encode(text)
    this.sha.update(b)
    this.crc.update(b)
    this.size += b.length
    this.deflate.push(b)
  }
  finish() {
    this.deflate.push(new Uint8Array(0), true)
    this.compressed = this.chunks.reduce((n, c) => n + c.length, 0)
    return { chunks: this.chunks, size: this.size, crc: this.crc.value(), sha256: this.sha.hex(), compressed: this.compressed }
  }
}

// ---------------------------------------------------------------- sinks
/** Where the ZIP bytes go. Writes are awaited one after another. */
export interface ZipSink {
  kind: 'disk' | 'memory'
  write(chunk: Uint8Array): Promise<void>
  /** Finish and return the finished archive as a Blob/File for validation. */
  close(): Promise<Blob>
  /** Throw away a half-written archive. */
  abort(): Promise<void>
}

/**
 * Keeps the archive in memory (normal download fallback). With `maxBytes`, it stops
 * with a clear error instead of letting the browser tab run out of memory.
 */
export function memorySink(maxBytes = Infinity): ZipSink {
  let parts: BlobPart[] = []
  let size = 0
  return {
    kind: 'memory',
    async write(chunk) {
      size += chunk.length
      if (size > maxBytes) throw new Error(`The backup grew past ${Math.round(maxBytes / 1048576)} MB, the most this browser can safely hold in memory. Use Chrome or Edge on a computer and choose “Save straight to a file”.`)
      parts.push(chunk as BlobPart)
    },
    async close() {
      const b = new Blob(parts, { type: 'application/zip' })
      parts = []
      return b
    },
    async abort() {
      parts = []
    },
  }
}

/** Writes straight to a file the user picked (File System Access API). */
export async function diskSink(handle: FileSystemFileHandle): Promise<ZipSink> {
  const w = await (handle as any).createWritable()
  return {
    kind: 'disk',
    async write(chunk) {
      await w.write(chunk)
    },
    async close() {
      await w.close()
      return handle.getFile()
    },
    async abort() {
      try {
        await w.abort()
      } catch {}
    },
  }
}

// ---------------------------------------------------------------- writer
/** Classic ZIP stores sizes and offsets in 32 bits; keep 32 MB for the directory at the end. */
export const ZIP_MAX_BYTES = 0xffffffff - 32 * 1024 * 1024

export class ZipWriter {
  private zip: Zip
  private chain: Promise<void> = Promise.resolve()
  private failure: unknown = null
  private ended = false
  bytesWritten = 0
  entries = 0

  constructor(private sink: ZipSink, private mtime = new Date()) {
    this.zip = new Zip((err, chunk, final) => {
      if (err) {
        this.failure = err
        return
      }
      if (chunk && chunk.length) {
        const c = chunk
        this.chain = this.chain.then(async () => {
          if (this.failure) return
          try {
            await this.sink.write(c)
            this.bytesWritten += c.length
          } catch (e) {
            this.failure = e
          }
        })
      }
      if (final) this.ended = true
    })
  }

  /** Adds one complete entry. Photos are stored as-is; text is compressed. */
  private ensureRoom(bytes: number) {
    if (this.bytesWritten + bytes > ZIP_MAX_BYTES)
      throw new Error('The backup would be larger than one ZIP file can hold (4 GB). It was stopped instead of producing a damaged file.')
  }

  async add(name: string, data: Uint8Array, compress: boolean) {
    if (this.failure) throw this.failure
    this.ensureRoom(data.length + name.length + 128)
    const f = compress ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name)
    ;(f as any).mtime = this.mtime
    this.zip.add(f)
    f.push(data, true)
    this.entries++
    await this.flush()
  }

  /** Adds an entry whose bytes are already DEFLATE-compressed (from TableBuffer). */
  async addPrecompressed(name: string, t: { chunks: Uint8Array[]; size: number; crc: number }) {
    if (this.failure) throw this.failure
    if (t.size >= 0xffffffff) throw new Error(`Table file ${name} is larger than 4 GB, which one ZIP entry cannot hold.`)
    this.ensureRoom(t.chunks.reduce((n, c) => n + c.length, 0) + name.length + 128)
    const entry: any = {
      filename: name,
      size: t.size,
      crc: t.crc,
      compression: 8,
      mtime: this.mtime,
      ondata: null,
      terminate() {},
    }
    this.zip.add(entry)
    const n = t.chunks.length
    if (!n) entry.ondata(null, new Uint8Array(0), true)
    for (let i = 0; i < n; i++) entry.ondata(null, t.chunks[i], i === n - 1)
    t.chunks.length = 0 // release the compressed table as soon as it is written
    this.entries++
    await this.flush()
  }

  addText(name: string, text: string) {
    return this.add(name, new TextEncoder().encode(text), true)
  }

  async flush() {
    await this.chain
    if (this.failure) throw this.failure
  }

  async finish(): Promise<Blob> {
    this.zip.end()
    await this.flush()
    if (!this.ended) throw new Error('ZIP did not finish cleanly')
    return this.sink.close()
  }

  async abort() {
    try {
      this.zip.terminate()
    } catch {}
    await this.sink.abort()
  }
}

// ---------------------------------------------------------------- reader
export interface ZipEntry {
  name: string
  crc: number
  method: number
  compressedSize: number
  size: number
  localOffset: number
}

const SLICE = 4 * 1024 * 1024
const u16 = (v: DataView, o: number) => v.getUint16(o, true)
const u32 = (v: DataView, o: number) => v.getUint32(o, true)

async function bytes(blob: Blob, start: number, end: number) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer())
}

/** Reads the central directory. Throws a readable error if the file is not a usable ZIP. */
export async function readZipIndex(blob: Blob): Promise<ZipEntry[]> {
  if (blob.size < 22) throw new Error('The file is too small to be a ZIP archive.')
  const tailStart = Math.max(0, blob.size - 65557)
  const tail = await bytes(blob, tailStart, blob.size)
  const tv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tv, i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('No ZIP directory found — the file is incomplete or not a ZIP.')
  const count = u16(tv, eocd + 10)
  const cdSize = u32(tv, eocd + 12)
  const cdOffset = u32(tv, eocd + 16)
  if (cdOffset + cdSize > blob.size) throw new Error('The ZIP directory points past the end of the file (truncated download?).')
  const cd = await bytes(blob, cdOffset, cdOffset + cdSize)
  const v = new DataView(cd.buffer, cd.byteOffset, cd.byteLength)
  const dec = new TextDecoder()
  const out: ZipEntry[] = []
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || u32(v, p) !== 0x02014b50) throw new Error(`ZIP directory entry ${i + 1} is damaged.`)
    const method = u16(v, p + 10)
    const crc = u32(v, p + 16)
    const compressedSize = u32(v, p + 20)
    const size = u32(v, p + 24)
    const nameLen = u16(v, p + 28)
    const extraLen = u16(v, p + 30)
    const commentLen = u16(v, p + 32)
    const localOffset = u32(v, p + 42)
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nameLen))
    out.push({ name, crc, method, compressedSize, size, localOffset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

/** Streams one entry's uncompressed bytes to `onChunk`, a few MB at a time. Returns the byte count. */
export async function readZipEntry(blob: Blob, e: ZipEntry, onChunk: (c: Uint8Array) => void): Promise<number> {
  const head = await bytes(blob, e.localOffset, e.localOffset + 30)
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength)
  if (head.length < 30 || u32(hv, 0) !== 0x04034b50) throw new Error(`Entry “${e.name}” has a damaged header.`)
  const start = e.localOffset + 30 + u16(hv, 26) + u16(hv, 28)
  const end = start + e.compressedSize
  if (end > blob.size) throw new Error(`Entry “${e.name}” is cut off (truncated file).`)
  let total = 0
  const crc = new Crc32()
  if (e.method === 0) {
    for (let o = start; o < end; o += SLICE) {
      const c = await bytes(blob, o, Math.min(end, o + SLICE))
      total += c.length
      crc.update(c)
      onChunk(c)
    }
  } else if (e.method === 8) {
    let err: unknown = null
    const inf = new Inflate((c) => {
      total += c.length
      crc.update(c)
      try {
        onChunk(c)
      } catch (x) {
        err = x
      }
    })
    for (let o = start; o < end; o += SLICE) {
      const c = await bytes(blob, o, Math.min(end, o + SLICE))
      inf.push(c, o + SLICE >= end)
      if (err) throw err
    }
    if (e.compressedSize === 0) inf.push(new Uint8Array(0), true)
  } else {
    throw new Error(`Entry “${e.name}” uses an unsupported compression method (${e.method}).`)
  }
  if (total !== e.size) throw new Error(`Entry “${e.name}” has ${total} bytes, the ZIP directory says ${e.size}.`)
  if (crc.value() !== e.crc) throw new Error(`Entry “${e.name}” fails its ZIP checksum (CRC-32): the data is damaged.`)
  return total
}

export async function readZipText(blob: Blob, e: ZipEntry): Promise<string> {
  const parts: Uint8Array[] = []
  await readZipEntry(blob, e, (c) => parts.push(c.slice()))
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    all.set(p, o)
    o += p.length
  }
  return new TextDecoder().decode(all)
}
