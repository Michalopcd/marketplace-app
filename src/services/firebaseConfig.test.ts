import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AUTH_EMULATOR_URL,
  DEMO_FIREBASE_OPTIONS,
  DEMO_PROJECT_ID,
  resolveFirebaseSetup,
  type FirebaseEnv,
} from './firebaseConfig'

const realEnv: FirebaseEnv = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'now.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'now-marketplace',
  VITE_FIREBASE_STORAGE_BUCKET: 'now-marketplace.appspot.com',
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
        storageBucket: 'now-marketplace.appspot.com',
        messagingSenderId: '123',
        appId: '1:123:web:abc',
      },
      emulatorUrl: null,
    })
  })

  it('leaves out optional keys that are not set', () => {
    const { options } = resolveFirebaseSetup({
      ...realEnv,
      VITE_FIREBASE_STORAGE_BUCKET: '',
      VITE_FIREBASE_MESSAGING_SENDER_ID: undefined,
    })

    expect(options).not.toHaveProperty('storageBucket')
    expect(options).not.toHaveProperty('messagingSenderId')
  })

  it('names every missing required variable (and no values) in the error', () => {
    expect(() =>
      resolveFirebaseSetup({ VITE_FIREBASE_API_KEY: 'secret-value', VITE_FIREBASE_APP_ID: '  ' }),
    ).toThrow(
      'Missing Firebase configuration: VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID. See .env.example.',
    )
  })

  it.each(['false', 'TRUE', '1', undefined])(
    'treats VITE_USE_AUTH_EMULATOR=%s as "no emulator"',
    (flag) => {
      expect(resolveFirebaseSetup({ ...realEnv, VITE_USE_AUTH_EMULATOR: flag }).emulatorUrl).toBeNull()
    },
  )
})

describe('resolveFirebaseSetup - Auth Emulator', () => {
  it('needs no .env.local: uses the demo project and the default emulator URL', () => {
    expect(resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true' })).toEqual({
      options: DEMO_FIREBASE_OPTIONS,
      emulatorUrl: DEFAULT_AUTH_EMULATOR_URL,
    })
  })

  it('ignores real project values, so emulator runs never reach a real project', () => {
    const { options } = resolveFirebaseSetup({ ...realEnv, VITE_USE_AUTH_EMULATOR: 'true' })

    expect(options.projectId).toBe(DEMO_PROJECT_ID)
    expect(options.projectId?.startsWith('demo-')).toBe(true)
    expect(options.apiKey).not.toBe('api-key')
  })

  it.each([
    ['http://localhost:9199', 'http://localhost:9199'],
    ['http://127.0.0.1:9099', 'http://127.0.0.1:9099'],
    ['  http://localhost:1  ', 'http://localhost:1'],
    ['http://localhost:65535', 'http://localhost:65535'],
    // A bare trailing slash is not a path: it is dropped.
    ['http://127.0.0.1:9099/', 'http://127.0.0.1:9099'],
    ['HTTP://LOCALHOST:9099', 'http://localhost:9099'],
  ])('accepts the local emulator URL %s', (url, expected) => {
    expect(
      resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_AUTH_EMULATOR_URL: url })
        .emulatorUrl,
    ).toBe(expected)
  })

  const rejectEmulatorUrl = (url: string) => () =>
    resolveFirebaseSetup({ VITE_USE_AUTH_EMULATOR: 'true', VITE_AUTH_EMULATOR_URL: url })
  const INVALID_URL_ERROR =
    'VITE_AUTH_EMULATOR_URL must look like http://localhost:<port> or http://127.0.0.1:<port>, without a path, query or fragment.'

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
  ])('rejects %s (%s)', (_reason, url) => {
    expect(rejectEmulatorUrl(url)).toThrow(INVALID_URL_ERROR)
  })
})
