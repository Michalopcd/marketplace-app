import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { processImage } from '../../services/imageService'
import { LISTING_LIMITS } from '../../utils/constants'
import { LISTING_FORM_CONTENT } from './listingFormContent'
import { isExistingImage, isNewImage } from './imageTypes'
import type { ImageFile, NewImageFile } from './imageTypes'

const ACCEPTED_TYPES = 'image/jpeg,image/png,image/webp'
const C = LISTING_FORM_CONTENT.imageUpload

export interface ImageUploadProps {
  images: ImageFile[]
  onChange: (images: ImageFile[]) => void
  maxImages?: number
  disabled?: boolean
  error?: string
}

function generateId(): string {
  return crypto.randomUUID()
}

export function ImageUpload({
  images,
  onChange,
  maxImages = LISTING_LIMITS.IMAGES_MAX,
  disabled = false,
  error,
}: ImageUploadProps) {
  const inputId = useId()
  const regionId = useId()
  const errorId = `${regionId}-error`
  const hintId = `${regionId}-hint`
  const [isDragOver, setIsDragOver] = useState(false)
  const [rejections, setRejections] = useState<string[]>([])

  const createdUrlsRef = useRef<Set<string>>(new Set())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    const urls = createdUrlsRef.current
    return () => {
      mountedRef.current = false
      for (const url of urls) {
        URL.revokeObjectURL(url)
      }
      urls.clear()
    }
  }, [])

  const imagesRef = useRef(images)
  // eslint-disable-next-line react-hooks/refs -- async callback needs latest images without stale closure
  imagesRef.current = images

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList)
      const currentImages = imagesRef.current
      const available = maxImages - currentImages.length
      const newRejections: string[] = []

      if (available <= 0) {
        newRejections.push(C.limitReached(maxImages))
        setRejections(newRejections)
        return
      }

      const toProcess = files.slice(0, available)
      if (files.length > available) {
        newRejections.push(C.limitReached(maxImages))
      }

      const newImages: NewImageFile[] = toProcess.map((file) => {
        const url = URL.createObjectURL(file)
        createdUrlsRef.current.add(url)
        return {
          kind: 'new',
          id: generateId(),
          file,
          previewUrl: url,
          processed: null,
          processing: true,
          error: null,
        }
      })

      const batchIds = new Set(newImages.map((img) => img.id))
      onChange([...currentImages, ...newImages])

      const results = await Promise.allSettled(
        toProcess.map((file) => processImage(file)),
      )

      if (!mountedRef.current) return

      const latestImages = imagesRef.current
      const updated = latestImages.map((img) => {
        if (!batchIds.has(img.id)) return img
        if (!isNewImage(img)) return img

        const idx = newImages.findIndex((n) => n.id === img.id)
        if (idx < 0) return img

        const result = results[idx]
        if (result.status === 'rejected') {
          newRejections.push(`${toProcess[idx].name}: ${C.processingError}`)
          return { ...img, processing: false, error: C.processingError }
        }

        const processResult = result.value
        if (processResult.ok) {
          return { ...img, processed: processResult.image, processing: false }
        }

        newRejections.push(`${toProcess[idx].name}: ${processResult.error.message}`)
        return { ...img, processing: false, error: processResult.error.message }
      })

      onChange(updated)
      setRejections(newRejections)
    },
    [maxImages, onChange],
  )

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) {
        addFiles(e.target.files)
        e.target.value = ''
      }
    },
    [addFiles],
  )

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragOver(false)
      if (disabled) return
      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files)
      }
    },
    [addFiles, disabled],
  )

  const handleDragOver = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      if (!disabled) setIsDragOver(true)
    },
    [disabled],
  )

  const handleDragLeave = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragOver(false)
    },
    [],
  )

  const removeImage = useCallback(
    (id: string) => {
      const img = imagesRef.current.find((i) => i.id === id)
      if (img && isNewImage(img)) {
        createdUrlsRef.current.delete(img.previewUrl)
        URL.revokeObjectURL(img.previewUrl)
      }
      onChange(imagesRef.current.filter((i) => i.id !== id))
    },
    [onChange],
  )

  const moveImage = useCallback(
    (id: string, direction: -1 | 1) => {
      const current = imagesRef.current
      const idx = current.findIndex((img) => img.id === id)
      if (idx < 0) return
      const newIdx = idx + direction
      if (newIdx < 0 || newIdx >= current.length) return
      const updated = [...current]
      const [moved] = updated.splice(idx, 1)
      updated.splice(newIdx, 0, moved)
      onChange(updated)
    },
    [onChange],
  )

  const hasImages = images.length > 0
  const canAdd = images.length < maxImages && !disabled
  const isProcessing = images.some((img) => isNewImage(img) && img.processing)

  const getPreviewUrl = (img: ImageFile): string => {
    if (isExistingImage(img)) return img.image.thumbUrl
    return img.previewUrl
  }

  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block text-[13px] font-bold">
        {LISTING_FORM_CONTENT.labels.images}
      </label>
      <p id={hintId} className="mb-3 text-xs text-muted">{LISTING_FORM_CONTENT.hints.images}</p>

      {/* Outside the drop zone: a control must not sit inside another (Issue #78). */}
      <input
        id={inputId}
        type="file"
        accept={ACCEPTED_TYPES}
        multiple
        onChange={handleInputChange}
        disabled={!canAdd}
        className="sr-only"
        tabIndex={-1}
      />

      {/* Drop zone; its name is its visible text (WCAG 2.5.3, Issue #78). */}
      <div
        role="button"
        id={regionId}
        aria-describedby={[hintId, error ? errorId : ''].filter(Boolean).join(' ') || undefined}
        aria-disabled={!canAdd}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={[
          'rounded-lg border-2 border-dashed p-6 text-center transition-colors',
          isDragOver && canAdd
            ? 'border-forest bg-mint'
            : 'border-field',
          disabled ? 'opacity-50' : 'cursor-pointer',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={() => canAdd && document.getElementById(inputId)?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && canAdd) {
            e.preventDefault()
            document.getElementById(inputId)?.click()
          }
        }}
        tabIndex={canAdd ? 0 : -1}
      >
        <p className="text-sm text-muted">
          {isDragOver && canAdd ? C.dropzoneActive : C.dropzone}
        </p>
        {hasImages && (
          <p className="mt-1 text-xs font-semibold text-forest">
            {C.counter(images.length, maxImages)}
            {isProcessing && ' — przetwarzanie…'}
          </p>
        )}
      </div>

      {/* Rejections */}
      {rejections.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1">
          {rejections.map((msg, i) => (
            <li key={i} className="text-[13px] font-semibold text-danger">
              {msg}
            </li>
          ))}
        </ul>
      )}

      {/* Images error */}
      {error && (
        <p
          id={errorId}
          className="mt-1.5 text-[13px] font-semibold text-danger"
        >
          {error}
        </p>
      )}

      {/* Image previews */}
      {hasImages && (
        // As many tiles per row as fit at 152 px or more: a tile needs room for
        // three 44 px buttons, whatever the width of the form (Issue #77).
        <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          {images.map((img, idx) => (
            <li
              key={img.id}
              className="group relative overflow-hidden rounded-lg border border-line bg-surface"
            >
              <div className="relative aspect-[4/3]">
                <img
                  src={getPreviewUrl(img)}
                  alt={`Zdjęcie ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                {isNewImage(img) && img.processing && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                    <span className="text-xs font-semibold text-muted">{C.processing}</span>
                  </div>
                )}
                {isNewImage(img) && img.error && (
                  <div className="absolute inset-0 flex items-center justify-center bg-danger/10 p-2">
                    <span className="text-center text-xs font-semibold text-danger">{img.error}</span>
                  </div>
                )}
              </div>

              {idx === 0 && (
                <span className="absolute left-1.5 top-1.5 rounded bg-forest px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {C.mainBadge}
                </span>
              )}

              {/* Controls — min 44x44 touch targets */}
              <div className="flex items-center justify-between gap-1 px-1 py-1">
                <div className="flex gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0 || disabled}
                    onClick={() => moveImage(img.id, -1)}
                    aria-label={`${C.moveUp}: zdjęcie ${idx + 1}`}
                    className="grid size-11 shrink-0 place-items-center rounded text-sm text-muted transition-colors hover:bg-sage hover:text-ink focus-visible:outline-offset-[-2px] disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === images.length - 1 || disabled}
                    onClick={() => moveImage(img.id, 1)}
                    aria-label={`${C.moveDown}: zdjęcie ${idx + 1}`}
                    className="grid size-11 shrink-0 place-items-center rounded text-sm text-muted transition-colors hover:bg-sage hover:text-ink focus-visible:outline-offset-[-2px] disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    ↓
                  </button>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeImage(img.id)}
                  aria-label={`${C.remove}: zdjęcie ${idx + 1}`}
                  className="grid size-11 shrink-0 place-items-center rounded text-sm text-danger transition-colors hover:bg-danger/10 focus-visible:outline-offset-[-2px] disabled:opacity-30"
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
