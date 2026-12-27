// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { processImage } from '../../services/imageService'
import { ImageUpload } from './ImageUpload'
import type { ImageFile, NewImageFile, ExistingImageFile } from './imageTypes'

vi.mock('../../services/imageService', () => ({
  processImage: vi.fn().mockResolvedValue({
    ok: true,
    image: {
      main: new Blob(['main'], { type: 'image/webp' }),
      thumb: new Blob(['thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp',
      extension: 'webp',
    },
  }),
}))

const mockProcessImage = vi.mocked(processImage)

function createNewImage(overrides: Partial<NewImageFile> = {}): NewImageFile {
  return {
    kind: 'new',
    id: `img-${Math.random()}`,
    file: new File(['data'], 'photo.jpg', { type: 'image/jpeg' }),
    previewUrl: 'blob:http://localhost/fake',
    processed: {
      main: new Blob(['main'], { type: 'image/webp' }),
      thumb: new Blob(['thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp' as const,
      extension: 'webp' as const,
    },
    processing: false,
    error: null,
    ...overrides,
  }
}

function createExistingImage(overrides: Partial<ExistingImageFile> = {}): ExistingImageFile {
  return {
    kind: 'existing',
    id: `existing-${Math.random()}`,
    image: {
      id: `existing-${Math.random()}`,
      path: 'listings/user1/listing1/img.webp',
      thumbPath: 'listings/user1/listing1/img_thumb.webp',
      url: 'https://example.com/img.webp',
      thumbUrl: 'https://example.com/img_thumb.webp',
      width: 800,
      height: 600,
    },
    previewUrl: 'https://example.com/img_thumb.webp',
    ...overrides,
  }
}

function renderImageUpload(
  images: ImageFile[] = [],
  overrides: Partial<React.ComponentProps<typeof ImageUpload>> = {},
) {
  const onChange = vi.fn()
  const result = render(
    <ImageUpload images={images} onChange={onChange} {...overrides} />,
  )
  return { ...result, onChange }
}

beforeEach(() => {
  vi.stubGlobal('URL', {
    ...globalThis.URL,
    createObjectURL: vi.fn(() => `blob:http://localhost/${Math.random()}`),
    revokeObjectURL: vi.fn(),
  })
  mockProcessImage.mockResolvedValue({
    ok: true,
    image: {
      main: new Blob(['main'], { type: 'image/webp' }),
      thumb: new Blob(['thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp',
      extension: 'webp',
    },
  })
})

describe('ImageUpload', () => {
  it('renders dropzone with label', () => {
    renderImageUpload()
    expect(screen.getByText(/przeciągnij zdjęcia/i)).toBeInTheDocument()
  })

  it('renders images hint', () => {
    renderImageUpload()
    expect(screen.getByText(/dodaj od 1 do 10/i)).toBeInTheDocument()
  })

  it('displays image counter when images exist', () => {
    const images = [createNewImage(), createNewImage()]
    renderImageUpload(images)
    expect(screen.getByText(/2\/10/)).toBeInTheDocument()
  })

  it('renders image previews', () => {
    const images = [createNewImage({ id: 'img-1' }), createNewImage({ id: 'img-2' })]
    renderImageUpload(images)
    const previews = screen.getAllByRole('img')
    expect(previews).toHaveLength(2)
  })

  it('marks first image as main', () => {
    const images = [createNewImage(), createNewImage()]
    renderImageUpload(images)
    expect(screen.getByText('Główne')).toBeInTheDocument()
  })

  it('shows processing overlay for new images', () => {
    const images = [createNewImage({ processing: true })]
    renderImageUpload(images)
    expect(screen.getByText('Przetwarzanie…')).toBeInTheDocument()
  })

  it('shows error overlay on new image', () => {
    const images = [createNewImage({ error: 'Plik uszkodzony' })]
    renderImageUpload(images)
    expect(screen.getByText('Plik uszkodzony')).toBeInTheDocument()
  })

  it('renders existing images using thumbUrl', () => {
    const existing = createExistingImage()
    renderImageUpload([existing])
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('src', existing.image.thumbUrl)
  })

  it('does not show processing overlay on existing images', () => {
    renderImageUpload([createExistingImage()])
    expect(screen.queryByText('Przetwarzanie…')).not.toBeInTheDocument()
  })

  it('calls onChange to remove image', () => {
    const img1 = createNewImage({ id: 'img-1' })
    const img2 = createNewImage({ id: 'img-2' })
    const { onChange } = renderImageUpload([img1, img2])

    const removeButtons = screen.getAllByRole('button', { name: /usuń/i })
    fireEvent.click(removeButtons[0])

    expect(onChange).toHaveBeenCalledWith([img2])
  })

  it('calls onChange to move image up', () => {
    const img1 = createNewImage({ id: 'img-1' })
    const img2 = createNewImage({ id: 'img-2' })
    const { onChange } = renderImageUpload([img1, img2])

    const moveUpButtons = screen.getAllByRole('button', { name: /przesuń w górę/i })
    fireEvent.click(moveUpButtons[1])

    expect(onChange).toHaveBeenCalledWith([img2, img1])
  })

  it('calls onChange to move image down', () => {
    const img1 = createNewImage({ id: 'img-1' })
    const img2 = createNewImage({ id: 'img-2' })
    const { onChange } = renderImageUpload([img1, img2])

    const moveDownButtons = screen.getAllByRole('button', { name: /przesuń w dół/i })
    fireEvent.click(moveDownButtons[0])

    expect(onChange).toHaveBeenCalledWith([img2, img1])
  })

  it('disables move up for first image', () => {
    renderImageUpload([createNewImage()])
    const moveUp = screen.getByRole('button', { name: /przesuń w górę/i })
    expect(moveUp).toBeDisabled()
  })

  it('disables move down for last image', () => {
    renderImageUpload([createNewImage()])
    const moveDown = screen.getByRole('button', { name: /przesuń w dół/i })
    expect(moveDown).toBeDisabled()
  })

  it('displays form-level error', () => {
    renderImageUpload([], { error: 'Dodaj co najmniej 1 zdjęcie.' })
    expect(screen.getByText('Dodaj co najmniej 1 zdjęcie.')).toBeInTheDocument()
  })

  it('renders dropzone as not interactive when disabled', () => {
    renderImageUpload([], { disabled: true })
    const zone = screen.getByRole('button', { name: /przeciągnij/i })
    expect(zone).toHaveAttribute('aria-disabled', 'true')
    expect(zone).toHaveAttribute('tabindex', '-1')
  })

  it('action buttons have minimum 44px touch target', () => {
    renderImageUpload([createNewImage(), createNewImage()])
    const actionButtons = screen.getAllByRole('button', { name: /przesuń|usuń/i })
    expect(actionButtons.length).toBeGreaterThan(0)
    for (const btn of actionButtons) {
      expect(btn.className).toContain('size-11')
    }
  })

  it('shows limit message when at max capacity', () => {
    const images = Array.from({ length: 10 }, () => createNewImage())
    renderImageUpload(images)
    expect(screen.getByText('10/10')).toBeInTheDocument()
  })

  describe('dropping files', () => {
    const jpeg = (name: string) => new File(['image'], name, { type: 'image/jpeg' })
    const zone = () => screen.getByRole('button', { name: /zdjęcia tutaj/ })
    const drop = (files: File[]) =>
      act(async () => {
        fireEvent.drop(zone(), { dataTransfer: { files } })
      })

    it('adds the dropped files', async () => {
      const { onChange } = renderImageUpload()
      await drop([jpeg('a.jpg'), jpeg('b.jpg')])

      const added = onChange.mock.calls[0][0] as NewImageFile[]
      expect(added.map((img) => img.file.name)).toEqual(['a.jpg', 'b.jpg'])
    })

    it('invites to drop while files are held over the zone', () => {
      renderImageUpload()
      fireEvent.dragOver(zone())
      expect(zone()).toHaveTextContent('Upuść zdjęcia tutaj')
      fireEvent.dragLeave(zone())
      expect(zone()).toHaveTextContent('Przeciągnij zdjęcia tutaj')
    })

    it('takes only the files that fit and says that the limit was reached', async () => {
      const { onChange } = renderImageUpload([createNewImage()], { maxImages: 2 })
      await drop([jpeg('fits.jpg'), jpeg('extra.jpg')])

      expect(onChange.mock.calls[0][0]).toHaveLength(2)
      expect(screen.getByRole('alert')).toHaveTextContent('Osiągnięto limit 2 zdjęć.')
    })

    it('adds nothing when the limit is already reached', async () => {
      const { onChange } = renderImageUpload([createNewImage()], { maxImages: 1 })
      await drop([jpeg('extra.jpg')])

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent('Osiągnięto limit 1 zdjęć.')
    })

    it('ignores the drop when disabled', async () => {
      const { onChange } = renderImageUpload([], { disabled: true })
      await drop([jpeg('a.jpg')])

      expect(onChange).not.toHaveBeenCalled()
    })
  })

  it('processes files added via input', async () => {
    let latestImages: ImageFile[] = []
    function StatefulWrapper() {
      const [images, setImages] = useState<ImageFile[]>([])
      latestImages = images
      return <ImageUpload images={images} onChange={setImages} />
    }

    render(<StatefulWrapper />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement

    const file = new File(['image'], 'test.jpg', { type: 'image/jpeg' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })

    await act(async () => {
      fireEvent.change(input)
    })

    await waitFor(() => {
      expect(mockProcessImage).toHaveBeenCalledWith(file)
      expect(latestImages).toHaveLength(1)
      expect(latestImages[0].kind).toBe('new')
      if (latestImages[0].kind === 'new') {
        expect(latestImages[0].processed).not.toBeNull()
        expect(latestImages[0].processing).toBe(false)
      }
    })
  })

  it('handles processImage rejection', async () => {
    mockProcessImage.mockRejectedValueOnce(new Error('Canvas crash'))
    let latestImages: ImageFile[] = []
    function StatefulWrapper() {
      const [images, setImages] = useState<ImageFile[]>([])
      latestImages = images
      return <ImageUpload images={images} onChange={setImages} />
    }

    render(<StatefulWrapper />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement

    const file = new File(['data'], 'bad.jpg', { type: 'image/jpeg' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })

    await act(async () => {
      fireEvent.change(input)
    })

    await waitFor(() => {
      expect(latestImages).toHaveLength(1)
      const img = latestImages[0]
      expect(img.kind).toBe('new')
      if (img.kind === 'new') {
        expect(img.error).toBe('Nie udało się przetworzyć zdjęcia.')
        expect(img.processing).toBe(false)
      }
    })
  })

  it('handles processImage returning error result', async () => {
    mockProcessImage.mockResolvedValueOnce({
      ok: false,
      error: { type: 'validation', message: 'HEIC nie jest obsługiwany.' },
    })
    let latestImages: ImageFile[] = []
    function StatefulWrapper() {
      const [images, setImages] = useState<ImageFile[]>([])
      latestImages = images
      return <ImageUpload images={images} onChange={setImages} />
    }

    render(<StatefulWrapper />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement

    const file = new File(['heic'], 'photo.heic', { type: 'image/heic' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })

    await act(async () => {
      fireEvent.change(input)
    })

    await waitFor(() => {
      expect(latestImages).toHaveLength(1)
      const img = latestImages[0]
      expect(img.kind).toBe('new')
      if (img.kind === 'new') {
        expect(img.error).toBe('HEIC nie jest obsługiwany.')
      }
    })
  })

  it('revokes URL when removing a new image', () => {
    const img = createNewImage({ previewUrl: 'blob:http://localhost/to-revoke' })
    const { onChange } = renderImageUpload([img])

    fireEvent.click(screen.getByRole('button', { name: /usuń/i }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/to-revoke')
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('does not revoke URL for existing images on remove', () => {
    const img = createExistingImage()
    renderImageUpload([img])

    fireEvent.click(screen.getByRole('button', { name: /usuń/i }))
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('handles two rapid batches without exceeding limit', async () => {
    let latestImages: ImageFile[] = []
    function StatefulWrapper() {
      const [images, setImages] = useState<ImageFile[]>([])
      latestImages = images
      return <ImageUpload images={images} onChange={setImages} maxImages={3} />
    }

    render(<StatefulWrapper />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement

    const batch1 = [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })]
    Object.defineProperty(input, 'files', { value: batch1, configurable: true })

    await act(async () => {
      fireEvent.change(input)
    })

    await waitFor(() => {
      expect(latestImages).toHaveLength(2)
    })

    const batch2 = [new File(['c'], 'c.jpg', { type: 'image/jpeg' }), new File(['d'], 'd.jpg', { type: 'image/jpeg' })]
    Object.defineProperty(input, 'files', { value: batch2, configurable: true })

    await act(async () => {
      fireEvent.change(input)
    })

    await waitFor(() => {
      expect(latestImages.length).toBeLessThanOrEqual(3)
    })
  })

  it('revokes all created URLs on unmount', async () => {
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {
      ...globalThis.URL,
      createObjectURL: vi.fn(() => 'blob:http://localhost/cleanup-test'),
      revokeObjectURL,
    })

    let latestImages: ImageFile[] = []
    function StatefulWrapper() {
      const [images, setImages] = useState<ImageFile[]>([])
      latestImages = images
      return <ImageUpload images={images} onChange={setImages} />
    }

    const { unmount } = render(<StatefulWrapper />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })

    await act(async () => {
      fireEvent.change(input)
    })

    await waitFor(() => {
      expect(latestImages).toHaveLength(1)
    })

    unmount()
    expect(revokeObjectURL).toHaveBeenCalled()
  })

  it('dropzone has accessible role and label', () => {
    renderImageUpload()
    const zone = screen.getByRole('button', { name: /przeciągnij/i })
    expect(zone).toBeInTheDocument()
    expect(zone).toHaveAttribute('tabindex', '0')
  })

  it('disables file input at max capacity', () => {
    const images = Array.from({ length: 10 }, () => createNewImage())
    renderImageUpload(images)

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    expect(input).toBeDisabled()
    const zone = screen.getByRole('button', { name: /przeciągnij/i })
    expect(zone).toHaveAttribute('aria-disabled', 'true')
  })

  // Issue #78: no control inside another, and the name is the visible text (WCAG 2.5.3).
  it('keeps the file input outside the drop zone, named by its visible text', () => {
    renderImageUpload([createNewImage()])
    const zone = screen.getByRole('button', { name: /przeciągnij zdjęcia tutaj/i })
    expect(zone.querySelector('input, button, a')).toBeNull()
    expect(zone).not.toHaveAttribute('aria-label')
    expect(zone).toHaveAccessibleName(expect.stringContaining('1/10'))
  })

  describe('without a mouse (Issue #78)', () => {
    const fileInput = () => screen.getByLabelText('Zdjęcia') as HTMLInputElement
    const zone = () => screen.getByRole('button', { name: /przeciągnij zdjęcia tutaj/i })

    it('labels the hidden file input "Zdjęcia" and keeps it out of the Tab order', () => {
      renderImageUpload()
      expect(fileInput()).toHaveAttribute('type', 'file')
      expect(fileInput()).toHaveAttribute('tabindex', '-1')
      expect(zone()).toHaveAttribute('tabindex', '0')
    })

    it('opens the file picker from the label', () => {
      renderImageUpload()
      const onPick = vi.fn()
      fileInput().addEventListener('click', onPick)
      fireEvent.click(screen.getByText('Zdjęcia'))
      expect(onPick).toHaveBeenCalledTimes(1)
    })

    it.each(['Enter', ' '])('opens the file picker with %j on the drop zone', (key) => {
      renderImageUpload()
      const onPick = vi.fn()
      fileInput().addEventListener('click', onPick)
      zone().focus()
      fireEvent.keyDown(zone(), { key })
      expect(onPick).toHaveBeenCalledTimes(1)
    })

    it('gives the drop zone its visible text as name and the hint as description', () => {
      renderImageUpload()
      expect(zone()).toHaveAccessibleName('Przeciągnij zdjęcia tutaj lub kliknij, aby wybrać')
      expect(zone()).toHaveAccessibleDescription('Dodaj od 1 do 10 zdjęć. Pierwsze zdjęcie będzie główne.')
    })
  })
})
