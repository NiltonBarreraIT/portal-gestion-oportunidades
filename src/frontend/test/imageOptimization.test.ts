import { describe, expect, it } from 'vitest'
import { optimizeUploadImage } from '../src/imageOptimization'

describe('optimizeUploadImage', () => {
  it('preserves PNG diagrams without lossy conversion', async () => {
    const file = new File([new Uint8Array(2 * 1024 * 1024)], 'diagram.png', {
      type: 'image/png',
    })
    expect(await optimizeUploadImage(file)).toBe(file)
  })

  it('does not process small JPEG files', async () => {
    const file = new File([new Uint8Array(100)], 'photo.jpg', {
      type: 'image/jpeg',
    })
    expect(await optimizeUploadImage(file)).toBe(file)
  })
})
