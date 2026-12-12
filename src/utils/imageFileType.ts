
export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp'

export interface FileTypeValid {
  valid: true
  mime: ImageMime
}

export interface FileTypeInvalid {
  valid: false
  reason: string
}

export type FileTypeResult = FileTypeValid | FileTypeInvalid

export const SUPPORTED_MIMES: readonly ImageMime[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

export const FILE_TYPE_ERRORS = {
  unsupported: 'Ten format nie jest obsługiwany. Użyj JPG, PNG lub WebP.',
  mismatch: 'Zawartość pliku nie odpowiada jego rozszerzeniu.',
  empty: 'Plik jest pusty.',
  tooLarge: (maxMB: number) => `Plik przekracza limit ${maxMB} MB.`,
} as const

const EXTENSION_MIMES: Record<string, ImageMime> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

const HEIF_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
])

function matchesBytes(
  header: Uint8Array,
  signature: readonly number[],
  offset = 0,
): boolean {
  if (header.length < offset + signature.length) {
    return false
  }

  return signature.every(
    (byte, index) => header[offset + index] === byte,
  )
}

function readAscii(
  header: Uint8Array,
  start: number,
  length: number,
): string {
  return String.fromCharCode(
    ...header.slice(start, start + length),
  )
}

/**
 * Rozpoznaje format obrazu na podstawie sygnatury bajtów.
 * Nie polega na nazwie pliku ani wartości File.type.
 */
export function detectMimeFromBytes(
  header: Uint8Array,
): ImageMime | 'image/heic' | null {
  // JPEG
  if (matchesBytes(header, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg'
  }

  // PNG
  if (
    matchesBytes(header, [
      0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a,
    ])
  ) {
    return 'image/png'
  }

  // WebP: RIFF....WEBP
  if (
    matchesBytes(header, [0x52, 0x49, 0x46, 0x46]) &&
    matchesBytes(header, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp'
  }

  // HEIC/HEIF: ISO Base Media File Format + znana marka
  if (
    header.length >= 12 &&
    matchesBytes(header, [0x66, 0x74, 0x79, 0x70], 4)
  ) {
    const brand = readAscii(header, 8, 4)

    if (HEIF_BRANDS.has(brand)) {
      return 'image/heic'
    }
  }

  return null
}

function mimeFromExtension(
  filename: string,
): ImageMime | null {
  const lastDot = filename.lastIndexOf('.')

  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return null
  }

  const extension = filename
    .slice(lastDot + 1)
    .toLowerCase()

  return EXTENSION_MIMES[extension] ?? null
}

/**
 * Sprawdza:
 * 1. Czy plik nie jest pusty.
 * 2. Czy jego rzeczywista sygnatura jest obsługiwana.
 * 3. Czy File.type zgadza się z zawartością.
 * 4. Czy rozszerzenie zgadza się z zawartością.
 *
 * HEIC/HEIF oraz nieobsługiwane formaty są odrzucane.
 */
export async function validateFileType(
  file: File,
): Promise<FileTypeResult> {
  if (file.size === 0) {
    return {
      valid: false,
      reason: FILE_TYPE_ERRORS.empty,
    }
  }

  const buffer = await file.slice(0, 12).arrayBuffer()
  const header = new Uint8Array(buffer)

  const detected = detectMimeFromBytes(header)

  if (!detected || detected === 'image/heic') {
    return {
      valid: false,
      reason: FILE_TYPE_ERRORS.unsupported,
    }
  }

  const extensionMime = mimeFromExtension(file.name)

  if (!extensionMime) {
    return {
      valid: false,
      reason: FILE_TYPE_ERRORS.unsupported,
    }
  }

  if (
    file.type !== detected ||
    extensionMime !== detected
  ) {
    return {
      valid: false,
      reason: FILE_TYPE_ERRORS.mismatch,
    }
  }

  return {
    valid: true,
    mime: detected,
  }
}
