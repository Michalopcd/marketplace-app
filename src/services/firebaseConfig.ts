import type { FirebaseOptions } from 'firebase/app'

/**
 * Reads the Firebase setup from Vite env variables (Issue #22). Pure, so it can be
 * tested without Firebase. Values come from `.env.local` (never committed); see `.env.example`.
 */
export interface FirebaseEnv {
  VITE_FIREBASE_API_KEY?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_STORAGE_BUCKET?: string
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  VITE_FIREBASE_APP_ID?: string
  VITE_USE_AUTH_EMULATOR?: string
  VITE_AUTH_EMULATOR_URL?: string
}

export interface FirebaseSetup {
  options: FirebaseOptions
  /** Auth Emulator URL, or `null` to use the real Firebase project. */
  emulatorUrl: string | null
}

/** The `demo-` prefix makes the emulator refuse to reach any real Firebase project. */
export const DEMO_PROJECT_ID = 'demo-now-marketplace'
export const DEFAULT_AUTH_EMULATOR_URL = 'http://127.0.0.1:9099'

/** Placeholder values: the emulator accepts any API key, so none of these is a secret. */
export const DEMO_FIREBASE_OPTIONS: FirebaseOptions = {
  apiKey: 'demo-api-key',
  authDomain: `${DEMO_PROJECT_ID}.firebaseapp.com`,
  projectId: DEMO_PROJECT_ID,
  appId: 'demo-app-id',
}

const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const satisfies readonly (keyof FirebaseEnv)[]

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

function read(env: FirebaseEnv, key: keyof FirebaseEnv): string | undefined {
  const value = env[key]?.trim()
  return value ? value : undefined
}

const INVALID_EMULATOR_URL_ERROR =
  'VITE_AUTH_EMULATOR_URL must look like http://localhost:<port> or http://127.0.0.1:<port>, without a path, query or fragment.'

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

/** Returns the normalized origin, e.g. `http://127.0.0.1:9099`, or throws. */
function resolveEmulatorUrl(env: FirebaseEnv): string {
  const raw = read(env, 'VITE_AUTH_EMULATOR_URL') ?? DEFAULT_AUTH_EMULATOR_URL
  const url = parseUrl(raw)
  if (url === null || !isLocalEmulatorUrl(url, raw)) throw new Error(INVALID_EMULATOR_URL_ERROR)
  return url.origin
}

export function resolveFirebaseSetup(env: FirebaseEnv): FirebaseSetup {
  if (read(env, 'VITE_USE_AUTH_EMULATOR') === 'true') {
    // Real project values are ignored on purpose: emulator runs (dev, E2E) stay local.
    return { options: { ...DEMO_FIREBASE_OPTIONS }, emulatorUrl: resolveEmulatorUrl(env) }
  }

  const missing = REQUIRED_KEYS.filter((key) => read(env, key) === undefined)
  if (missing.length > 0) {
    // Names only, never values.
    throw new Error(`Missing Firebase configuration: ${missing.join(', ')}. See .env.example.`)
  }

  const options: FirebaseOptions = {
    apiKey: read(env, 'VITE_FIREBASE_API_KEY'),
    authDomain: read(env, 'VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: read(env, 'VITE_FIREBASE_PROJECT_ID'),
    appId: read(env, 'VITE_FIREBASE_APP_ID'),
  }
  const storageBucket = read(env, 'VITE_FIREBASE_STORAGE_BUCKET')
  const messagingSenderId = read(env, 'VITE_FIREBASE_MESSAGING_SENDER_ID')
  if (storageBucket) options.storageBucket = storageBucket
  if (messagingSenderId) options.messagingSenderId = messagingSenderId

  return { options, emulatorUrl: null }
}
