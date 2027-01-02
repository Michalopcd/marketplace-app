import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { LISTING_ERROR_MESSAGES } from '../utils/listingErrors'

/**
 * Firestore's code is downloaded after the first render (Issue #84, stage 3). The services
 * keep their functions; these tests hold, finish or break that download at will.
 */
const isFirestoreAvailable = vi.fn(() => true)
const currentUserId = vi.fn<() => string | null>(() => 'anna')

const IDS = ['listing-1', 'listing-2']
const stop = vi.fn()
const code = {
  listings: {
    subscribeToListingsByIds: vi.fn(() => stop),
    subscribeToUserListings: vi.fn(() => stop),
    getListing: vi.fn(async () => null),
    createListing: vi.fn(async () => ({ id: 'new' })),
    updateListing: vi.fn(async () => ({ id: 'listing-1' })),
    setListingSold: vi.fn(async () => {}),
    deleteListing: vi.fn(async () => {}),
  },
  favorites: {
    subscribeToFavorites: vi.fn(() => stop),
    addFavorite: vi.fn(async () => {}),
    removeFavorite: vi.fn(async () => {}),
  },
  users: {
    checkAndRepairProfile: vi.fn(async () => ({ status: 'ready' })),
    ensureUserProfile: vi.fn(async () => null),
    getPublicUser: vi.fn(async () => null),
    updateProfile: vi.fn(async () => {}),
    saveAvatar: vi.fn(async () => 'firestore:users/anna/avatar/photo?v=1'),
  },
}

let downloads = 0
let finish: () => void
let fail: () => void

/** Every download of Firestore's code from now on waits for `finish` or `fail`. */
function holdDownload() {
  const gate = new Promise<typeof code>((resolve, reject) => {
    finish = () => resolve(code)
    fail = () => reject(new TypeError('Failed to fetch dynamically imported module: http://x/assets/firestore.js'))
  })
  gate.catch(() => {})
  vi.doMock('./firestore', () => {
    downloads++
    return gate
  })
}

/** Lets a finished or failed download reach the services. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

async function services() {
  const [loader, listings, favorites, users] = await Promise.all([
    import('./firestoreLoader'),
    import('./listingsService'),
    import('./favoritesService'),
    import('./usersService'),
  ])
  return { ...loader, ...listings, ...favorites, ...users }
}

const LOAD_ERROR = 'Nie udało się pobrać części aplikacji. Sprawdź połączenie i spróbuj ponownie.'

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  isFirestoreAvailable.mockReturnValue(true)
  currentUserId.mockReturnValue('anna')
  vi.doMock('./firebase', () => ({ isFirestoreAvailable, currentUserId }))
  downloads = 0
  holdDownload()
})

describe('subscriptions while Firestore downloads', () => {
  it('returns the stop function at once and starts one listener after the download', async () => {
    const { subscribeToListingsByIds } = await services()
    const onNext = vi.fn()
    const onError = vi.fn()

    const unsubscribe = subscribeToListingsByIds(IDS, onNext, onError)
    expect(unsubscribe).toBeTypeOf('function')
    await settle()
    expect(code.listings.subscribeToListingsByIds).not.toHaveBeenCalled()

    finish()
    await settle()
    expect(code.listings.subscribeToListingsByIds).toHaveBeenCalledExactlyOnceWith(IDS, onNext, onError)

    unsubscribe()
    unsubscribe()
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('never starts a listener that was stopped before the download finished', async () => {
    const { subscribeToListingsByIds, subscribeToFavorites, subscribeToUserListings } = await services()
    subscribeToListingsByIds(IDS, vi.fn(), vi.fn())()
    subscribeToFavorites('anna', vi.fn(), vi.fn())()
    subscribeToUserListings('anna', vi.fn(), vi.fn())()

    finish()
    await settle()
    expect(code.listings.subscribeToListingsByIds).not.toHaveBeenCalled()
    expect(code.favorites.subscribeToFavorites).not.toHaveBeenCalled()
    expect(code.listings.subscribeToUserListings).not.toHaveBeenCalled()
  })

  it('listens only for the second account when the user changes during the download', async () => {
    const { subscribeToFavorites } = await services()
    const stopAnna = subscribeToFavorites('anna', vi.fn(), vi.fn())
    stopAnna()
    subscribeToFavorites('bartek', vi.fn(), vi.fn())

    finish()
    await settle()
    expect(code.favorites.subscribeToFavorites).toHaveBeenCalledExactlyOnceWith(
      'bartek',
      expect.any(Function),
      expect.any(Function),
    )
  })

  it('downloads the code once for many callers', async () => {
    const { subscribeToListingsByIds, subscribeToFavorites, checkAndRepairProfile } = await services()
    subscribeToListingsByIds(IDS, vi.fn(), vi.fn())
    subscribeToFavorites('anna', vi.fn(), vi.fn())
    const check = checkAndRepairProfile('anna', 'Anna')

    finish()
    expect(await check).toEqual({ status: 'ready' })
    expect(downloads).toBe(1)
  })

  it('still throws at once for an invalid user id', async () => {
    const { subscribeToUserListings } = await services()
    expect(() => subscribeToUserListings('../x', vi.fn(), vi.fn())).toThrow('Nieprawidłowy identyfikator')
  })
})

describe('a failed download', () => {
  it('is reported once, in Polish, and never after stopping', async () => {
    const { subscribeToListingsByIds } = await services()
    const onError = vi.fn()
    const onErrorStopped = vi.fn()
    subscribeToListingsByIds(IDS, vi.fn(), onError)
    subscribeToListingsByIds(IDS, vi.fn(), onErrorStopped)()

    fail()
    await settle()
    expect(onError).toHaveBeenCalledOnce()
    expect(onError.mock.calls[0][0]).toMatchObject({ message: LOAD_ERROR, code: 'module-load-failed' })
    expect(onErrorStopped).not.toHaveBeenCalled()
  })

  it('rejects reads and writes with the same message, and the profile check reports "error"', async () => {
    const { getListing, addFavorite, checkAndRepairProfile } = await services()
    fail()

    await expect(getListing('listing-1')).rejects.toThrow(LOAD_ERROR)
    await expect(addFavorite('anna', 'listing-1')).rejects.toThrow(LOAD_ERROR)
    expect(await checkAndRepairProfile('anna', 'Anna')).toEqual({ status: 'error' })
  })

  it('is shared by parallel callers: one attempt, reported to the console once', async () => {
    const { loadFirestore } = await services()
    const results = Promise.allSettled([loadFirestore(), loadFirestore(), loadFirestore()])
    fail()
    expect((await results).map(({ status }) => status)).toEqual(['rejected', 'rejected', 'rejected'])
    expect(downloads).toBe(1)
    expect(console.error).toHaveBeenCalledOnce()
  })

  it('is tried again by the next call', async () => {
    const { subscribeToListingsByIds } = await services()
    subscribeToListingsByIds(IDS, vi.fn(), vi.fn())
    fail()
    await settle()

    holdDownload()
    finish()
    const onNext = vi.fn()
    subscribeToListingsByIds(IDS, onNext, vi.fn())
    await settle()
    expect(code.listings.subscribeToListingsByIds).toHaveBeenCalledExactlyOnceWith(IDS, onNext, expect.any(Function))
  })

  // Safari remembers a failed download, so there only a reload can fetch the code again.
  it('makes a user retry reload the page, but only online and only after such a failure', async () => {
    const reload = vi.fn()
    vi.stubGlobal('window', { location: { reload } })
    vi.stubGlobal('navigator', { onLine: true })
    const { subscribeToListingsByIds, reloadAfterFailedDownload } = await services()
    expect(reloadAfterFailedDownload()).toBe(false)

    subscribeToListingsByIds(IDS, vi.fn(), vi.fn())
    fail()
    await settle()
    vi.stubGlobal('navigator', { onLine: false })
    expect(reloadAfterFailedDownload()).toBe(false)
    expect(reload).not.toHaveBeenCalled()

    vi.stubGlobal('navigator', { onLine: true })
    expect(reloadAfterFailedDownload()).toBe(true)
    expect(reload).toHaveBeenCalledOnce()
  })

  // Firefox and Safari cut a running import when the user leaves the page: not a failure to
  // show on the page still visible until the next one answers.
  it('is not reported while the page is being left, but is if the user stays after all', async () => {
    const page = new EventTarget()
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page))
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page))
    const { subscribeToListingsByIds } = await services()
    const onError = vi.fn()
    subscribeToListingsByIds(IDS, vi.fn(), onError)
    await settle()

    vi.useFakeTimers()
    try {
      page.dispatchEvent(new Event('beforeunload'))
      fail()
      await vi.advanceTimersByTimeAsync(9_000)
      expect(onError).not.toHaveBeenCalled()
      expect(console.error).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(2_000)
      expect(onError).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves no listener on the page once the download has ended', async () => {
    const add = vi.fn()
    const remove = vi.fn()
    vi.stubGlobal('addEventListener', add)
    vi.stubGlobal('removeEventListener', remove)
    const { getListing } = await services()
    const read = getListing('listing-1')
    finish()
    await read
    expect(add).toHaveBeenCalledOnce()
    expect(remove.mock.calls).toEqual(add.mock.calls)
  })

  it('of a preload is silent', async () => {
    const { preloadFirestore } = await services()
    preloadFirestore()
    fail()
    await settle()
    expect(downloads).toBe(1)
  })
})

describe('writes while Firestore downloads', () => {
  type Services = Awaited<ReturnType<typeof services>>
  const listing = { id: 'listing-1' } as Parameters<Services['deleteListing']>[0]
  const input = {} as Parameters<Services['createListing']>[0]
  const changes = {} as Parameters<Services['updateListing']>[2]
  const profile = { name: 'Anna', bio: '', location: '' }

  // Every function of the services that writes, how it is called and the mock it must reach.
  const writes: [name: string, write: (s: Services) => Promise<unknown>, sent: Mock][] = [
    ['createListing', (s) => s.createListing(input, []), code.listings.createListing],
    ['updateListing', (s) => s.updateListing('listing-1', input, changes), code.listings.updateListing],
    ['setListingSold', (s) => s.setListingSold('listing-1', true), code.listings.setListingSold],
    ['deleteListing', (s) => s.deleteListing(listing), code.listings.deleteListing],
    ['addFavorite', (s) => s.addFavorite('anna', 'listing-1'), code.favorites.addFavorite],
    ['removeFavorite', (s) => s.removeFavorite('anna', 'listing-1'), code.favorites.removeFavorite],
    ['ensureUserProfile', (s) => s.ensureUserProfile('anna', 'Anna'), code.users.ensureUserProfile],
    ['updateProfile', (s) => s.updateProfile('anna', profile), code.users.updateProfile],
    ['saveAvatar', (s) => s.saveAvatar('anna', null), code.users.saveAvatar],
    ['checkAndRepairProfile', (s) => s.checkAndRepairProfile('anna', 'Anna'), code.users.checkAndRepairProfile],
  ]

  describe.each(writes)('%s', (name, write, sent) => {
    it.each([
      ['signs out', null],
      ['changes the account', 'bartek'],
    ])('is not sent when the user %s meanwhile', async (_name, next) => {
      const result = write(await services()).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      )
      currentUserId.mockReturnValue(next)
      finish()

      // The profile check never throws: it reports an error, as for any other failure.
      expect(await result).toEqual(
        name === 'checkAndRepairProfile'
          ? { value: { status: 'error' } }
          : { error: expect.objectContaining({ name: 'ListingError', code: 'session-changed' }) },
      )
      expect(sent).not.toHaveBeenCalled()
    })

    it('is sent once and returns its result when the session is the same', async () => {
      const result = write(await services())
      finish()
      const value = await result
      expect(sent).toHaveBeenCalledOnce()
      expect(value).toBe(await sent.mock.results[0].value)
    })
  })

  // The photo is compressed first, so the account can change before the service is even called.
  it('never save a photo for an account that is not the one signed in', async () => {
    const { saveAvatar } = await services()
    currentUserId.mockReturnValue('bartek')
    const write = saveAvatar('anna', new Blob(['x']))
    finish()
    await expect(write).rejects.toMatchObject({ code: 'session-changed' })
    expect(code.users.saveAvatar).not.toHaveBeenCalled()
  })

  it('pass their arguments on unchanged', async () => {
    const { addFavorite } = await services()
    const write = addFavorite('anna', 'listing-1')
    finish()
    await write
    expect(code.favorites.addFavorite).toHaveBeenCalledExactlyOnceWith('anna', 'listing-1')
  })

  it('report a cancelled publish as cancelled even when the download fails', async () => {
    const { createListing, isListingCreationCancelled } = await services()
    const controller = new AbortController()
    const publish = createListing({} as Parameters<typeof createListing>[0], [], undefined, {
      signal: controller.signal,
    })
    controller.abort()
    fail()
    expect(isListingCreationCancelled(await publish.catch((error: unknown) => error))).toBe(true)
  })
})

describe('without a usable Firebase configuration', () => {
  it('downloads nothing and reports the usual error, not synchronously', async () => {
    isFirestoreAvailable.mockReturnValue(false)
    const { subscribeToListingsByIds, getPublicUser, checkAndRepairProfile, preloadFirestore } = await services()
    const onError = vi.fn()
    subscribeToListingsByIds(IDS, vi.fn(), onError)
    expect(onError).not.toHaveBeenCalled()
    preloadFirestore()

    await settle()
    expect(onError.mock.calls[0][0]).toMatchObject({ message: LISTING_ERROR_MESSAGES.unknown })
    expect(await getPublicUser('anna')).toBeNull()
    expect(await checkAndRepairProfile('anna', 'Anna')).toEqual({ status: 'ready' })
    expect(downloads).toBe(0)
  })
})
