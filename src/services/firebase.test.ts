import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fakeApp = { name: '[DEFAULT]' }
const fakeAuth = { app: fakeApp }
const fakeDb = { type: 'firestore' }
const fakeStorage = { app: fakeApp }

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => fakeApp),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => fakeApp),
}))

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => fakeAuth),
  initializeAuth: vi.fn(() => fakeAuth),
  indexedDBLocalPersistence: 'indexedDB',
  browserLocalPersistence: 'local',
  browserSessionPersistence: 'session',
  connectAuthEmulator: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => fakeDb),
  connectFirestoreEmulator: vi.fn(),
}))

vi.mock('firebase/storage', () => ({
  getStorage: vi.fn(() => fakeStorage),
  connectStorageEmulator: vi.fn(),
}))

const ENV_KEYS = [
  'MODE',
  'VITE_FIREBASE_TARGET',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_USE_AUTH_EMULATOR',
  'VITE_AUTH_EMULATOR_URL',
  'VITE_FIRESTORE_EMULATOR_URL',
  'VITE_STORAGE_EMULATOR_URL',
  'VITE_EMULATOR_PROJECT_ID',
] as const

/** What a production build with `.env.production` contains (Issue #84). */
const PRODUCTION_ENV = {
  MODE: 'production',
  VITE_FIREBASE_TARGET: 'production',
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
  VITE_FIREBASE_STORAGE_BUCKET: 'now-marketplace.firebasestorage.app',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

/** `DEV` is false as in every build; pass true for a dev server. */
async function loadFirebase(env: Partial<Record<(typeof ENV_KEYS)[number], string>>, DEV = false) {
  vi.stubEnv('DEV', DEV)
  for (const key of ENV_KEYS) vi.stubEnv(key, env[key] ?? '')
  vi.resetModules()

  const appModule = await import('firebase/app')
  const authModule = await import('firebase/auth')
  const firestoreModule = await import('firebase/firestore')
  const storageModule = await import('firebase/storage')
  const { getFirebaseAuth, isFirestoreAvailable } = await import('./firebase')
  const { getFirebaseDb } = await import('./firestore/db')
  const { getFirebaseStorage } = await import('./firebaseStorage')
  return { getFirebaseAuth, getFirebaseDb, getFirebaseStorage, isFirestoreAvailable, appModule, authModule, firestoreModule, storageModule }
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('getFirebaseAuth', () => {
  it('connects to the Auth Emulator when VITE_USE_AUTH_EMULATOR=true', async () => {
    const { getFirebaseAuth, appModule, authModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(getFirebaseAuth()).toBe(fakeAuth)
    expect(appModule.initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'demo-now-marketplace' }),
    )
    expect(authModule.connectAuthEmulator).toHaveBeenCalledWith(
      fakeAuth,
      'http://127.0.0.1:9099',
      { disableWarnings: true },
    )
  })

  it('uses the real project and never the emulator in a production build', async () => {
    const { getFirebaseAuth, appModule, authModule } = await loadFirebase(PRODUCTION_ENV)

    getFirebaseAuth()

    expect(appModule.initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'api-key', projectId: 'now-marketplace' }),
    )
    expect(authModule.connectAuthEmulator).not.toHaveBeenCalled()
  })

  // Issue #79: `getAuth` also loads the popup/redirect sign-in code and Google's
  // iframe script (gapi), which the app never uses (e-mail and password only).
  it('creates Auth with the default persistence but without the popup/redirect resolver', async () => {
    const { getFirebaseAuth, authModule } = await loadFirebase({ VITE_USE_AUTH_EMULATOR: 'true' })

    getFirebaseAuth()

    expect(authModule.initializeAuth).toHaveBeenCalledWith(expect.anything(), {
      persistence: ['indexedDB', 'local', 'session'],
    })
    expect(authModule.getAuth).not.toHaveBeenCalled()
  })

  it('initializes Firebase once and returns the same Auth instance', async () => {
    const { getFirebaseAuth, appModule, authModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(getFirebaseAuth()).toBe(getFirebaseAuth())
    expect(appModule.initializeApp).toHaveBeenCalledTimes(1)
    expect(authModule.connectAuthEmulator).toHaveBeenCalledTimes(1)
  })

  it('reuses an app that already exists (e.g. after a hot reload)', async () => {
    const { getFirebaseAuth, appModule } = await loadFirebase({ VITE_USE_AUTH_EMULATOR: 'true' })
    vi.mocked(appModule.getApps).mockReturnValueOnce([fakeApp as never])

    getFirebaseAuth()

    expect(appModule.initializeApp).not.toHaveBeenCalled()
    expect(appModule.getApp).toHaveBeenCalled()
  })

  it('does not touch Firebase on import, only on first use', async () => {
    const { appModule } = await loadFirebase({})

    expect(appModule.initializeApp).not.toHaveBeenCalled()
  })

  it('throws a clear error when the configuration is missing', async () => {
    const { getFirebaseAuth } = await loadFirebase({ MODE: 'production', VITE_FIREBASE_TARGET: 'production' })

    expect(() => getFirebaseAuth()).toThrow('Missing Firebase configuration')
  })
})

describe('getFirebaseDb', () => {
  it('connects to the Firestore Emulator when VITE_USE_AUTH_EMULATOR=true', async () => {
    const { getFirebaseDb, firestoreModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(getFirebaseDb()).toBe(fakeDb)
    expect(firestoreModule.connectFirestoreEmulator).toHaveBeenCalledWith(fakeDb, '127.0.0.1', 8080)
  })

  it('returns the same Firestore instance on repeated calls', async () => {
    const { getFirebaseDb, firestoreModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(getFirebaseDb()).toBe(getFirebaseDb())
    expect(firestoreModule.connectFirestoreEmulator).toHaveBeenCalledTimes(1)
  })

  it('uses the real Firestore in a production build, without the emulator (Issue #84)', async () => {
    const { getFirebaseDb, firestoreModule } = await loadFirebase(PRODUCTION_ENV)

    expect(getFirebaseDb()).toBe(fakeDb)
    expect(firestoreModule.connectFirestoreEmulator).not.toHaveBeenCalled()
  })

  it('never opens the real Firestore on a dev server in production mode', async () => {
    const { getFirebaseDb, appModule } = await loadFirebase(PRODUCTION_ENV, true)

    expect(() => getFirebaseDb()).toThrow(/npm run dev:local/)
    expect(appModule.initializeApp).not.toHaveBeenCalled()
  })

  it.each(['test', 'development', 'e2e'])('never opens the real Firestore in mode %s', async (MODE) => {
    const { getFirebaseDb, appModule, firestoreModule } = await loadFirebase({ ...PRODUCTION_ENV, MODE })

    expect(() => getFirebaseDb()).toThrow(/npm run dev:local/)
    expect(appModule.initializeApp).not.toHaveBeenCalled()
    expect(firestoreModule.getFirestore).not.toHaveBeenCalled()
  })

  it('uses a custom Firestore emulator URL when set', async () => {
    const { getFirebaseDb, firestoreModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
      VITE_FIRESTORE_EMULATOR_URL: 'http://localhost:9090',
    })

    getFirebaseDb()
    expect(firestoreModule.connectFirestoreEmulator).toHaveBeenCalledWith(fakeDb, 'localhost', 9090)
  })
})

describe('isFirestoreAvailable', () => {
  it('returns true when emulators are enabled', async () => {
    const { isFirestoreAvailable } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(isFirestoreAvailable()).toBe(true)
  })

  it('returns true in a production build (Issue #84)', async () => {
    const { isFirestoreAvailable } = await loadFirebase(PRODUCTION_ENV)

    expect(isFirestoreAvailable()).toBe(true)
  })

  it('returns false without a usable configuration instead of breaking the page', async () => {
    const { isFirestoreAvailable } = await loadFirebase({ MODE: 'development' })

    expect(isFirestoreAvailable()).toBe(false)
  })
})

describe('getFirebaseStorage (firebaseStorage.ts)', () => {
  // Issue #79: one Firebase app for Auth, Firestore and Storage, even though
  // Storage lives in its own module.
  it('uses the same Firebase app as Auth, initialized once', async () => {
    const { getFirebaseAuth, getFirebaseStorage, appModule, storageModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    getFirebaseAuth()
    vi.mocked(appModule.getApps).mockReturnValue([fakeApp as never])
    getFirebaseStorage()

    expect(appModule.initializeApp).toHaveBeenCalledTimes(1)
    expect(storageModule.getStorage).toHaveBeenCalledWith(fakeApp)
  })

  it('connects to the Storage Emulator when VITE_USE_AUTH_EMULATOR=true', async () => {
    const { getFirebaseStorage, storageModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(getFirebaseStorage()).toBe(fakeStorage)
    expect(storageModule.connectStorageEmulator).toHaveBeenCalledWith(fakeStorage, '127.0.0.1', 9199)
  })

  it('returns the same Storage instance on repeated calls', async () => {
    const { getFirebaseStorage, storageModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
    })

    expect(getFirebaseStorage()).toBe(getFirebaseStorage())
    expect(storageModule.connectStorageEmulator).toHaveBeenCalledTimes(1)
  })

  it('uses the real Storage in a production build, without the emulator (Issue #84)', async () => {
    const { getFirebaseStorage, storageModule } = await loadFirebase(PRODUCTION_ENV)

    expect(getFirebaseStorage()).toBe(fakeStorage)
    expect(storageModule.connectStorageEmulator).not.toHaveBeenCalled()
  })

  it('never opens the real Storage in tests', async () => {
    const { getFirebaseStorage, storageModule } = await loadFirebase({ ...PRODUCTION_ENV, MODE: 'test' })

    expect(() => getFirebaseStorage()).toThrow(/npm run dev:local/)
    expect(storageModule.getStorage).not.toHaveBeenCalled()
  })

  it('uses a custom Storage emulator URL when set', async () => {
    const { getFirebaseStorage, storageModule } = await loadFirebase({
      VITE_USE_AUTH_EMULATOR: 'true',
      VITE_STORAGE_EMULATOR_URL: 'http://localhost:9299',
    })

    getFirebaseStorage()
    expect(storageModule.connectStorageEmulator).toHaveBeenCalledWith(fakeStorage, 'localhost', 9299)
  })
})
