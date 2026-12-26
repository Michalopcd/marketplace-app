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
] as const

async function loadFirebase(env: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  for (const key of ENV_KEYS) vi.stubEnv(key, env[key] ?? '')
  vi.resetModules()

  const appModule = await import('firebase/app')
  const authModule = await import('firebase/auth')
  const firestoreModule = await import('firebase/firestore')
  const storageModule = await import('firebase/storage')
  const { getFirebaseAuth, getFirebaseDb, isFirestoreAvailable } = await import('./firebase')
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

  it('uses the real project and never the emulator otherwise', async () => {
    const { getFirebaseAuth, appModule, authModule } = await loadFirebase({
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    })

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
    const { getFirebaseAuth } = await loadFirebase({})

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

  it('throws outside emulator mode (D11)', async () => {
    const { getFirebaseDb } = await loadFirebase({
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    })

    expect(() => getFirebaseDb()).toThrow('Firestore is only available in emulator mode')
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

  it('returns false when emulators are off (production mode)', async () => {
    const { isFirestoreAvailable } = await loadFirebase({
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    })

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

  it('throws outside emulator mode (D11)', async () => {
    const { getFirebaseStorage } = await loadFirebase({
      VITE_FIREBASE_API_KEY: 'api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    })

    expect(() => getFirebaseStorage()).toThrow('Cloud Storage is only available in emulator mode')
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
