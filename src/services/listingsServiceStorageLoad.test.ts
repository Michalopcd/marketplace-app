import { describe, expect, it, vi } from 'vitest'
import { STORAGE_ERROR_MESSAGES } from '../utils/storageErrors'
import { createListing } from './listingsService'

/**
 * The Storage code is downloaded when photos are saved (Issue #79). When that
 * download fails (lost connection, new deploy), the user gets a Polish message,
 * not the browser's "Failed to fetch dynamically imported module: …".
 */
vi.mock('./storageService', () => {
  throw new TypeError('Failed to fetch dynamically imported module: http://x/assets/storageService.js')
})

const setDoc = vi.hoisted(() => vi.fn())
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({ id: 'listing-1' })),
  setDoc,
}))
vi.mock('./firebase', () => ({ getFirebaseDb: () => ({}) }))

describe('listingsService when the Storage code cannot be downloaded', () => {
  it('rejects with a Polish connection message and saves no listing', async () => {
    const photo = { full: new Blob(), thumbnail: new Blob() }
    const result = createListing(
      {
        userId: 'user-1',
        title: 'Lniana koszula',
        description: 'Lekka lniana koszula na lato.',
        price: 50,
        category: 'home',
        condition: 'good',
      } as Parameters<typeof createListing>[0],
      [{ processed: photo }] as unknown as Parameters<typeof createListing>[1],
    )

    await expect(result).rejects.toThrow(
      `Nie udało się przesłać zdjęcia 1 z 1. ${STORAGE_ERROR_MESSAGES.network}`,
    )
    expect(setDoc).not.toHaveBeenCalled()
  })
})
