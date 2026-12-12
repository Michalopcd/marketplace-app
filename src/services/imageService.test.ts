// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IMAGE_SERVICE_ERRORS, processImage } from './imageService'
import { FILE_TYPE_ERRORS } from '../utils/imageFileType'
import { MAX_INPUT_FILE_SIZE, MAX_OUTPUT_FILE_SIZE } from '../utils/imageSize'

function jpegBytes(): number[] {
  return [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]
}

function pngBytes(): number[] {
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]
}

function webpBytes(): number[] {
  return [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]
}

function makeFile(bytes: number[], type: string, name: string, size?: number): File {
  const data = new Uint8Array(bytes)
  const file = new File([data], name, { type })
  if (size !== undefined) {
    Object.defineProperty(file, 'size', { value: size })
  }
  return file
}

function makeJpegFile(w = 2000, h = 1500): File {
  void w
  void h
  return makeFile(jpegBytes(), 'image/jpeg', 'photo.jpg')
}

function makePngFile(): File {
  return makeFile(pngBytes(), 'image/png', 'photo.png')
}

function makeWebpFile(): File {
  return makeFile(webpBytes(), 'image/webp', 'photo.webp')
}

let mockBitmapWidth = 2000
let mockBitmapHeight = 1500

const mockClose = vi.fn()

const mockCtx = {
  fillStyle: '',
  fillRect: vi.fn(),
  drawImage: vi.fn(),
}

const mockCanvas = {
  width: 0,
  height: 0,
  getContext: vi.fn(() => mockCtx),
  toBlob: vi.fn(),
}

beforeEach(() => {
  mockBitmapWidth = 2000
  mockBitmapHeight = 1500
  mockClose.mockClear()
  mockCtx.fillRect.mockClear()
  mockCtx.drawImage.mockClear()
  mockCanvas.getContext.mockClear()
  mockCanvas.toBlob.mockClear()

  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
    width: mockBitmapWidth,
    height: mockBitmapHeight,
    close: mockClose,
  }))

  vi.spyOn(document, 'createElement').mockReturnValue(mockCanvas as unknown as HTMLElement)

  mockCanvas.toBlob.mockImplementation((callback: (blob: Blob | null) => void, type: string) => {
    callback(new Blob(['data'], { type }))
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('processImage – validation', () => {
  it('rejects file exceeding 5 MB', async () => {
    const file = makeFile(jpegBytes(), 'image/jpeg', 'big.jpg', MAX_INPUT_FILE_SIZE + 1)
    const result = await processImage(file)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.type).toBe('validation')
      expect(result.error.message).toBe(IMAGE_SERVICE_ERRORS.tooLarge)
    }
  })

  it('rejects file with unsupported format (HEIC)', async () => {
    const heic = [0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]
    const file = makeFile(heic, 'image/heic', 'photo.heic')
    const result = await processImage(file)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.type).toBe('validation')
      expect(result.error.message).toBe(FILE_TYPE_ERRORS.unsupported)
    }
  })

  it('rejects file with mismatched magic bytes', async () => {
    const file = makeFile(pngBytes(), 'image/jpeg', 'fake.jpg')
    const result = await processImage(file)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.type).toBe('validation')
      expect(result.error.message).toBe(FILE_TYPE_ERRORS.mismatch)
    }
  })

  it('rejects empty file', async () => {
    const file = new File([], 'empty.jpg', { type: 'image/jpeg' })
    const result = await processImage(file)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toBe(FILE_TYPE_ERRORS.empty)
    }
  })
})

describe('processImage – corrupt file', () => {
  it('returns processing error when createImageBitmap fails', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')))
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.type).toBe('processing')
      expect(result.error.message).toBe(IMAGE_SERVICE_ERRORS.corrupt)
    }
  })
})

describe('processImage – success', () => {
  it('processes a JPEG and returns WebP', async () => {
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.main).toBeInstanceOf(Blob)
      expect(result.image.thumb).toBeInstanceOf(Blob)
      expect(result.image.mimeType).toBe('image/webp')
      expect(result.image.extension).toBe('webp')
    }
  })

  it('processes a PNG', async () => {
    const result = await processImage(makePngFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.main).toBeInstanceOf(Blob)
      expect(result.image.thumb).toBeInstanceOf(Blob)
    }
  })

  it('processes a WebP', async () => {
    const result = await processImage(makeWebpFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.main).toBeInstanceOf(Blob)
    }
  })

  it('closes bitmap after processing', async () => {
    await processImage(makeJpegFile())
    expect(mockClose).toHaveBeenCalledOnce()
  })

  it('closes bitmap even on canvas error', async () => {
    mockCanvas.toBlob.mockImplementation((cb: (blob: Blob | null) => void) => cb(null))
    const result = await processImage(makeJpegFile())
    expect(mockClose).toHaveBeenCalledOnce()
    expect(result.ok).toBe(false)
  })
})

describe('processImage – dimensions', () => {
  it('scales down image larger than main frame', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
      width: 2400, height: 1800, close: mockClose,
    }))
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.width).toBe(1200)
      expect(result.image.height).toBe(900)
    }
  })

  it('does not upscale small image', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
      width: 300, height: 200, close: mockClose,
    }))
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.width).toBe(300)
      expect(result.image.height).toBe(200)
    }
  })

  it('preserves aspect ratio for wide panorama', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
      width: 6000, height: 1000, close: mockClose,
    }))
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.width).toBe(1200)
      expect(result.image.height).toBe(200)
    }
  })
})

describe('processImage – JPEG fallback', () => {
  it('falls back to JPEG when WebP toBlob returns wrong type', async () => {
    let callCount = 0
    mockCanvas.toBlob.mockImplementation((cb: (blob: Blob | null) => void, type: string) => {
      callCount++
      if (type === 'image/webp') {
        cb(new Blob(['data'], { type: 'image/png' }))
      } else {
        cb(new Blob(['data'], { type: 'image/jpeg' }))
      }
    })
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.image.mimeType).toBe('image/jpeg')
      expect(result.image.extension).toBe('jpg')
    }
    expect(callCount).toBeGreaterThan(2)
  })
})

describe('processImage – output size limit', () => {
  it('rejects when output exceeds 2 MB even after quality reduction', async () => {
    mockCanvas.toBlob.mockImplementation((cb: (blob: Blob | null) => void, type: string) => {
      cb(new Blob([new ArrayBuffer(MAX_OUTPUT_FILE_SIZE + 1)], { type }))
    })
    const result = await processImage(makeJpegFile())
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.type).toBe('processing')
      expect(result.error.message).toBe(IMAGE_SERVICE_ERRORS.outputTooLarge)
    }
  })
})

describe('processImage – transparency', () => {
  it('does not fill white background for PNG (preserves transparency)', async () => {
    mockCtx.fillRect.mockClear()
    await processImage(makePngFile())
    const fillCalls = mockCtx.fillRect.mock.calls.length
    expect(fillCalls).toBe(0)
  })

  it('fills white background for JPEG', async () => {
    mockCtx.fillRect.mockClear()
    await processImage(makeJpegFile())
    const fillCalls = mockCtx.fillRect.mock.calls.length
    expect(fillCalls).toBeGreaterThan(0)
  })
})

describe('IMAGE_SERVICE_ERRORS', () => {
  it('has Polish messages', () => {
    expect(IMAGE_SERVICE_ERRORS.tooLarge).toContain('5 MB')
    expect(IMAGE_SERVICE_ERRORS.outputTooLarge).toContain('2 MB')
    expect(IMAGE_SERVICE_ERRORS.corrupt).toContain('uszkodzony')
  })
})
