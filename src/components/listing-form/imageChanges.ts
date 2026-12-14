import type { ListingImage } from '../../types/listing'
import type { ImageChanges, ImageToUpload } from '../../services/listingsService'
import { isExistingImage, isNewImage, type ImageFile } from './imageTypes'

export interface ImageValidationResult {
  hasProcessing: boolean
  hasErrors: boolean
  errorMessages: string[]
}

export function validateImagesForSubmit(images: ImageFile[]): ImageValidationResult {
  let hasProcessing = false
  const errorMessages: string[] = []

  for (const img of images) {
    if (isNewImage(img)) {
      if (img.processing) hasProcessing = true
      if (img.error) errorMessages.push(img.error)
    }
  }

  return { hasProcessing, hasErrors: errorMessages.length > 0, errorMessages }
}

export function buildImageChanges(
  currentImages: ImageFile[],
  originalImages: ListingImage[],
): ImageChanges {
  const validation = validateImagesForSubmit(currentImages)
  if (validation.hasProcessing) {
    throw new Error('Zdjęcia są jeszcze przetwarzane.')
  }
  if (validation.hasErrors) {
    throw new Error('Niektóre zdjęcia mają błędy przetwarzania.')
  }

  const originalIds = new Set(originalImages.map((img) => img.id))
  const seenExistingIds = new Set<string>()
  const kept: ListingImage[] = []
  const added: ImageToUpload[] = []

  for (const img of currentImages) {
    if (isExistingImage(img)) {
      if (seenExistingIds.has(img.image.id)) continue
      if (!originalIds.has(img.image.id)) continue
      seenExistingIds.add(img.image.id)
      kept.push(img.image)
    } else if (isNewImage(img) && img.processed) {
      added.push({ processed: img.processed })
    }
  }

  const removed = originalImages.filter((orig) => !seenExistingIds.has(orig.id))

  return { kept, added, removed }
}

export function existingToImageFile(image: ListingImage): ImageFile {
  return {
    kind: 'existing',
    id: image.id,
    image,
    previewUrl: image.thumbUrl,
  }
}
