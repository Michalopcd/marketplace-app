/**
 * Issue #71 (found again in #81) – the profile read right after registration,
 * with the real Firestore SDK, users service and Security Rules on the local test
 * emulators (project demo-now-marketplace). Only `firebase.ts` is replaced.
 *
 * On sign-in the session check reads `/users/{uid}` while the registration creates
 * it. The SDK shares one server listener between reads of the same document, so a
 * read started after the save could still get the check's answer from before it.
 *
 * The order is forced, not timed by luck: the reading app talks to the emulator
 * through a local TCP relay that holds the answers back until the profile is saved.
 */
import { once } from 'node:events'
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  type Auth,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/firebase', () => ({
  isFirestoreAvailable: () => true,
  currentUserId: () => null,
}))
vi.mock('../../src/services/firestore/db', () => ({ getFirebaseDb: vi.fn() }))

import { getFirebaseDb } from '../../src/services/firestore/db'
import { getPublicUser } from '../../src/services/usersService'
import { deleteTestUsersData, PROJECT_ID } from './emulatorAdmin'

const RUN_ID = crypto.randomUUID().slice(0, 8)
const PASSWORD = 'Test123456!'

/** Relays TCP to the Firestore emulator; while held, answers wait and requests still pass. */
class Relay {
  readonly server: Server
  /** The answers held back, as text: document names in them are readable. */
  heldAnswers = ''
  private isHeld = false
  private readonly held: (() => void)[] = []
  private readonly sockets = new Set<Socket>()

  constructor() {
    this.server = createServer((client) => {
      const emulator = connect(8080, '127.0.0.1')
      client.pipe(emulator)
      emulator.on('data', (chunk: Buffer) => {
        if (!this.isHeld) {
          client.write(chunk)
          return
        }
        this.heldAnswers += chunk.toString('latin1')
        this.held.push(() => client.write(chunk))
      })
      for (const socket of [client, emulator]) {
        this.sockets.add(socket)
        socket.on('error', () => {})
        socket.on('close', () => {
          this.sockets.delete(socket)
          client.destroy()
          emulator.destroy()
        })
      }
    })
  }

  async start(): Promise<number> {
    this.server.listen(0, '127.0.0.1')
    await once(this.server, 'listening')
    return (this.server.address() as AddressInfo).port
  }

  hold() {
    this.heldAnswers = ''
    this.isHeld = true
  }

  release() {
    this.isHeld = false
    for (const send of this.held.splice(0)) send()
  }

  stop() {
    for (const socket of this.sockets) socket.destroy()
    this.server.close()
  }
}

interface Client {
  app: FirebaseApp
  auth: Auth
  db: Firestore
}

function createClient(name: string, firestorePort: number): Client {
  const app = initializeApp({ apiKey: 'demo-api-key', projectId: PROJECT_ID }, `${name}-${RUN_ID}`)
  const auth = getAuth(app)
  const db = getFirestore(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', firestorePort)
  return { app, auth, db }
}

const relay = new Relay()
let reader: Client
let writer: Client
let testUids: string[] = []

beforeAll(async () => {
  reader = createClient('stale-read-reader', await relay.start())
  writer = createClient('stale-read-writer', 8080)
  vi.mocked(getFirebaseDb).mockReturnValue(reader.db)
})

beforeEach(() => {
  testUids = []
})

afterEach(async () => {
  relay.release()
  await deleteTestUsersData(testUids)
})

afterAll(async () => {
  await Promise.all([deleteApp(reader.app), deleteApp(writer.app)])
  relay.stop()
})

/** The same account signed in on both clients, with no profile yet. */
async function newAccount(): Promise<string> {
  const email = `stale-${RUN_ID}-${crypto.randomUUID().slice(0, 8)}@test.integration`
  const { user } = await createUserWithEmailAndPassword(reader.auth, email, PASSWORD)
  testUids.push(user.uid)
  await signInWithEmailAndPassword(writer.auth, email, PASSWORD)
  return user.uid
}

describe('profile read right after registration (Issue #71)', () => {
  it('returns the saved profile although an earlier read has not been answered yet', async () => {
    const uid = await newAccount()
    // Opens the reader's connection, so only the answers below are held back.
    await getDoc(doc(reader.db, 'users', `warm-up-${RUN_ID}`))

    relay.hold()
    const sessionCheck = getDoc(doc(reader.db, 'users', uid))
    // The emulator has answered the check: there is no profile yet.
    await vi.waitFor(() => expect(relay.heldAnswers).toContain(`users/${uid}`), { timeout: 5_000 })

    await setDoc(doc(writer.db, 'users', uid), {
      name: 'Anna Testowa',
      avatarUrl: null,
      bio: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    const profile = getPublicUser(uid)
    relay.release()

    expect((await sessionCheck).exists()).toBe(false)
    expect(await profile).toMatchObject({ id: uid, name: 'Anna Testowa' })
  })

  it('still returns null for a user who has no profile', async () => {
    const uid = await newAccount()

    expect(await getPublicUser(uid)).toBeNull()
  })
})
