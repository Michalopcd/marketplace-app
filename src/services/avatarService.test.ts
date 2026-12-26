import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProcessResult } from './imageService'

const mockProcessImage = vi.fn<(file: File) => Promise<ProcessResult>>()
vi.mock('./imageService', () => ({ processImage: (file: File) => mockProcessImage(file) }))

const mockUploadBlob = vi.fn<(path: string, blob: Blob, contentType: string) => Promise<{ downloadUrl: string }>>()
const mockDeleteFile = vi.fn<(path: string) => Promise<void>>()
vi.mock('./storageService', () => ({
  uploadBlob: (path: string, blob: Blob, contentType: string) => mockUploadBlob(path, blob, contentType),
  deleteFile: (path: string) => mockDeleteFile(path),
}))

const mockSetAvatarUrl = vi.fn<(uid: string, url: string | null) => Promise<string | null>>()
const mockGetAvatarUrlFromServer = vi.fn<(uid: string) => Promise<string | null>>()
vi.mock('./usersService', () => ({
  setAvatarUrl: (uid: string, url: string | null) => mockSetAvatarUrl(uid, url),
  getAvatarUrlFromServer: (uid: string) => mockGetAvatarUrlFromServer(uid),
}))

const BUCKET = 'demo-now-marketplace.firebasestorage.app'
vi.mock('./firebaseStorage', () => ({
  getFirebaseStorage: () => ({ app: { options: { storageBucket: BUCKET } } }),
}))

const { avatarPathFromUrl, removeAvatar, uploadAvatar } = await import('./avatarService')

const BASE = `http://127.0.0.1:9199/v0/b/${BUCKET}/o/`
const urlOf = (path: string) => `${BASE}${encodeURIComponent(path)}?alt=media&token=t-1`
const OLD_PATH = 'users/u1/avatar/old-1.webp'

const thumb = new Blob(['thumb'], { type: 'image/webp' })
const main = new Blob(['main'], { type: 'image/webp' })
const file = new File(['x'], 'photo.png', { type: 'image/png' })

function processed(extension: 'webp' | 'jpg' = 'webp'): ProcessResult {
  return {
    ok: true,
    image: { main, thumb, width: 1200, height: 900, mimeType: extension === 'webp' ? 'image/webp' : 'image/jpeg', extension },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockProcessImage.mockResolvedValue(processed())
  mockUploadBlob.mockImplementation(async (path) => ({ downloadUrl: urlOf(path) }))
  mockDeleteFile.mockResolvedValue()
  mockSetAvatarUrl.mockResolvedValue(null)
  mockGetAvatarUrlFromServer.mockResolvedValue(null)
})

describe('avatarPathFromUrl (Issue #56)', () => {
  const DEV_BUCKET = 'demo-now-marketplace-local.firebasestorage.app'
  const enc = encodeURIComponent(OLD_PATH)

  it.each([
    ['an E2E emulator URL', urlOf(OLD_PATH), BUCKET],
    ['a dev:local emulator URL', `http://127.0.0.1:9198/v0/b/${DEV_BUCKET}/o/${enc}?alt=media&token=t`, DEV_BUCKET],
    ['a Firebase Storage URL', `https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/${enc}?alt=media&token=t`, 'x.appspot.com'],
  ])('returns the path of the own avatar from %s in the app bucket', (_label, url, bucket) => {
    expect(avatarPathFromUrl(url, 'u1', bucket)).toBe(OLD_PATH)
  })

  it.each([
    ['null', null],
    ['text that is not a URL', 'not a url'],
    ['another user', urlOf('users/u2/avatar/a.webp')],
    ['a uid that only starts with the owner uid', urlOf('users/u10/avatar/a.webp')],
    ['a listing photo', urlOf('users/u1/listings/l1/a.webp')],
    ['a nested folder', urlOf('users/u1/avatar/x/a.webp')],
    ['path traversal', urlOf('users/u1/avatar/../../u2/avatar/a.webp')],
    ['a PNG file', urlOf('users/u1/avatar/a.png')],
    ['a URL without /o/', 'http://127.0.0.1:9199/users%2Fu1%2Favatar%2Fa.webp'],
    ['broken percent-encoding', `${BASE}users%2Fu1%2Favatar%2F%E0%A4%A.webp`],
    // Crafted URLs (Issue #56 review): only the app's own bucket counts.
    ['another bucket', `http://127.0.0.1:9199/v0/b/someone-else.appspot.com/o/${enc}?alt=media`],
    ['a bucket name that only starts with the app bucket', `http://127.0.0.1:9199/v0/b/${BUCKET}.evil/o/${enc}?alt=media`],
    ['the app bucket hidden deeper in the path', `https://evil.example/x/v0/b/${BUCKET}/o/${enc}?alt=media`],
    ['the dev bucket while the app uses the E2E bucket', `http://127.0.0.1:9198/v0/b/demo-now-marketplace-local.firebasestorage.app/o/${enc}?alt=media`],
    ['a non-HTTP scheme', `ftp://127.0.0.1:9199/v0/b/${BUCKET}/o/${enc}`],
  ])('returns null for %s', (_label, url) => {
    expect(avatarPathFromUrl(url, 'u1', BUCKET)).toBeNull()
  })

  it('returns null when the app has no Storage bucket configured', () => {
    expect(avatarPathFromUrl(urlOf(OLD_PATH), 'u1', undefined)).toBeNull()
  })
})

describe('uploadAvatar (Issue #56)', () => {
  it('uploads the ≤400 px thumbnail to a new file in the own avatar folder and saves its URL', async () => {
    const url = await uploadAvatar('u1', file)

    expect(mockProcessImage).toHaveBeenCalledWith(file)
    const [path, blob, type] = mockUploadBlob.mock.calls[0]
    expect(path).toMatch(/^users\/u1\/avatar\/[A-Za-z0-9_-]+\.webp$/)
    expect(blob).toBe(thumb)
    expect(type).toBe('image/webp')
    expect(mockSetAvatarUrl).toHaveBeenCalledWith('u1', urlOf(path))
    expect(url).toBe(urlOf(path))
    expect(mockDeleteFile).not.toHaveBeenCalled()
  })

  it('uses a JPEG name when the image fell back to JPEG', async () => {
    mockProcessImage.mockResolvedValue(processed('jpg'))
    await uploadAvatar('u1', file)
    expect(mockUploadBlob.mock.calls[0][0]).toMatch(/\.jpg$/)
    expect(mockUploadBlob.mock.calls[0][2]).toBe('image/jpeg')
  })

  it('gives every upload a new file name', async () => {
    await uploadAvatar('u1', file)
    await uploadAvatar('u1', file)
    expect(mockUploadBlob.mock.calls[0][0]).not.toBe(mockUploadBlob.mock.calls[1][0])
  })

  it('deletes the previous avatar after the new one is saved', async () => {
    mockSetAvatarUrl.mockResolvedValue(urlOf(OLD_PATH))
    await uploadAvatar('u1', file)
    expect(mockDeleteFile).toHaveBeenCalledTimes(1)
    expect(mockDeleteFile).toHaveBeenCalledWith(OLD_PATH)
  })

  it('does not delete a previous file from another bucket', async () => {
    mockSetAvatarUrl.mockResolvedValue(`http://127.0.0.1:9199/v0/b/other.appspot.com/o/${encodeURIComponent(OLD_PATH)}?alt=media`)
    await uploadAvatar('u1', file)
    expect(mockDeleteFile).not.toHaveBeenCalled()
  })

  it('does not delete a previous file outside the own avatar folder', async () => {
    mockSetAvatarUrl.mockResolvedValue(urlOf('users/u2/avatar/a.webp'))
    await uploadAvatar('u1', file)
    expect(mockDeleteFile).not.toHaveBeenCalled()
  })

  it('still succeeds when the previous file cannot be deleted', async () => {
    mockSetAvatarUrl.mockResolvedValue(urlOf(OLD_PATH))
    mockDeleteFile.mockRejectedValue(new Error('network'))
    await expect(uploadAvatar('u1', file)).resolves.toMatch(/^http/)
  })

  it('throws the image error and uploads nothing when processing fails', async () => {
    mockProcessImage.mockResolvedValue({ ok: false, error: { type: 'validation', message: 'Zły plik.' } })
    await expect(uploadAvatar('u1', file)).rejects.toThrow('Zły plik.')
    expect(mockUploadBlob).not.toHaveBeenCalled()
    expect(mockSetAvatarUrl).not.toHaveBeenCalled()
  })

  it('removes the uploaded file when uploadBlob fails after storing it (e.g. getDownloadURL)', async () => {
    mockUploadBlob.mockRejectedValue(new Error('storage/retry-limit-exceeded'))
    await expect(uploadAvatar('u1', file)).rejects.toThrow('storage/retry-limit-exceeded')

    const newPath = mockUploadBlob.mock.calls[0][0]
    expect(mockDeleteFile).toHaveBeenCalledTimes(1)
    expect(mockDeleteFile).toHaveBeenCalledWith(newPath)
    expect(mockSetAvatarUrl).not.toHaveBeenCalled()
  })

  it('reports the upload error even when that cleanup fails', async () => {
    mockUploadBlob.mockRejectedValue(new Error('storage/unknown'))
    mockDeleteFile.mockRejectedValue(new Error('network'))
    await expect(uploadAvatar('u1', file)).rejects.toThrow('storage/unknown')
  })

  it('never deletes the previous avatar when the upload fails', async () => {
    mockUploadBlob.mockRejectedValue(new Error('storage/unknown'))
    await expect(uploadAvatar('u1', file)).rejects.toThrow()
    expect(mockDeleteFile).not.toHaveBeenCalledWith(OLD_PATH)
  })

  it('does not change the profile when the upload fails', async () => {
    mockUploadBlob.mockRejectedValue(new Error('storage/unauthorized'))
    await expect(uploadAvatar('u1', file)).rejects.toThrow('storage/unauthorized')
    expect(mockSetAvatarUrl).not.toHaveBeenCalled()
  })

  describe('when saving the profile fails', () => {
    beforeEach(() => {
      mockSetAvatarUrl.mockRejectedValue(new Error('unavailable'))
    })

    it('removes the new file only after the server confirms the profile does not use it', async () => {
      mockGetAvatarUrlFromServer.mockResolvedValue(urlOf(OLD_PATH))
      await expect(uploadAvatar('u1', file)).rejects.toThrow('unavailable')

      const newPath = mockUploadBlob.mock.calls[0][0]
      expect(mockGetAvatarUrlFromServer).toHaveBeenCalledWith('u1')
      expect(mockDeleteFile).toHaveBeenCalledTimes(1)
      expect(mockDeleteFile).toHaveBeenCalledWith(newPath)
    })

    it('also removes it when the server shows no avatar at all', async () => {
      mockGetAvatarUrlFromServer.mockResolvedValue(null)
      await expect(uploadAvatar('u1', file)).rejects.toThrow('unavailable')
      expect(mockDeleteFile).toHaveBeenCalledWith(mockUploadBlob.mock.calls[0][0])
    })

    it('keeps the new file when the write reached the server after all', async () => {
      mockGetAvatarUrlFromServer.mockImplementation(async () => urlOf(mockUploadBlob.mock.calls[0][0]))
      await expect(uploadAvatar('u1', file)).rejects.toThrow('unavailable')
      expect(mockDeleteFile).not.toHaveBeenCalled()
    })

    it('keeps the new file when the server state cannot be checked', async () => {
      mockGetAvatarUrlFromServer.mockRejectedValue(new Error('offline'))
      await expect(uploadAvatar('u1', file)).rejects.toThrow('unavailable')
      expect(mockDeleteFile).not.toHaveBeenCalled()
    })

    it('never deletes the old avatar, since the new URL was not confirmed', async () => {
      mockGetAvatarUrlFromServer.mockResolvedValue(urlOf(OLD_PATH))
      await expect(uploadAvatar('u1', file)).rejects.toThrow('unavailable')
      expect(mockDeleteFile).not.toHaveBeenCalledWith(OLD_PATH)
    })
  })

  it('reports the save error even when removing the new file also fails', async () => {
    mockSetAvatarUrl.mockRejectedValue(new Error('permission-denied'))
    mockGetAvatarUrlFromServer.mockResolvedValue(null)
    mockDeleteFile.mockRejectedValue(new Error('network'))
    await expect(uploadAvatar('u1', file)).rejects.toThrow('permission-denied')
  })

  it('rejects an unsafe uid before touching Storage', async () => {
    await expect(uploadAvatar('../u2', file)).rejects.toThrow()
    expect(mockProcessImage).not.toHaveBeenCalled()
    expect(mockUploadBlob).not.toHaveBeenCalled()
  })
})

describe('removeAvatar (Issue #56)', () => {
  it('clears avatarUrl first and then deletes the old file', async () => {
    const order: string[] = []
    mockSetAvatarUrl.mockImplementation(async () => { order.push('profile'); return urlOf(OLD_PATH) })
    mockDeleteFile.mockImplementation(async () => { order.push('file') })

    await removeAvatar('u1')

    expect(mockSetAvatarUrl).toHaveBeenCalledWith('u1', null)
    expect(mockDeleteFile).toHaveBeenCalledWith(OLD_PATH)
    expect(order).toEqual(['profile', 'file'])
  })

  it('does nothing in Storage when there was no avatar', async () => {
    await removeAvatar('u1')
    expect(mockDeleteFile).not.toHaveBeenCalled()
  })

  it('does not delete a file that is not the own avatar', async () => {
    mockSetAvatarUrl.mockResolvedValue('https://evil.example/users%2Fu1%2Favatar%2Fa.webp')
    await removeAvatar('u1')
    expect(mockDeleteFile).not.toHaveBeenCalled()
  })

  it('keeps the profile change when the file cannot be deleted', async () => {
    mockSetAvatarUrl.mockResolvedValue(urlOf(OLD_PATH))
    mockDeleteFile.mockRejectedValue(new Error('network'))
    await expect(removeAvatar('u1')).resolves.toBeUndefined()
  })

  it('passes a profile error to the caller and deletes nothing', async () => {
    mockSetAvatarUrl.mockRejectedValue(new Error('permission-denied'))
    await expect(removeAvatar('u1')).rejects.toThrow('permission-denied')
    expect(mockDeleteFile).not.toHaveBeenCalled()
  })
})
