// Production variant of firestore.rules (Issue #84).
//
// The committed rules accept photo addresses only from the local emulators. For the cloud the
// single line `return '…';` of storageOrigin() is replaced with the address of ONE production
// bucket, so production never accepts an emulator address, nor the emulators a cloud one.
// The bucket comes from .env.production, not from the signed-in user's token: listings and
// profiles are public, and a project id does not have to match the bucket's name.

const ORIGIN_LINE = /(function storageOrigin\(\) \{\r?\n\s*return ')[^'\r\n]*(';)/g

/** Any address or project name; in the code it may appear only inside storageOrigin(). */
const ADDRESS = /:\/\/|127|localhost|firebasestorage|googleapis|demo-/

/** A Cloud Storage bucket name; its characters need no URL encoding and cannot leave the pattern. */
const BUCKET_NAME = /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/

export function assertProductionBucket(bucket) {
  if (!BUCKET_NAME.test(bucket) || bucket.startsWith('demo-')) {
    throw new Error('Odmowa: VITE_FIREBASE_STORAGE_BUCKET musi być samą nazwą produkcyjnego bucketa (bez gs://, nie demo-).')
  }
}

/** The start of every download URL of the bucket, as a pattern for the rules (RE2). */
export function storageOriginPattern(bucket) {
  assertProductionBucket(bucket)
  return `https://firebasestorage[.]googleapis[.]com/v0/b/${bucket.replaceAll('.', '[.]')}/o/`
}

export function toProductionRules(localRules, bucket) {
  const pattern = storageOriginPattern(bucket)
  if ((localRules.match(ORIGIN_LINE) ?? []).length !== 1) {
    throw new Error('Odmowa: firestore.rules musi zawierać dokładnie jedną funkcję storageOrigin() z jednym adresem.')
  }
  const otherCode = localRules.replace(ORIGIN_LINE, '').replace(/^\s*\/\/.*$/gm, '')
  if (ADDRESS.test(otherCode)) {
    throw new Error('Odmowa: firestore.rules zawiera adres Storage poza funkcją storageOrigin(), więc trafiłby na produkcję.')
  }
  return localRules.replace(ORIGIN_LINE, (_, before, after) => before + pattern + after)
}
