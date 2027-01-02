import { storedPicturePath } from '../utils/storedPicture'
import { loadFirestore } from './firestoreLoader'

/**
 * Pictures from Firestore as `blob:` addresses for `<img>` (Issue #84). Each costs a read, so it
 * is read once per page load and shared by everyone who shows it. A `blob:` address keeps the
 * file in memory until it is revoked: shown pictures are kept, of the others only the last few.
 */
interface Picture {
  url: Promise<string | null>
  holders: number
}

/** At most 60 kB each. */
export const MAX_UNUSED_PICTURES = 20

/** The least recently used first. */
const pictures = new Map<string, Picture>()

async function download(src: string): Promise<string | null> {
  const path = storedPicturePath(src)
  if (!path) return null
  const blob = await (await loadFirestore()).pictures.readPicture(path)
  return blob && URL.createObjectURL(blob)
}

function add(src: string, url: Promise<string | null>): Picture {
  const picture: Picture = { url, holders: 0 }
  pictures.set(src, picture)
  // A failed read is tried again by the next one who asks; "no picture" is an answer.
  url.catch(() => {
    if (pictures.get(src) === picture) pictures.delete(src)
  })
  return picture
}

function dropOldUnused(): void {
  const unused = [...pictures].filter(([, { holders }]) => holders === 0)
  for (const [src, { url }] of unused.slice(0, Math.max(0, unused.length - MAX_UNUSED_PICTURES))) {
    pictures.delete(src)
    // Also when the picture arrives only later.
    url.then(
      (address) => {
        if (address) URL.revokeObjectURL(address)
      },
      () => {},
    )
  }
}

/** `url` is `null` when the picture does not exist. It is valid until `release`. */
export function holdPicture(src: string): { url: Promise<string | null>; release: () => void } {
  const picture = pictures.get(src) ?? add(src, download(src))
  picture.holders++
  let isHeld = true

  return {
    url: picture.url,
    release() {
      if (!isHeld) return
      isHeld = false
      picture.holders--
      if (pictures.get(src) !== picture) return
      pictures.delete(src)
      pictures.set(src, picture)
      dropOldUnused()
    },
  }
}

/** Keeps a picture the user has just saved, so showing it needs no read. */
export function rememberPicture(src: string, blob: Blob): void {
  if (pictures.has(src)) return
  add(src, Promise.resolve(URL.createObjectURL(blob)))
  dropOldUnused()
}
