const MINIMUM_SIZE = 1024 * 1024
const MAX_EDGE = 1920
const JPEG_QUALITY = 0.82

export async function optimizeUploadImage(file: File): Promise<File> {
  if (file.type !== 'image/jpeg' || file.size < MINIMUM_SIZE) return file
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error("Canvas unavailable")
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    )
    if (!blob) throw new Error("JPEG encoding failed")
    if (blob.size >= file.size) return file
    return new File([blob], file.name, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    })
  } catch {
    console.warn("No se pudo optimizar la imagen. Se usará el archivo original.")
    return file
  } finally {
    bitmap?.close()
  }
}
