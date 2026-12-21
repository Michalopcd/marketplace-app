// `npm run seed:local`: adds the sample listings to the running dev:local emulators.
// Run it on purpose, never automatically. It only adds documents that are missing:
// nothing is overwritten or deleted, and a second run changes nothing.
import { readFileSync } from 'node:fs'
import {
  LOCAL_TARGET,
  assertLocalTarget,
  firestoreFields,
  listingFields,
  seedListings,
  seedSellers,
} from './seedLocal.mjs'

const target = LOCAL_TARGET
// The emulators accept "owner" as an admin token; the real Firebase never does.
const ADMIN = { Authorization: 'Bearer owner' }
const documents = `${target.firestoreUrl}/v1/projects/${target.projectId}/databases/(default)/documents`
const log = (message) => console.log(`[seed:local] ${message}`)

async function ensureDevLocalRunning() {
  let running = []
  try {
    const response = await fetch(`${target.hubUrl}/emulators`)
    if (response.ok) running = Object.entries(await response.json())
  } catch {
    // Not running: reported below.
  }
  const port = (name) => running.find(([key]) => key === name)?.[1]?.port
  if (port('firestore') !== 8081 || port('storage') !== 9198) {
    throw new Error('Emulatory dev:local nie działają. Uruchom najpierw `npm run dev:local` w osobnym terminalu.')
  }
}

async function exists(path) {
  const response = await fetch(`${documents}/${path}`, { headers: ADMIN })
  if (response.status === 404) return false
  if (response.ok) return true
  throw new Error(`Odczyt ${path} nie powiódł się (HTTP ${response.status}).`)
}

/** Creates the document only if it is missing (precondition), so nothing is ever overwritten. */
async function createIfMissing(path, fields) {
  const response = await fetch(`${documents}/${path}?currentDocument.exists=false`, {
    method: 'PATCH',
    headers: { ...ADMIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  })
  if (response.ok) return true
  const body = await response.text()
  if (response.status === 409 || body.includes('FAILED_PRECONDITION') || body.includes('ALREADY_EXISTS')) return false
  throw new Error(`Zapis ${path} nie powiódł się (HTTP ${response.status}).`)
}

async function upload(path, bytes) {
  const url = `${target.storageUrl}/v0/b/${target.bucket}/o?uploadType=media&name=${encodeURIComponent(path)}`
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...ADMIN, 'Content-Type': 'image/webp' },
    body: bytes,
  })
  if (!response.ok) throw new Error(`Wysłanie zdjęcia ${path} nie powiodło się (HTTP ${response.status}).`)
  const { downloadTokens } = await response.json()
  const token = String(downloadTokens ?? '').split(',')[0]
  return `${target.storageUrl}/v0/b/${target.bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`
}

async function main() {
  assertLocalTarget(target)
  await ensureDevLocalRunning()

  let sellersAdded = 0
  for (const seller of seedSellers()) {
    if (await createIfMissing(`users/${seller.id}`, firestoreFields(seller.fields))) sellersAdded += 1
  }

  let added = 0
  let skipped = 0
  for (const listing of seedListings()) {
    if (await exists(`listings/${listing.id}`)) {
      skipped += 1
      continue
    }
    const uploaded = []
    for (const photo of listing.photos) {
      const bytes = readFileSync(photo.file)
      uploaded.push({
        ...photo,
        url: await upload(photo.path, bytes),
        thumbUrl: await upload(photo.thumbPath, bytes),
      })
    }
    if (await createIfMissing(`listings/${listing.id}`, listingFields(listing, uploaded))) added += 1
    else skipped += 1
  }

  log(`Ogłoszenia: dodano ${added}, pominięto ${skipped} (już były). Profile sprzedających: dodano ${sellersAdded}.`)
  log('Dane zapiszą się w .emulator-data/ przy zatrzymaniu dev:local (Ctrl+C).')
}

main().catch((error) => {
  console.error(`[seed:local] ${error.message}`)
  process.exitCode = 1
})
