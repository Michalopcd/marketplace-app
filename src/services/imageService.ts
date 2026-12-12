
import {
  FILE_TYPE_ERRORS,
  validateFileType,
  type ImageMime,
} from '../utils/imageFileType'
import {
  fitInFrame,
  MAIN_FRAME,
  MAX_INPUT_FILE_SIZE,
  MAX_OUTPUT_FILE_SIZE,
  THUMB_FRAME,
} from '../utils/imageSize'

export interface ProcessedImage {
  main: Blob
  thumb: Blob
  width: number
  height: number
  mimeType: ImageMime
  extension: 'webp' | 'jpg'
}

export interface ImageValidationError {
  type: 'validation'
  message: string
}

export interface ImageProcessingError {
  type: 'processing'
  message: string
}

export type ImageError =
  | ImageValidationError
  | ImageProcessingError

export type ProcessResult =
  | { ok: true; image: ProcessedImage }
  | { ok: false; error: ImageError }

type OutputMime = 'image/webp' | 'image/jpeg'

interface EncodedImage {
  blob: Blob
  mimeType: OutputMime
  extension: 'webp' | 'jpg'
}

const WEBP_QUALITY = 0.82
const JPEG_QUALITY = 0.85
const LOWER_QUALITY_STEP = 0.05
const MIN_QUALITY = 0.5

export const IMAGE_SERVICE_ERRORS = {
  tooLarge: FILE_TYPE_ERRORS.tooLarge(5),
  outputTooLarge:
    'Przetworzone zdjęcie przekracza limit 2 MB. Spróbuj z mniejszym zdjęciem.',
  corrupt:
    'Nie udało się odczytać tego zdjęcia. Plik może być uszkodzony.',
  canvasUnavailable:
    'Przeglądarka nie obsługuje przetwarzania zdjęć.',
} as const

function createCanvas(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
} {
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error(IMAGE_SERVICE_ERRORS.canvasUnavailable)
  }

  return { canvas, ctx }
}

function drawToCanvas(
  source: ImageBitmap,
  width: number,
  height: number,
  hasTransparency: boolean,
): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(width, height)

  if (!hasTransparency) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }

  ctx.drawImage(source, 0, 0, width, height)

  return canvas
}

/**
 * Przygotowuje nieprzezroczyste tło dla JPEG.
 * JPEG nie obsługuje kanału alfa.
 */
function createOpaqueCanvas(
  source: HTMLCanvasElement,
): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(
    source.width,
    source.height,
  )

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0)

  return canvas
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: OutputMime,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(resolve, mimeType, quality)
    } catch (error) {
      reject(error)
    }
  })
}

/**
 * Kompresuje obraz do wymaganego formatu.
 *
 * Zwraca null, jeśli przeglądarka nie wygenerowała
 * poprawnego pliku w danym formacie.
 *
 * Rzuca błąd, gdy plik nadal przekracza limit.
 */
async function encodeWithSizeLimit(
  canvas: HTMLCanvasElement,
  mimeType: OutputMime,
): Promise<Blob | null> {
  let quality =
    mimeType === 'image/webp'
      ? WEBP_QUALITY
      : JPEG_QUALITY

  while (true) {
    const blob = await canvasToBlob(
      canvas,
      mimeType,
      quality,
    )

    if (!blob || blob.type !== mimeType || blob.size === 0) {
      return null
    }

    if (blob.size < MAX_OUTPUT_FILE_SIZE) {
      return blob
    }

    if (quality <= MIN_QUALITY) {
      throw new Error(IMAGE_SERVICE_ERRORS.outputTooLarge)
    }

    quality = Math.max(
      MIN_QUALITY,
      Number((quality - LOWER_QUALITY_STEP).toFixed(2)),
    )
  }
}

/**
 * Próbuje zakodować zdjęcie główne i miniaturkę
 * do tego samego formatu.
 */
async function encodeImagePair(
  mainCanvas: HTMLCanvasElement,
  thumbCanvas: HTMLCanvasElement,
  mimeType: OutputMime,
): Promise<{
  main: EncodedImage
  thumb: Blob
} | null> {
  const preparedMain =
    mimeType === 'image/jpeg'
      ? createOpaqueCanvas(mainCanvas)
      : mainCanvas

  const preparedThumb =
    mimeType === 'image/jpeg'
      ? createOpaqueCanvas(thumbCanvas)
      : thumbCanvas

  const mainBlob = await encodeWithSizeLimit(
    preparedMain,
    mimeType,
  )

  if (!mainBlob) {
    return null
  }

  const thumbBlob = await encodeWithSizeLimit(
    preparedThumb,
    mimeType,
  )

  if (!thumbBlob) {
    return null
  }

  const extension =
    mimeType === 'image/webp' ? 'webp' : 'jpg'

  return {
    main: {
      blob: mainBlob,
      mimeType,
      extension,
    },
    thumb: thumbBlob,
  }
}

function processingError(message: string): ProcessResult {
  return {
    ok: false,
    error: {
      type: 'processing',
      message,
    },
  }
}

function getProcessingErrorMessage(error: unknown): string {
  if (
    error instanceof Error &&
    error.message === IMAGE_SERVICE_ERRORS.canvasUnavailable
  ) {
    return IMAGE_SERVICE_ERRORS.canvasUnavailable
  }

  if (
    error instanceof Error &&
    error.message === IMAGE_SERVICE_ERRORS.outputTooLarge
  ) {
    return IMAGE_SERVICE_ERRORS.outputTooLarge
  }

  return IMAGE_SERVICE_ERRORS.corrupt
}

/**
 * Przetwarza jedno zdjęcie:
 * - waliduje rozmiar i format wejściowy;
 * - zmniejsza zdjęcie bez kadrowania i powiększania;
 * - tworzy miniaturkę;
 * - próbuje zapisać oba obrazy jako WebP;
 * - w razie potrzeby używa JPEG;
 * - pilnuje limitu < 2 MB dla obu plików;
 * - usuwa metadane oryginału przez ponowne kodowanie.
 */
export async function processImage(
  file: File,
): Promise<ProcessResult> {
  if (file.size > MAX_INPUT_FILE_SIZE) {
    return {
      ok: false,
      error: {
        type: 'validation',
        message: IMAGE_SERVICE_ERRORS.tooLarge,
      },
    }
  }

  const typeResult = await validateFileType(file)

  if (!typeResult.valid) {
    return {
      ok: false,
      error: {
        type: 'validation',
        message: typeResult.reason,
      },
    }
  }

  let bitmap: ImageBitmap

  try {
    bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image',
    })
  } catch {
    return processingError(IMAGE_SERVICE_ERRORS.corrupt)
  }

  try {
    if (
      !Number.isFinite(bitmap.width) ||
      !Number.isFinite(bitmap.height) ||
      bitmap.width <= 0 ||
      bitmap.height <= 0
    ) {
      return processingError(IMAGE_SERVICE_ERRORS.corrupt)
    }

    const mainDims = fitInFrame(
      {
        width: bitmap.width,
        height: bitmap.height,
      },
      MAIN_FRAME,
    )

    const thumbDims = fitInFrame(
      {
        width: bitmap.width,
        height: bitmap.height,
      },
      THUMB_FRAME,
    )

    // PNG i WebP mogą mieć przezroczystość.
    const hasTransparency =
      typeResult.mime === 'image/png' ||
      typeResult.mime === 'image/webp'

    const mainCanvas = drawToCanvas(
      bitmap,
      mainDims.width,
      mainDims.height,
      hasTransparency,
    )

    const thumbCanvas = drawToCanvas(
      bitmap,
      thumbDims.width,
      thumbDims.height,
      hasTransparency,
    )

    let encoded:
      | Awaited<ReturnType<typeof encodeImagePair>>
      | null = null

    // Najpierw próbujemy WebP dla obu obrazów.
    try {
      encoded = await encodeImagePair(
        mainCanvas,
        thumbCanvas,
        'image/webp',
      )
    } catch (error) {
      // Błędy Canvas powinny być widoczne,
      // ale przekroczenie limitu może uruchomić JPEG fallback.
      if (
        !(error instanceof Error) ||
        error.message !== IMAGE_SERVICE_ERRORS.outputTooLarge
      ) {
        throw error
      }
    }

    // Jeśli WebP się nie udał, próbujemy JPEG.
    if (!encoded) {
      encoded = await encodeImagePair(
        mainCanvas,
        thumbCanvas,
        'image/jpeg',
      )
    }

    if (!encoded) {
      return processingError(IMAGE_SERVICE_ERRORS.corrupt)
    }

    return {
      ok: true,
      image: {
        main: encoded.main.blob,
        thumb: encoded.thumb,
        width: mainDims.width,
        height: mainDims.height,
        mimeType: encoded.main.mimeType,
        extension: encoded.main.extension,
      },
    }
  } catch (error) {
    return processingError(
      getProcessingErrorMessage(error),
    )
  } finally {
    bitmap.close()
  }
}
