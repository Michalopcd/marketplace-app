/**
 * Scoped clean-up for integration tests on the local emulators
 * (project demo-now-marketplace).
 *
 * Tests share the emulators with manual testing and with other test runs, so
 * nothing here clears a whole database, bucket or project. Every function
 * takes the ids of accounts a test created itself and removes only data that
 * belongs to those accounts. The emulator "owner" token bypasses the Security
 * Rules for that clean-up only; the tests themselves always run as real users.
 */
export const PROJECT_ID = 'demo-now-marketplace'
export const BUCKET = `${PROJECT_ID}.firebasestorage.app`

const FIRESTORE = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`
const STORAGE = `http://127.0.0.1:9199/v0/b/${BUCKET}/o`
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}`
const ADMIN_HEADERS = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

const SAFE_ID = /^[A-Za-z0-9_-]+$/

function requireSafeId(id: string): void {
  // Guards against an empty or odd id widening a path or a prefix.
  if (!SAFE_ID.test(id)) {
    throw new Error(`Refusing to clean up with an unsafe id: "${id}"`)
  }
}

async function expectOk(response: Response, what: string, allowNotFound = false): Promise<void> {
  if (response.ok || (allowNotFound && response.status === 404)) return
  throw new Error(`${what} failed: ${response.status} ${await response.text()}`)
}

/** Ids of the listings whose `userId` is this account. */
export async function listingIdsOf(uid: string): Promise<string[]> {
  requireSafeId(uid)
  const response = await fetch(`${FIRESTORE}:runQuery`, {
    method: 'POST',
    headers: ADMIN_HEADERS,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'listings' }],
        where: {
          fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: uid } },
        },
      },
    }),
  })
  await expectOk(response, 'Listing query')

  const rows = (await response.json()) as { document?: { name: string } }[]
  return rows.flatMap((row) => (row.document ? [row.document.name.split('/').pop() ?? ''] : []))
}

/** Storage object names under `users/{uid}/`. */
export async function filesOf(uid: string): Promise<string[]> {
  requireSafeId(uid)
  const response = await fetch(
    `${STORAGE}?prefix=${encodeURIComponent(`users/${uid}/`)}`,
    { headers: ADMIN_HEADERS },
  )
  await expectOk(response, 'Storage list')

  const body = (await response.json()) as { items?: { name: string }[] }
  return (body.items ?? []).map((item) => item.name).sort()
}

async function deleteDocument(path: string): Promise<void> {
  const response = await fetch(`${FIRESTORE}/${path}`, { method: 'DELETE', headers: ADMIN_HEADERS })
  await expectOk(response, `Delete ${path}`, true)
}

async function deleteFile(name: string): Promise<void> {
  const response = await fetch(`${STORAGE}/${encodeURIComponent(name)}`, {
    method: 'DELETE',
    headers: ADMIN_HEADERS,
  })
  await expectOk(response, `Delete file ${name}`, true)
}

async function deleteAccount(uid: string): Promise<void> {
  const response = await fetch(`${AUTH}/accounts:delete`, {
    method: 'POST',
    headers: ADMIN_HEADERS,
    body: JSON.stringify({ localId: uid }),
  })
  await expectOk(response, `Delete account ${uid}`, true)
}

/**
 * Removes everything a test created for its own accounts: their listings,
 * their profile documents, their files and the accounts themselves.
 */
export async function deleteTestUsersData(uids: readonly string[]): Promise<void> {
  for (const uid of uids) {
    requireSafeId(uid)

    for (const listingId of await listingIdsOf(uid)) {
      await deleteDocument(`listings/${listingId}`)
    }
    await deleteDocument(`users/${uid}`)

    for (const name of await filesOf(uid)) {
      await deleteFile(name)
    }

    await deleteAccount(uid)
  }
}
