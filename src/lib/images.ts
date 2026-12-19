// Client-side image optimisation: big iPhone photos (often 4–12 MB, sometimes HEIC)
// are decoded by the browser, auto-rotated, resized and re-encoded as JPEG before upload.

export interface PreparedImage {
  blob: Blob
  width: number
  height: number
}

// 2200px is sharper than any phone screen needs; 0.86 keeps JPEG artefacts invisible
const MAX_EDGE = 2200
const QUALITY = 0.86

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This photo format can’t be read by this browser. Try a JPEG or PNG (on iPhone, Safari handles HEIC automatically).'))
    }
    img.src = url
  })
}

export async function prepareImage(file: File, maxEdge = MAX_EDGE): Promise<PreparedImage> {
  const img = await loadImage(file) // browsers apply EXIF orientation to <img>
  const w0 = img.naturalWidth
  const h0 = img.naturalHeight
  const scale = Math.min(1, maxEdge / Math.max(w0, h0))
  const width = Math.round(w0 * scale)
  const height = Math.round(h0 * scale)
  // Keep small GIF/PNG/WebP as-is when no resize needed (preserves transparency/animation)
  if (scale === 1 && file.size < 900_000 && /image\/(png|gif|webp|jpeg)/.test(file.type)) {
    return { blob: file, width, height }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, width, height)
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not process image'))), 'image/jpeg', QUALITY),
  )
  return { blob, width, height }
}

export function imagePath(folder: string, blob: Blob) {
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/gif' ? 'gif' : blob.type === 'image/webp' ? 'webp' : 'jpg'
  const d = new Date()
  return `${folder}/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${ext}`
}
