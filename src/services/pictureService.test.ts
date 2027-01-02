import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const readPicture = vi.fn<(path: string) => Promise<Blob | null>>()
vi.mock('./firestoreLoader', () => ({ loadFirestore: async () => ({ pictures: { readPicture } }) }))

const src = (id: number | string) => `firestore:users/u${id}/avatar/photo?v=1`
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
let revoked: string[] = []
let service: typeof import('./pictureService')

beforeEach(async () => {
  vi.resetModules()
  readPicture.mockReset().mockImplementation(async () => new Blob(['x'], { type: 'image/webp' }))
  let created = 0
  revoked = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++created}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url))
  service = await import('./pictureService')
})
afterEach(() => vi.restoreAllMocks())

describe('pictureService (Issue #84)', () => {
  it('reads a picture once for everyone who shows it, also later', async () => {
    const first = service.holdPicture(src(1))
    const second = service.holdPicture(src(1))
    expect(await first.url).toBe('blob:1')
    expect(await second.url).toBe('blob:1')
    first.release()
    second.release()
    expect(await service.holdPicture(src(1)).url).toBe('blob:1')
    expect(readPicture).toHaveBeenCalledExactlyOnceWith('users/u1/avatar/photo')
  })

  it('reads a new version of the picture', async () => {
    await service.holdPicture(src(1)).url
    await service.holdPicture(src(1).replace('v=1', 'v=2')).url
    expect(readPicture).toHaveBeenCalledTimes(2)
  })

  it('frees the oldest pictures nobody shows and never one that is shown', async () => {
    const shown = service.holdPicture(src('shown'))
    await shown.url
    for (let i = 0; i <= service.MAX_UNUSED_PICTURES; i++) {
      const held = service.holdPicture(src(i))
      await held.url
      held.release()
      held.release()
    }
    await settle()
    expect(revoked).toEqual(['blob:2'])
    await service.holdPicture(src(0)).url
    expect(readPicture).toHaveBeenLastCalledWith('users/u0/avatar/photo')
  })

  it('frees a picture that arrives after it was dropped', async () => {
    let finish: (blob: Blob) => void = () => {}
    readPicture.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    service.holdPicture(src('slow')).release()
    for (let i = 0; i < service.MAX_UNUSED_PICTURES; i++) service.holdPicture(src(i)).release()
    await settle()
    const before = revoked.length
    finish(new Blob(['x']))
    await settle()
    expect(revoked.length).toBe(before + 1)
  })

  it('reads again after a failed download, but not a picture that does not exist', async () => {
    readPicture.mockRejectedValueOnce(new Error('offline'))
    await expect(service.holdPicture(src(1)).url).rejects.toThrow('offline')
    expect(await service.holdPicture(src(1)).url).toBe('blob:1')

    readPicture.mockResolvedValue(null)
    expect(await service.holdPicture(src(2)).url).toBeNull()
    expect(await service.holdPicture(src(2)).url).toBeNull()
    expect(readPicture).toHaveBeenCalledTimes(3)
  })

  it('shows a picture just saved without reading it', async () => {
    service.rememberPicture(src(1), new Blob(['mine']))
    expect(await service.holdPicture(src(1)).url).toBe('blob:1')
    expect(readPicture).not.toHaveBeenCalled()
  })
})
