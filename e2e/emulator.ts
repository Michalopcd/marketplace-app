import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'

/**
 * Firebase Emulator admin helpers for E2E tests (Issues #26, #33).
 *
 * The emulator addresses and project come from `.env.e2e`, the same file the app
 * reads in `vite --mode e2e`, so tests and app always talk to the same emulators.
 * Every call goes through `assertSafeEmulator`: it accepts only plain HTTP on
 * 127.0.0.1/localhost, the expected ports (as in firebase.json), and exactly the
 * project `demo-now-marketplace`, so these helpers can never touch a real Firebase project.
 */
const env = parseEnv(readFileSync(resolve(import.meta.dirname, '..', '.env.e2e'), 'utf8'))

export const EMULATOR_URL = env.VITE_AUTH_EMULATOR_URL ?? ''
export const FIRESTORE_EMULATOR_URL = env.VITE_FIRESTORE_EMULATOR_URL ?? ''
export const STORAGE_EMULATOR_URL = env.VITE_STORAGE_EMULATOR_URL ?? ''
export const PROJECT_ID = env.VITE_FIREBASE_PROJECT_ID ?? ''
const API_KEY = env.VITE_FIREBASE_API_KEY ?? ''

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost'])
const EXPECTED_PROJECT_ID = 'demo-now-marketplace'

const EMULATOR_PORTS: Record<string, string> = {
  auth: '9099',
  firestore: '8080',
  storage: '9199',
}

function refuse(reason: string): never {
  throw new Error(`Refusing to use emulator: ${reason}`)
}

function assertSafeUrl(url: string, name: string, expectedPort: string): void {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    refuse(`${name} "${url}" is not a valid URL.`)
  }
  if (parsed.protocol !== 'http:') refuse(`${name} "${url}" is not plain HTTP.`)
  if (!LOCAL_HOSTS.has(parsed.hostname)) refuse(`${name} host "${parsed.hostname}" is not 127.0.0.1 or localhost.`)
  if (parsed.port !== expectedPort) refuse(`${name} port "${parsed.port}" is not ${expectedPort}.`)
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    refuse(`${name} "${url}" must be an origin like http://127.0.0.1:${expectedPort}.`)
  }
}

export function assertSafeEmulator(
  url: string = EMULATOR_URL,
  projectId: string = PROJECT_ID,
): void {
  assertSafeUrl(url, 'Auth', EMULATOR_PORTS.auth)
  assertSafeUrl(FIRESTORE_EMULATOR_URL, 'Firestore', EMULATOR_PORTS.firestore)
  assertSafeUrl(STORAGE_EMULATOR_URL, 'Storage', EMULATOR_PORTS.storage)
  if (projectId !== EXPECTED_PROJECT_ID) refuse(`project "${projectId}" is not "${EXPECTED_PROJECT_ID}".`)
}

const identityToolkit = (path: string) => `${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/${path}`

// The emulator treats "Bearer owner" as an admin token; it means nothing to real Firebase.
const ADMIN_HEADERS = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

async function call(url: string, init: RequestInit): Promise<unknown> {
  assertSafeEmulator()
  const response = await fetch(url, init)
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`Auth Emulator request failed (${response.status}): ${JSON.stringify(body)}`)
  }
  return body
}

export interface EmulatorAccount {
  localId: string
  email: string
  password: string
  displayName: string
}

/** Creates an account through the emulator's REST API, without touching the UI. */
export async function createAccount(user: Omit<EmulatorAccount, 'localId'>): Promise<EmulatorAccount> {
  const body = await call(identityToolkit(`accounts:signUp?key=${API_KEY}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...user, returnSecureToken: true }),
  })
  if (typeof body !== 'object' || body === null || !('localId' in body) || typeof body.localId !== 'string') {
    throw new Error('Auth Emulator sign-up returned no localId.')
  }
  return { ...user, localId: body.localId }
}

/** Finds the account id for an e-mail, or `null`; used to clean up accounts made through the UI. */
export async function findAccountId(email: string): Promise<string | null> {
  const body = await call(identityToolkit(`projects/${PROJECT_ID}/accounts:lookup`), {
    method: 'POST',
    headers: ADMIN_HEADERS,
    body: JSON.stringify({ email: [email] }),
  })
  if (typeof body !== 'object' || body === null || !('users' in body) || !Array.isArray(body.users)) return null
  const [user]: unknown[] = body.users
  return typeof user === 'object' && user !== null && 'localId' in user && typeof user.localId === 'string'
    ? user.localId
    : null
}

/** Deletes one account by id; tests running in parallel keep theirs. */
export async function deleteAccount(localId: string): Promise<void> {
  await call(identityToolkit(`projects/${PROJECT_ID}/accounts:delete`), {
    method: 'POST',
    headers: ADMIN_HEADERS,
    body: JSON.stringify({ localId }),
  })
}
