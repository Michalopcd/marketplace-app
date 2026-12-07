import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fakeApp = { name: '[DEFAULT]' }
const fakeAuth = { app: fakeApp }

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => fakeApp),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => fakeApp),
}))

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => fakeAuth),
  connectAuthEmulator: vi.fn(),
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
] as const

/** A fresh module per test (the Auth instance is memoized) with a known environment. */
async function loadFirebase(env: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  // Blank every key first, so a developer's .env.local cannot change the result.
  for (const key of ENV_KEYS) vi.stubEnv(key, env[key] ?? '')
  vi.resetModules()

  const appModule = await import('firebase/app')
  const authModule = await import('firebase/auth')
  const { getFirebaseAuth } = await import('./firebase')
  return { getFirebaseAuth, appModule, authModule }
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
