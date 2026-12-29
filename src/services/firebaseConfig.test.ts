import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AUTH_EMULATOR_URL,
  DEFAULT_FIRESTORE_EMULATOR_URL,
  DEFAULT_STORAGE_EMULATOR_URL,
  DEMO_FIREBASE_OPTIONS,
  DEMO_PROJECT_ID,
  resolveFirebaseSetup,
  type FirebaseEnv,
} from './firebaseConfig'

/** A complete production setup, as `vite build` sees it with `.env.production`. */
const realEnv: FirebaseEnv = {
  MODE: 'production',
  DEV: false,
  VITE_FIREBASE_TARGET: 'production',
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
  VITE_FIREBASE_STORAGE_BUCKET: 'now-marketplace.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

describe('resolveFirebaseSetup – real project', () => {
  it('builds the Firebase options from VITE_FIREBASE_* and does not use the emulator', () => {
    expect(resolveFirebaseSetup(realEnv)).toEqual({
      options: {
        apiKey: 'api-key',
        authDomain: 'now.firebaseapp.com',
        projectId: 'now-marketplace',
        storageBucket: 'now-marketplace.firebasestorage.app',
        messagingSenderId: '123',
        appId: '1:123:web:abc',
      },
      emulatorUrl: null,
      firestoreEmulatorUrl: null,
      storageEmulatorUrl: null,
    })
  })

  it('leaves out optional keys that are not set', () => {
    const { options } = resolveFirebaseSetup({
      ...realEnv,
      VITE_FIREBASE_MESSAGING_SENDER_ID: undefined,
    })

    expect(options).not.toHaveProperty('messagingSenderId')
  })

  it('names every missing required variable (and no values) in the error', () => {
    expect(() =>
      resolveFirebaseSetup({
        MODE: 'production',
        DEV: false,
        VITE_FIREBASE_TARGET: 'production',
        VITE_FIREBASE_API_KEY: 'secret-value',
        VITE_FIREBASE_APP_ID: '  ',
      }),
    ).toThrow(
      'Missing Firebase configuration: VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_APP_ID. See .env.example.',
    )
  })

  it.each(['false', 'TRUE', '1', undefined])(
    'treats VITE_USE_AUTH_EMULATOR=%s as "no emulator"',
    (flag) => {
      const setup = resolveFirebaseSetup({ ...realEnv, VITE_USE_AUTH_EMULATOR: flag })
      expect(setup.emulatorUrl).toBeNull()
      expect(setup.firestoreEmulatorUrl).toBeNull()
      expect(setup.storageEmulatorUrl).toBeNull()
    },
  )
})

// Issue #84: tests and local development must never reach the real project.
describe('resolveFirebaseSetup – guards of the real project', () => {
  it.each(['development', 'test', 'e2e', 'emulators', 'staging', undefined])(
    'refuses the real project in mode %s, even with a complete configuration',
    (MODE) => {
      expect(() => resolveFirebaseSetup({ ...realEnv, MODE })).toThrow(/npm run dev:local/)
    },
  )

  it.each([true, undefined])('refuses the real project on a dev server, e.g. "vite --mode production" (DEV=%s)', (DEV) => {
    expect(() => resolveFirebaseSetup({ ...realEnv, DEV })).toThrow(/npm run dev:local/)
  })

  it.each([undefined, '', 'Production', 'true', 'emulator'])(
    'refuses the real project when VITE_FIREBASE_TARGET is %s (e.g. only an old .env.local)',
    (target) => {
      expect(() => resolveFirebaseSetup({ ...realEnv, VITE_FIREBASE_TARGET: target })).toThrow(/VITE_FIREBASE_TARGET/)
    },
  )

  it('refuses contradictory settings: production target with the emulators on', () => {
    expect(() => resolveFirebaseSetup({ ...realEnv, VITE_USE_AUTH_EMULATOR: 'true' })).toThrow(/VITE_USE_AUTH_EMULATOR/)
  })

  it('refuses a demo project as the real one', () => {
    expect(() => resolveFirebaseSetup({ ...realEnv, VITE_FIREBASE_PROJECT_ID: 'demo-now-marketplace' })).toThrow(/demo-/)
  })

  it('never puts configuration values in an error', () => {
    for (const env of [{ ...realEnv, MODE: 'test' }, { ...realEnv, VITE_FIREBASE_TARGET: '' }]) {
      expect(() => resolveFirebaseSetup(env)).toThrow(/^(?!.*api-key)(?!.*now-marketplace)/s)
    }
  })
})

describe('resolveFirebaseSetup - Emulators', () => {
  it('needs no .env.local: uses the demo project and the default emulator URLs', () => {
    expect(resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true' })).toEqual({
      options: DEMO_FIREBASE_OPTIONS,
      emulatorUrl: DEFAULT_AUTH_EMULATOR_URL,
      firestoreEmulatorUrl: DEFAULT_FIRESTORE_EMULATOR_URL,
      storageEmulatorUrl: DEFAULT_STORAGE_EMULATOR_URL,
    })
  })

  it('includes storageBucket in demo options', () => {
    const { options } = resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true' })
    expect(options.storageBucket).toBe('demo-now-marketplace.firebasestorage.app')
  })

  it('ignores real project values, so emulator runs never reach a real project', () => {
    const { options } = resolveFirebaseSetup({ ...realEnv, VITE_FIREBASE_TARGET: '', VITE_USE_AUTH_EMULATOR: 'true' })

    expect(options.projectId).toBe(DEMO_PROJECT_ID)
    expect(options.projectId?.startsWith('demo-')).toBe(true)
    expect(options.apiKey).not.toBe('api-key')
  })

  describe('separate demo project (Issue #63)', () => {
    it('uses VITE_EMULATOR_PROJECT_ID for the project, auth domain and bucket', () => {
      const { options } = resolveFirebaseSetup({
        VITE_USE_AUTH_EMULATOR: 'true',
        VITE_EMULATOR_PROJECT_ID: 'demo-now-marketplace-local',
      })
      expect(options).toEqual({
        ...DEMO_FIREBASE_OPTIONS,
        projectId: 'demo-now-marketplace-local',
        authDomain: 'demo-now-marketplace-local.firebaseapp.com',
        storageBucket: 'demo-now-marketplace-local.firebasestorage.app',
      })
    })

    it('still ignores real project values next to it', () => {
      const { options } = resolveFirebaseSetup({
        ...realEnv,
        VITE_FIREBASE_TARGET: '',
        VITE_USE_AUTH_EMULATOR: 'true',
        VITE_EMULATOR_PROJECT_ID: 'demo-now-marketplace-local',
      })
      expect(options.projectId).toBe('demo-now-marketplace-local')
      expect(options.apiKey).toBe(DEMO_FIREBASE_OPTIONS.apiKey)
    })

    it('falls back to the default demo project when it is blank', () => {
      const { options } = resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_EMULATOR_PROJECT_ID: '  ' })
      expect(options.projectId).toBe(DEMO_PROJECT_ID)
    })

    it.each(['now-marketplace', 'my-real-project', 'demo-', 'demo-Now', 'demo-a/b', 'demo-a.b'])(
      'refuses %s, so the emulators can never reach a real project',
      (projectId) => {
        expect(() =>
          resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_EMULATOR_PROJECT_ID: projectId }),
        ).toThrow(/VITE_EMULATOR_PROJECT_ID/)
      },
    )

    it('is ignored outside emulator mode', () => {
      const setup = resolveFirebaseSetup({ ...realEnv, VITE_EMULATOR_PROJECT_ID: 'demo-x' })
      expect(setup.options.projectId).toBe(realEnv.VITE_FIREBASE_PROJECT_ID)
    })
  })

  it.each([
    ['http://localhost:9199', 'http://localhost:9199'],
    ['http://127.0.0.1:9099', 'http://127.0.0.1:9099'],
    ['  http://localhost:1  ', 'http://localhost:1'],
    ['http://localhost:65535', 'http://localhost:65535'],
    ['http://127.0.0.1:9099/', 'http://127.0.0.1:9099'],
    ['HTTP://LOCALHOST:9099', 'http://localhost:9099'],
  ])('accepts the local Auth emulator URL %s', (url, expected) => {
    expect(
      resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_AUTH_EMULATOR_URL: url })
        .emulatorUrl,
    ).toBe(expected)
  })

  it.each([
    ['http://localhost:8080', 'http://localhost:8080'],
    ['http://127.0.0.1:8080', 'http://127.0.0.1:8080'],
  ])('accepts the local Firestore emulator URL %s', (url, expected) => {
    expect(
      resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_FIRESTORE_EMULATOR_URL: url })
        .firestoreEmulatorUrl,
    ).toBe(expected)
  })

  it.each([
    ['http://localhost:9199', 'http://localhost:9199'],
    ['http://127.0.0.1:9199', 'http://127.0.0.1:9199'],
  ])('accepts the local Storage emulator URL %s', (url, expected) => {
    expect(
      resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_STORAGE_EMULATOR_URL: url })
        .storageEmulatorUrl,
    ).toBe(expected)
  })

  const rejectUrl = (key: keyof FirebaseEnv, url: string) => () =>
    resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', [key]: url })

  it.each([
    ['another protocol', 'https://localhost:9099'],
    ['another protocol', 'ws://127.0.0.1:9099'],
    ['a non-local host', 'http://example.com:9099'],
    ['a non-local host', 'http://10.0.0.5:9099'],
    ['a look-alike host', 'http://localhost.example.com:9099'],
    ['a look-alike host', 'http://127.0.0.1.nip.io:9099'],
    ['no port', 'http://localhost'],
    ['the default port only implied', 'http://localhost:80'],
    ['port 0', 'http://localhost:0'],
    ['a port out of range', 'http://localhost:65536'],
    ['a non-numeric port', 'http://localhost:abc'],
    ['a path', 'http://localhost:9099/auth'],
    ['a query', 'http://localhost:9099?ns=demo'],
    ['an empty query', 'http://localhost:9099/?'],
    ['a fragment', 'http://localhost:9099#top'],
    ['an empty fragment', 'http://localhost:9099#'],
    ['credentials', 'http://user:pass@localhost:9099'],
    ['no protocol', 'localhost:9099'],
    ['not a URL', 'not a url'],
  ])('rejects Auth emulator URL with %s (%s)', (_reason, url) => {
    expect(rejectUrl('VITE_AUTH_EMULATOR_URL', url)).toThrow(
      'VITE_AUTH_EMULATOR_URL must look like http://localhost:<port>',
    )
  })

  it.each([
    ['a non-local host', 'http://example.com:8080'],
    ['no port', 'http://localhost'],
    ['a path', 'http://localhost:8080/firestore'],
  ])('rejects Firestore emulator URL with %s (%s)', (_reason, url) => {
    expect(rejectUrl('VITE_FIRESTORE_EMULATOR_URL', url)).toThrow(
      'VITE_FIRESTORE_EMULATOR_URL must look like http://localhost:<port>',
    )
  })

  it.each([
    ['a non-local host', 'http://example.com:9199'],
    ['no port', 'http://localhost'],
    ['a path', 'http://localhost:9199/storage'],
  ])('rejects Storage emulator URL with %s (%s)', (_reason, url) => {
    expect(rejectUrl('VITE_STORAGE_EMULATOR_URL', url)).toThrow(
      'VITE_STORAGE_EMULATOR_URL must look like http://localhost:<port>',
    )
  })
})
