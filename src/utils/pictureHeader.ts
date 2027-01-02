import type { Dimensions } from './imageSize'

export interface PictureHeader extends Dimensions {
  type: 'image/webp' | 'image/jpeg'
}

const uint16 = (bytes: Uint8Array, at: number) => (bytes[at] << 8) | bytes[at + 1]
const uint24le = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
const textAt = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))

/** https://developers.google.com/speed/webp/docs/riff_container */
function webpSize(bytes: Uint8Array): Dimensions | null {
  const chunk = textAt(bytes, 12)
  if (bytes.length < (chunk === 'VP8L' ? 25 : 30)) return null
  switch (chunk) {
    case 'VP8 ':
      return { width: uint24le(bytes, 26) & 0x3fff, height: uint24le(bytes, 28) & 0x3fff }
    case 'VP8L':
      return {
        width: (uint24le(bytes, 21) & 0x3fff) + 1,
        height: ((uint24le(bytes, 22) >> 6) & 0x3fff) + 1,
      }
    case 'VP8X':
      return { width: uint24le(bytes, 24) + 1, height: uint24le(bytes, 27) + 1 }
    default:
      return null
  }
}

/** Walks the segments up to the first SOF, which holds the size. */
function jpegSize(bytes: Uint8Array): Dimensions | null {
  let at = 2
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]
    if (marker === 0xff) {
      at++
      continue
    }
    const isSize = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isSize) return { width: uint16(bytes, at + 7), height: uint16(bytes, at + 5) }
    const length = uint16(bytes, at + 2)
    // 0xDA: the picture data starts.
    if (marker === 0xda || length < 2) return null
    at += 2 + length
  }
  return null
}

/**
 * The real format and declared size of a saved picture (Issue #84), or `null` when it is neither
 * WebP nor JPEG. `firestore.rules` check only the signature. The rest of the file is not checked
 * here either: a damaged one fails in `<img>`.
 */
export function readPictureHeader(bytes: Uint8Array): PictureHeader | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const size = jpegSize(bytes)
    return size && { type: 'image/jpeg', ...size }
  }
  if (textAt(bytes, 0) === 'RIFF' && textAt(bytes, 8) === 'WEBP') {
    const size = webpSize(bytes)
    return size && { type: 'image/webp', ...size }
  }
  return null
}
