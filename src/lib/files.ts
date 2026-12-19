// Shared checks for every image upload (button or drag & drop).

// Formats the project already handles: the browser decodes them, prepareImage()
// resizes/re-encodes, and the "vision" storage bucket accepts the result.
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i
export const ACCEPT = 'image/*,.heic,.heif'
export const MAX_BYTES = 50 * 1024 * 1024 // before optimisation; uploads end up far smaller

export const isImageFile = (f: File) => (f.type ? f.type.startsWith('image/') : IMAGE_EXT.test(f.name)) || IMAGE_EXT.test(f.name)

export interface Checked {
  ok: File[]
  rejected: { name: string; reason: string }[]
}

/** Keep only images of a sensible size, and drop exact duplicates in the same batch. */
export function checkImages(files: File[]): Checked {
  const ok: File[] = []
  const rejected: Checked['rejected'] = []
  const seen = new Set<string>()
  for (const f of files) {
    const key = `${f.name}|${f.size}|${f.lastModified}`
    if (seen.has(key)) continue
    seen.add(key)
    if (!isImageFile(f)) rejected.push({ name: f.name, reason: 'isn’t an image' })
    else if (f.size > MAX_BYTES) rejected.push({ name: f.name, reason: 'is larger than 50 MB' })
    else if (f.size === 0) rejected.push({ name: f.name, reason: 'is empty' })
    else ok.push(f)
  }
  return { ok, rejected }
}

export function rejectionMessage(r: Checked['rejected']) {
  if (!r.length) return ''
  if (r.length === 1) return `“${r[0].name}” ${r[0].reason} — only photos and images can be added (JPEG, PNG, WebP, GIF, HEIC…).`
  return `${r.length} files were skipped because they aren’t images (or are too large).`
}

/** Files from a drop, via DataTransferItemList when available (ignores dragged text/links). */
export function filesFromDataTransfer(dt: DataTransfer | null): File[] {
  if (!dt) return []
  if (dt.items && dt.items.length) {
    const out: File[] = []
    for (const it of Array.from(dt.items)) {
      if (it.kind !== 'file') continue
      const f = it.getAsFile()
      if (f) out.push(f)
    }
    return out
  }
  return Array.from(dt.files ?? [])
}

export const dragHasFiles = (dt: DataTransfer | null) => !!dt && Array.from(dt.types ?? []).includes('Files')

/** Whether the browser can show a preview of this file before it's processed */
export const canPreview = (f: File) => /image\/(jpeg|png|webp|gif|avif|bmp|svg\+xml)/.test(f.type)
