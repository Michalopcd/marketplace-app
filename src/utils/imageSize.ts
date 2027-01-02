export interface Dimensions {
  width: number
  height: number
}

/** Main image frame (D5, US-4.5). */
export const MAIN_FRAME: Dimensions = { width: 1200, height: 900 }

/** Thumbnail frame (D5, US-4.5). */
export const THUMB_FRAME: Dimensions = { width: 400, height: 300 }

/** Maximum input file size in bytes (5 MB). */
export const MAX_INPUT_FILE_SIZE = 5 * 1024 * 1024

/** Maximum output file size in bytes (2 MB – Storage Rules limit from #34). */
export const MAX_OUTPUT_FILE_SIZE = 2 * 1024 * 1024

/** Maximum size of a profile photo in bytes, the same as in `firestore.rules` (Issue #84). */
export const MAX_AVATAR_BYTES = 60_000

/** Larger pictures are not shown: a small file can unpack to gigabytes of memory (Issue #84). */
export const MAX_PICTURE_SIDE = MAIN_FRAME.width

/**
 * Fits `src` inside `frame` preserving aspect ratio, without cropping and
 * without upscaling. Returns integer dimensions (minimum 1 px per side).
 */
export function fitInFrame(src: Dimensions, frame: Dimensions): Dimensions {
  if (src.width <= 0 || src.height <= 0) return { width: 1, height: 1 }

  if (src.width <= frame.width && src.height <= frame.height) {
    return { width: Math.round(src.width), height: Math.round(src.height) }
  }

  const scale = Math.min(frame.width / src.width, frame.height / src.height)
  return {
    width: Math.max(1, Math.round(src.width * scale)),
    height: Math.max(1, Math.round(src.height * scale)),
  }
}
