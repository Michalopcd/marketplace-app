import type { ProcessedImage } from '../../services/imageService'
import type { ListingImage } from '../../types/listing'

export interface NewImageFile {
  kind: 'new'
  id: string
  file: File
  previewUrl: string
  processed: ProcessedImage | null
  processing: boolean
  error: string | null
}

export interface ExistingImageFile {
  kind: 'existing'
  id: string
  image: ListingImage
  previewUrl: string
}

export type ImageFile = NewImageFile | ExistingImageFile

export function isNewImage(img: ImageFile): img is NewImageFile {
  return img.kind === 'new'
}

export function isExistingImage(img: ImageFile): img is ExistingImageFile {
  return img.kind === 'existing'
}
