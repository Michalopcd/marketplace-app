import { describe, expect, it } from 'vitest'
import { readPictureHeader } from './pictureHeader'

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
const webp = (chunk: string, body: number[]) =>
  new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(chunk), 0, 0, 0, 0, ...body, 0, 0, 0, 0])

/** 400 × 300 in each of the three kinds of WebP. */
const LOSSY = webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0x90, 0x01, 0x2c, 0x01])
const LOSSLESS = webp('VP8L', [0x2f, 0x8f, 0xc1, 0x4a, 0x00])
const EXTENDED = webp('VP8X', [0, 0, 0, 0, 0x8f, 0x01, 0, 0x2b, 0x01, 0])
const APP0 = [0xff, 0xe0, 0x00, 0x04, 0x01, 0x02]
const jpeg = (...rest: number[]) => new Uint8Array([0xff, 0xd8, ...APP0, ...rest])
const size = [0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90]

describe('readPictureHeader (Issue #84)', () => {
  it.each([
    ['lossy WebP', LOSSY, 'image/webp'],
    ['lossless WebP', LOSSLESS, 'image/webp'],
    ['extended WebP', EXTENDED, 'image/webp'],
    ['JPEG', jpeg(0xff, 0xc0, ...size), 'image/jpeg'],
    ['progressive JPEG with padding', jpeg(0xff, 0xff, 0xc2, ...size), 'image/jpeg'],
  ])('reads the format and size of %s', (_, bytes, type) => {
    expect(readPictureHeader(bytes)).toEqual({ type, width: 400, height: 300 })
  })

  it.each([
    ['nothing', new Uint8Array()],
    ['text', new TextEncoder().encode('<script>alert(1)</script> and more text')],
    ['a PNG', new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new Array<number>(40).fill(1)])],
    ['a WAV', new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE'), ...new Array<number>(30).fill(1)])],
    ['only a WebP signature', LOSSY.slice(0, 12)],
    ['an unknown WebP chunk', webp('ABCD', new Array<number>(20).fill(1))],
    ['only a JPEG signature', new Uint8Array([0xff, 0xd8, 0xff])],
    ['a JPEG signature before text', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...ascii('<html><body>not a picture</body></html>')])],
    ['a JPEG whose picture starts before its size', jpeg(0xff, 0xda, 0x00, 0x02, ...size)],
    ['a JPEG segment of length 0', jpeg(0xff, 0xe1, 0x00, 0x00, ...size)],
  ])('returns null for %s', (_, bytes) => {
    expect(readPictureHeader(bytes)).toBeNull()
  })
})
