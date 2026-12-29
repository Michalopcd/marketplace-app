import type { FirebaseOptions } from 'firebase/app'

/**
 * Reads the Firebase setup from Vite env variables (Issues #22, #33). Pure, so it can
 * be tested without Firebase.
 *
 * Three environments (Issue #84): development and tests use only the local emulators;
 * the real project opens only in a production build with `VITE_FIREBASE_TARGET=production`
 * (`.env.production`, never committed; see `.env.example`). Everything else is an error,
 * so a wrong or leftover variable can stop the app but never lead a test to real data.
 */
export interface FirebaseEnv {
  /** Vite's mode: `production` for `vite build`, `development`, `test`, `e2e` or `emulators`. */
  MODE?: string
  /** Vite's flag of a dev server; exactly `false` in a build. */
  DEV?: boolean
  /** Exactly `production` allows the real project, and only together with that mode. */
  VITE_FIREBASE_TARGET?: string
  VITE_FIREBASE_API_KEY?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_STORAGE_BUCKET?: string
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  VITE_FIREBASE_APP_ID?: string
  VITE_USE_AUTH_EMULATOR?: string
  VITE_AUTH_EMULATOR_URL?: string
  VITE_FIRESTORE_EMULATOR_URL?: string
  VITE_STORAGE_EMULATOR_URL?: string
  /** Optional demo project for the emulators, e.g. `npm run dev:local` (Issue #63). */
  VITE_EMULATOR_PROJECT_ID?: string
}

export interface FirebaseSetup {
  options: FirebaseOptions
  /** Auth Emulator URL, or `null` to use the real Firebase project. */
  emulatorUrl: string | null
  /** Firestore Emulator URL, or `null` to use the real Firebase project. */
  firestoreEmulatorUrl: string | null
  /** Storage Emulator URL, or `null` to use the real Firebase project. */
  storageEmulatorUrl: string | null
}

/** The `demo-` prefix makes the emulator refuse to reach any real Firebase project. */
export const DEMO_PROJECT_ID = 'demo-now-marketplace'
export const DEFAULT_AUTH_EMULATOR_URL = 'http://127.0.0.1:9099'
export const DEFAULT_FIRESTORE_EMULATOR_URL = 'http://127.0.0.1:8080'
export const DEFAULT_STORAGE_EMULATOR_URL = 'http://127.0.0.1:9199'

/** Placeholder values: the emulator accepts any API key, so none of these is a secret. */
export const DEMO_FIREBASE_OPTIONS: FirebaseOptions = {
  apiKey: 'demo-api-key',
  authDomain: `${DEMO_PROJECT_ID}.firebaseapp.com`,
  projectId: DEMO_PROJECT_ID,
  storageBucket: `${DEMO_PROJECT_ID}.firebasestorage.app`,
  appId: 'demo-app-id',
}

const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_APP_ID',
] as const satisfies readonly (keyof FirebaseEnv)[]

/** Lowercase letters, digits and dashes after `demo-`; never a real project id. */
const DEMO_PROJECT_PATTERN = /^demo-[a-z0-9]+(?:-[a-z0-9]+)*$/

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

function read(env: FirebaseEnv, key: Exclude<keyof FirebaseEnv, 'DEV'>): string | undefined {
  const value = env[key]?.trim()
  return value ? value : undefined
}

function invalidEmulatorUrlError(key: string): string {
  return `${key} must look like http://localhost:<port> or http://127.0.0.1:<port>, without a path, query or fragment.`
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

/**
 * Accepts only `http://localhost:<port>` or `http://127.0.0.1:<port>`: plain HTTP,
 * an explicit port 1–65535, and nothing else (no credentials, path, query or fragment).
 */
function isLocalEmulatorUrl(url: URL, raw: string): boolean {
  const port = Number(url.port)
  return (
    url.protocol === 'http:' &&
    LOCAL_HOSTS.has(url.hostname) &&
    // URL drops a default port (":80"), so an empty port means none was given explicitly.
    url.port !== '' &&
    Number.isInteger(port) &&
    port >= 1 &&
    port <= 65535 &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '' &&
    // URL also drops an empty "?" or "#", so check the raw value for them.
    !/[?#]/.test(raw)
  )
}

type EmulatorUrlKey = 'VITE_AUTH_EMULATOR_URL' | 'VITE_FIRESTORE_EMULATOR_URL' | 'VITE_STORAGE_EMULATOR_URL'

/** Returns the normalized origin, e.g. `http://127.0.0.1:9099`, or throws. */
function resolveEmulatorUrl(env: FirebaseEnv, key: EmulatorUrlKey, defaultUrl: string): string {
  const raw = read(env, key) ?? defaultUrl
  const url = parseUrl(raw)
  if (url === null || !isLocalEmulatorUrl(url, raw)) throw new Error(invalidEmulatorUrlError(key))
  return url.origin
}

/**
 * Demo options for the emulators. `VITE_EMULATOR_PROJECT_ID` picks another `demo-` project,
 * so `npm run dev:local` keeps its data apart from the E2E project (Issue #63).
 */
function resolveDemoOptions(env: FirebaseEnv): FirebaseOptions {
  const projectId = read(env, 'VITE_EMULATOR_PROJECT_ID')
  if (projectId === undefined) return { ...DEMO_FIREBASE_OPTIONS }
  if (!DEMO_PROJECT_PATTERN.test(projectId)) {
    throw new Error(
      'VITE_EMULATOR_PROJECT_ID must start with "demo-" and contain only lowercase letters, digits and dashes.',
    )
  }
  return {
    ...DEMO_FIREBASE_OPTIONS,
    projectId,
    authDomain: `${projectId}.firebaseapp.com`,
    storageBucket: `${projectId}.firebasestorage.app`,
  }
}

/** Throws unless this is a production build (not `vite --mode production`) that asks for the real project. */
function assertProductionTarget(env: FirebaseEnv): void {
  if (env.MODE !== 'production' || env.DEV !== false) {
    throw new Error(
      'The real Firebase project is available only in a production build. ' +
        'For local work run "npm run dev:local", or set VITE_USE_AUTH_EMULATOR=true.',
    )
  }
  if (read(env, 'VITE_FIREBASE_TARGET') !== 'production') {
    throw new Error(
      'This build has no Firebase target. Set VITE_FIREBASE_TARGET=production in .env.production. See .env.example.',
    )
  }
}

export function resolveFirebaseSetup(env: FirebaseEnv): FirebaseSetup {
  if (read(env, 'VITE_USE_AUTH_EMULATOR') === 'true') {
    if (read(env, 'VITE_FIREBASE_TARGET') === 'production') {
      throw new Error('VITE_FIREBASE_TARGET=production cannot be used together with VITE_USE_AUTH_EMULATOR=true.')
    }
    return {
      options: resolveDemoOptions(env),
      emulatorUrl: resolveEmulatorUrl(env, 'VITE_AUTH_EMULATOR_URL', DEFAULT_AUTH_EMULATOR_URL),
      firestoreEmulatorUrl: resolveEmulatorUrl(env, 'VITE_FIRESTORE_EMULATOR_URL', DEFAULT_FIRESTORE_EMULATOR_URL),
      storageEmulatorUrl: resolveEmulatorUrl(env, 'VITE_STORAGE_EMULATOR_URL', DEFAULT_STORAGE_EMULATOR_URL),
    }
  }

  assertProductionTarget(env)

  const missing = REQUIRED_KEYS.filter((key) => read(env, key) === undefined)
  if (missing.length > 0) {
    throw new Error(`Missing Firebase configuration: ${missing.join(', ')}. See .env.example.`)
  }

  if (read(env, 'VITE_FIREBASE_PROJECT_ID')?.startsWith('demo-')) {
    throw new Error('VITE_FIREBASE_PROJECT_ID is a "demo-" project, which exists only in the emulators.')
  }

  const options: FirebaseOptions = {
    apiKey: read(env, 'VITE_FIREBASE_API_KEY'),
    authDomain: read(env, 'VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: read(env, 'VITE_FIREBASE_PROJECT_ID'),
    storageBucket: read(env, 'VITE_FIREBASE_STORAGE_BUCKET'),
    appId: read(env, 'VITE_FIREBASE_APP_ID'),
  }
  const messagingSenderId = read(env, 'VITE_FIREBASE_MESSAGING_SENDER_ID')
  if (messagingSenderId) options.messagingSenderId = messagingSenderId

  return { options, emulatorUrl: null, firestoreEmulatorUrl: null, storageEmulatorUrl: null }
}
