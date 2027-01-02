import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AvatarResult } from './imageService'

const processAvatar = vi.fn<(file: File) => Promise<AvatarResult>>()
vi.mock('./imageService', () => ({ processAvatar: (file: File) => processAvatar(file) }))
const saveAvatar = vi.fn<(uid: string, photo: Blob | null) => Promise<string | null>>()
vi.mock('./usersService', () => ({ saveAvatar: (uid: string, photo: Blob | null) => saveAvatar(uid, photo) }))
const rememberPicture = vi.fn()
vi.mock('./pictureService', () => ({ rememberPicture: (src: string, photo: Blob) => rememberPicture(src, photo) }))

const { removeAvatar, uploadAvatar } = await import('./avatarService')

const URL = 'firestore:users/u1/avatar/photo?v=1'
const blob = new Blob(['photo'], { type: 'image/webp' })
const file = new File(['x'], 'photo.png', { type: 'image/png' })

beforeEach(() => {
  vi.clearAllMocks()
  processAvatar.mockResolvedValue({ ok: true, blob })
  saveAvatar.mockResolvedValue(URL)
})

describe('uploadAvatar', () => {
  it('saves the compressed photo and returns its address', async () => {
    expect(await uploadAvatar('u1', file)).toBe(URL)
    expect(processAvatar).toHaveBeenCalledWith(file)
    expect(saveAvatar).toHaveBeenCalledExactlyOnceWith('u1', blob)
  })

  it('keeps the saved photo for display, so showing it reads nothing', async () => {
    await uploadAvatar('u1', file)
    expect(rememberPicture).toHaveBeenCalledExactlyOnceWith(URL, blob)
  })

  it('saves nothing when the file is not a usable photo', async () => {
    processAvatar.mockResolvedValue({ ok: false, error: { type: 'validation', message: 'Zły plik.' } })
    await expect(uploadAvatar('u1', file)).rejects.toThrow('Zły plik.')
    expect(saveAvatar).not.toHaveBeenCalled()
  })

  it('passes a failed save on and does not show the photo as saved', async () => {
    saveAvatar.mockRejectedValue(new Error('unavailable'))
    await expect(uploadAvatar('u1', file)).rejects.toThrow('unavailable')
    expect(rememberPicture).not.toHaveBeenCalled()
  })
})

describe('removeAvatar', () => {
  it('removes the photo and passes errors on', async () => {
    saveAvatar.mockResolvedValueOnce(null)
    await expect(removeAvatar('u1')).resolves.toBeUndefined()
    expect(saveAvatar).toHaveBeenCalledExactlyOnceWith('u1', null)
    saveAvatar.mockRejectedValueOnce(new Error('permission-denied'))
    await expect(removeAvatar('u1')).rejects.toThrow('permission-denied')
  })
})
