import { Bytes, doc, getDoc } from 'firebase/firestore'
import { MAX_PICTURE_SIDE } from '../../utils/imageSize'
import { readPictureHeader } from '../../utils/pictureHeader'
import { getFirebaseDb } from './db'

/**
 * The picture saved in this document, or `null` when there is none or it is not one this app
 * could have saved (a modified client can). Throws when it cannot be read.
 */
export async function readPicture(path: string): Promise<Blob | null> {
  const data: unknown = (await getDoc(doc(getFirebaseDb(), path))).data()?.data
  if (!(data instanceof Bytes)) return null
  const bytes = new Uint8Array(data.toUint8Array())
  const header = readPictureHeader(bytes)
  if (!header || Math.max(header.width, header.height) > MAX_PICTURE_SIDE) return null
  return new Blob([bytes], { type: header.type })
}
