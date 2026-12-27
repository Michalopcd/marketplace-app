import { describe, expect, it } from 'vitest'
import {
  detectMimeFromBytes,
  FILE_TYPE_ERRORS,
  SUPPORTED_MIMES,
  validateFileType,
} from './imageFileType'

function makeFile(bytes: number[], type: string, name = 'test.jpg'): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

function jpegHeader(): number[] {
  return [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]
}

function pngHeader(): number[] {
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]
}

function webpHeader(): number[] {
  // RIFF....WEBP
  return [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]
}

function heicHeader(): number[] {
  // ....ftypheic
  return [0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]
}

describe('SUPPORTED_MIMES', () => {
  it('contains the three accepted types', () => {
    expect(SUPPORTED_MIMES).toEqual(['image/jpeg', 'image/png', 'image/webp'])
  })
})

describe('detectMimeFromBytes', () => {
  it('detects JPEG', () => {
    expect(detectMimeFromBytes(new Uint8Array(jpegHeader()))).toBe('image/jpeg')
  })

  it('detects PNG', () => {
    expect(detectMimeFromBytes(new Uint8Array(pngHeader()))).toBe('image/png')
  })

  it('detects WebP', () => {
    expect(detectMimeFromBytes(new Uint8Array(webpHeader()))).toBe('image/webp')
  })

  it('detects HEIC', () => {
    expect(detectMimeFromBytes(new Uint8Array(heicHeader()))).toBe('image/heic')
  })

  it('returns null for unknown format', () => {
    expect(detectMimeFromBytes(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBeNull()
  })

  it('returns null for too-short header', () => {
    expect(detectMimeFromBytes(new Uint8Array([0xff, 0xd8]))).toBeNull()
  })

  it('returns null for empty buffer', () => {
    expect(detectMimeFromBytes(new Uint8Array([]))).toBeNull()
  })
})

describe('validateFileType', () => {
  it('accepts valid JPEG', async () => {
    const result = await validateFileType(makeFile(jpegHeader(), 'image/jpeg', 'photo.jpg'))
    expect(result).toEqual({ valid: true, mime: 'image/jpeg' })
  })

  it('accepts valid PNG', async () => {
    const result = await validateFileType(makeFile(pngHeader(), 'image/png', 'photo.png'))
    expect(result).toEqual({ valid: true, mime: 'image/png' })
  })

  it('accepts valid WebP', async () => {
    const result = await validateFileType(makeFile(webpHeader(), 'image/webp', 'photo.webp'))
    expect(result).toEqual({ valid: true, mime: 'image/webp' })
  })

  it('rejects HEIC with unsupported message', async () => {
    const result = await validateFileType(makeFile(heicHeader(), 'image/heic', 'photo.heic'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.unsupported })
  })

  it('rejects fake JPG (PNG bytes with image/jpeg type)', async () => {
    const result = await validateFileType(makeFile(pngHeader(), 'image/jpeg', 'fake.jpg'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.mismatch })
  })
  it('rejects JPEG bytes with PNG extension', async () => {
  const file = makeFile(
    jpegHeader(),
    'image/jpeg',
    'photo.png',
  )

  expect(await validateFileType(file)).toEqual({
    valid: false,
    reason: FILE_TYPE_ERRORS.mismatch,
  })
})

it('rejects PNG bytes with JPG extension', async () => {
  const file = makeFile(
    pngHeader(),
    'image/png',
    'photo.jpg',
  )

  expect(await validateFileType(file)).toEqual({
    valid: false,
    reason: FILE_TYPE_ERRORS.mismatch,
  })
})

  it('rejects fake PNG (JPEG bytes with image/png type)', async () => {
    const result = await validateFileType(makeFile(jpegHeader(), 'image/png', 'fake.png'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.mismatch })
  })

  it('rejects unknown format', async () => {
    const result = await validateFileType(makeFile([0x00, 0x01, 0x02, 0x03], 'application/octet-stream'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.unsupported })
  })

  it.each(['photo', 'photo.', '.jpg', 'photo.txt'])('rejects JPEG bytes in a file named "%s"', async (name) => {
    const result = await validateFileType(makeFile(jpegHeader(), 'image/jpeg', name))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.unsupported })
  })

  it('rejects empty file', async () => {
    const result = await validateFileType(new File([], 'empty.jpg', { type: 'image/jpeg' }))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.empty })
  })

  it('rejects file with too-short header', async () => {
    const result = await validateFileType(makeFile([0xff, 0xd8], 'image/jpeg'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.unsupported })
  })

  it('rejects GIF', async () => {
    const gif = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]
    const result = await validateFileType(makeFile(gif, 'image/gif', 'anim.gif'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.unsupported })
  })

  it('rejects BMP', async () => {
    const bmp = [0x42, 0x4d, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]
    const result = await validateFileType(makeFile(bmp, 'image/bmp', 'image.bmp'))
    expect(result).toEqual({ valid: false, reason: FILE_TYPE_ERRORS.unsupported })
  })

  it('tooLarge helper formats correctly', () => {
    expect(FILE_TYPE_ERRORS.tooLarge(5)).toBe('Plik przekracza limit 5 MB.')
  })
})
