/**
 * Address of a picture kept as a Firestore document (Issue #84), saved where a URL was:
 * `firestore:{document path}?v={version}`. Every save has a new version, so a changed
 * picture is never shown from memory as the old one. The same pattern is in `firestore.rules`.
 */
const AVATAR_ADDRESS = /^firestore:(users\/[A-Za-z0-9_-]+\/avatar\/photo)\?v=[A-Za-z0-9-]+$/

export function avatarPath(uid: string): string {
  return `users/${uid}/avatar/photo`
}

export function newAvatarAddress(uid: string): string {
  return `firestore:${avatarPath(uid)}?v=${crypto.randomUUID()}`
}

/** Document path of a picture in Firestore; `null` for an ordinary address (`https:`, `blob:`). */
export function storedPicturePath(src: string): string | null {
  return AVATAR_ADDRESS.exec(src)?.[1] ?? null
}
