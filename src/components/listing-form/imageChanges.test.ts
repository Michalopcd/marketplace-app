import { describe, expect, it } from 'vitest'
import type { ListingImage } from '../../types/listing'
import type { ExistingImageFile, NewImageFile } from './imageTypes'
import { buildImageChanges, existingToImageFile, validateImagesForSubmit } from './imageChanges'

function makeListingImage(id: string): ListingImage {
  return {
    id,
    path: `listings/u1/l1/${id}.webp`,
    thumbPath: `listings/u1/l1/${id}_thumb.webp`,
    url: `https://storage.example.com/${id}.webp`,
    thumbUrl: `https://storage.example.com/${id}_thumb.webp`,
    width: 800,
    height: 600,
  }
}

function makeExistingFile(image: ListingImage): ExistingImageFile {
  return { kind: 'existing', id: image.id, image, previewUrl: image.thumbUrl }
}

function makeNewFile(id: string): NewImageFile {
  return {
    kind: 'new',
    id,
    file: new File(['data'], 'photo.jpg', { type: 'image/jpeg' }),
    previewUrl: `blob:http://localhost/${id}`,
    processed: {
      main: new Blob(['main'], { type: 'image/webp' }),
      thumb: new Blob(['thumb'], { type: 'image/webp' }),
      width: 800,
      height: 600,
      mimeType: 'image/webp',
      extension: 'webp',
    },
    processing: false,
    error: null,
  }
}

describe('buildImageChanges', () => {
  it('all images kept, none added, none removed', () => {
    const originals = [makeListingImage('a'), makeListingImage('b')]
    const current = originals.map(makeExistingFile)

    const result = buildImageChanges(current, originals)
    expect(result.kept).toHaveLength(2)
    expect(result.added).toHaveLength(0)
    expect(result.removed).toHaveLength(0)
  })

  it('one removed', () => {
    const originals = [makeListingImage('a'), makeListingImage('b')]
    const current = [makeExistingFile(originals[0])]

    const result = buildImageChanges(current, originals)
    expect(result.kept).toHaveLength(1)
    expect(result.kept[0].id).toBe('a')
    expect(result.removed).toHaveLength(1)
    expect(result.removed[0].id).toBe('b')
  })

  it('one added', () => {
    const originals = [makeListingImage('a')]
    const current = [makeExistingFile(originals[0]), makeNewFile('new-1')]

    const result = buildImageChanges(current, originals)
    expect(result.kept).toHaveLength(1)
    expect(result.added).toHaveLength(1)
    expect(result.removed).toHaveLength(0)
  })

  it('throws when new image is still processing', () => {
    const processing: NewImageFile = {
      ...makeNewFile('x'),
      processing: true,
      processed: null,
    }

    expect(() => buildImageChanges([processing], [])).toThrow('przetwarzane')
  })

  it('throws when new image has an error', () => {
    const errored: NewImageFile = {
      ...makeNewFile('x'),
      error: 'Plik uszkodzony',
      processed: null,
    }

    expect(() => buildImageChanges([errored], [])).toThrow('błędy')
  })

  it('deduplicates existing images by id', () => {
    const originals = [makeListingImage('a')]
    const dup1 = makeExistingFile(originals[0])
    const dup2 = makeExistingFile(originals[0])

    const result = buildImageChanges([dup1, dup2], originals)
    expect(result.kept).toHaveLength(1)
  })

  it('skips existing images with unknown id', () => {
    const originals = [makeListingImage('a')]
    const unknown: ExistingImageFile = makeExistingFile(makeListingImage('unknown-id'))

    const result = buildImageChanges([unknown], originals)
    expect(result.kept).toHaveLength(0)
    expect(result.removed).toHaveLength(1)
    expect(result.removed[0].id).toBe('a')
  })

  it('preserves order within kept and added arrays', () => {
    const originals = [makeListingImage('a'), makeListingImage('b'), makeListingImage('c')]
    const current = [
      makeExistingFile(originals[2]),
      makeNewFile('new-1'),
      makeExistingFile(originals[0]),
      makeNewFile('new-2'),
    ]

    const result = buildImageChanges(current, originals)
    expect(result.kept.map((i) => i.id)).toEqual(['c', 'a'])
    expect(result.added).toHaveLength(2)
    expect(result.removed).toHaveLength(1)
    expect(result.removed[0].id).toBe('b')
  })

  it('mixed: keep some, add some, remove some', () => {
    const originals = [makeListingImage('a'), makeListingImage('b'), makeListingImage('c')]
    const current = [
      makeExistingFile(originals[0]),
      makeNewFile('new-1'),
      makeExistingFile(originals[2]),
    ]

    const result = buildImageChanges(current, originals)
    expect(result.kept.map((i) => i.id)).toEqual(['a', 'c'])
    expect(result.added).toHaveLength(1)
    expect(result.removed).toHaveLength(1)
    expect(result.removed[0].id).toBe('b')
  })

  it('records the form order with new and existing photos mixed', () => {
    const originals = [makeListingImage('a'), makeListingImage('b'), makeListingImage('c')]
    const current = [
      makeExistingFile(originals[2]),
      makeNewFile('new-1'),
      makeExistingFile(originals[0]),
      makeNewFile('new-2'),
    ]

    expect(buildImageChanges(current, originals).order).toEqual([
      { kind: 'kept', id: 'c' },
      { kind: 'added', index: 0 },
      { kind: 'kept', id: 'a' },
      { kind: 'added', index: 1 },
    ])
  })

  it('records a new photo as the main one when it is first', () => {
    const originals = [makeListingImage('a')]
    const current = [makeNewFile('new-1'), makeExistingFile(originals[0])]

    expect(buildImageChanges(current, originals).order).toEqual([
      { kind: 'added', index: 0 },
      { kind: 'kept', id: 'a' },
    ])
  })

  it('leaves skipped duplicates and unknown photos out of the order', () => {
    const originals = [makeListingImage('a')]
    const current = [
      makeExistingFile(originals[0]),
      makeExistingFile(originals[0]),
      makeExistingFile(makeListingImage('unknown-id')),
      makeNewFile('new-1'),
    ]

    expect(buildImageChanges(current, originals).order).toEqual([
      { kind: 'kept', id: 'a' },
      { kind: 'added', index: 0 },
    ])
  })

  it('all removed, all new', () => {
    const originals = [makeListingImage('a')]
    const current = [makeNewFile('new-1')]

    const result = buildImageChanges(current, originals)
    expect(result.kept).toHaveLength(0)
    expect(result.added).toHaveLength(1)
    expect(result.removed).toHaveLength(1)
    expect(result.removed[0].id).toBe('a')
  })
})

describe('validateImagesForSubmit', () => {
  it('returns clean result for ready images', () => {
    const result = validateImagesForSubmit([makeNewFile('a'), makeExistingFile(makeListingImage('b'))])
    expect(result.hasProcessing).toBe(false)
    expect(result.hasErrors).toBe(false)
    expect(result.errorMessages).toHaveLength(0)
  })

  it('detects processing images', () => {
    const processing: NewImageFile = { ...makeNewFile('a'), processing: true, processed: null }
    const result = validateImagesForSubmit([processing])
    expect(result.hasProcessing).toBe(true)
  })

  it('detects errored images', () => {
    const errored: NewImageFile = { ...makeNewFile('a'), error: 'Uszkodzony', processed: null }
    const result = validateImagesForSubmit([errored])
    expect(result.hasErrors).toBe(true)
    expect(result.errorMessages).toEqual(['Uszkodzony'])
  })

  it('collects multiple error messages', () => {
    const e1: NewImageFile = { ...makeNewFile('a'), error: 'Err 1', processed: null }
    const e2: NewImageFile = { ...makeNewFile('b'), error: 'Err 2', processed: null }
    const result = validateImagesForSubmit([e1, e2])
    expect(result.errorMessages).toEqual(['Err 1', 'Err 2'])
  })

  it('ignores existing images', () => {
    const result = validateImagesForSubmit([makeExistingFile(makeListingImage('a'))])
    expect(result.hasProcessing).toBe(false)
    expect(result.hasErrors).toBe(false)
  })
})

describe('existingToImageFile', () => {
  it('converts ListingImage to ExistingImageFile', () => {
    const image = makeListingImage('test-id')
    const result = existingToImageFile(image)
    expect(result.kind).toBe('existing')
    expect(result.id).toBe('test-id')
    if (result.kind === 'existing') {
      expect(result.image).toBe(image)
    }
    expect(result.previewUrl).toBe(image.thumbUrl)
  })
})
