import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, setupFirestoreEnv, type RulesTestEnvironment } from './helpers'

/**
 * Issue #84 – nobody can download a whole collection, also with a modified client or the REST
 * API: a list needs a limit, and the limit cannot be avoided. Single documents stay readable.
 * Own emulator project, see firestore.test.ts.
 */
const PROJECT_ID = `demo-rules-lists-${crypto.randomUUID().slice(0, 6)}`
const REST = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`
const ALICE = 'alice'
/** As in src/utils/constants.ts; the integration tests run the app's own queries against the rules. */
const MAX_LIST_READS = 60
const MAX_FAVORITES = 101

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await setupFirestoreEnv(PROJECT_ID)
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    for (const id of ['l1', 'l2', 'l3']) {
      await db.doc(`listings/${id}`).set({ userId: ALICE, isSold: false, createdAt: new Date(), price: 1 })
      await db.doc(`users/${ALICE}/favorites/${id}`).set({ createdAt: new Date() })
    }
  })
})
afterAll(async () => {
  await env?.clearFirestore()
  await env?.cleanup()
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()
const guest = () => env.unauthenticatedContext().firestore()
const visitors = Object.entries({ owner: () => as(ALICE), 'another user': () => as('bob'), guest })

/** A REST request of a guest: the rules apply as in the app. */
async function rest(path: string, body?: object) {
  const response = await fetch(`${REST}${path}`, body && { method: 'POST', body: JSON.stringify(body) })
  return { status: response.status, text: await response.text() }
}
const runQuery = (query: object) =>
  rest(':runQuery', { structuredQuery: { from: [{ collectionId: 'listings' }], ...query } })

describe('/listings lists', () => {
  it.each(visitors)('%s reads one listing and a limited list', async (_, db) => {
    await assertSucceeds(db().doc('listings/l1').get())
    await assertSucceeds(db().doc('listings/missing').get())
    await assertSucceeds(db().collection('listings').limit(MAX_LIST_READS).get())
  })

  it.each(visitors)('%s cannot list without a limit or above it', async (_, db) => {
    const listings = db().collection('listings')
    await assertFails(listings.get())
    await assertFails(listings.where('isSold', '==', false).orderBy('createdAt', 'desc').get())
    await assertFails(listings.where('userId', '==', ALICE).get())
    await assertFails(listings.limit(MAX_LIST_READS + 1).get())
    await assertFails(listings.orderBy('createdAt').limitToLast(MAX_LIST_READS + 1).get())
  })

  it('a live listener needs the limit too', async () => {
    const listen = (query: ReturnType<ReturnType<typeof guest>['collection']>) =>
      new Promise((resolve, reject) => {
        const stop = query.onSnapshot((snapshot) => { stop(); resolve(snapshot) }, reject)
      })
    await assertSucceeds(listen(guest().collection('listings').limit(2) as never))
    await assertFails(listen(guest().collection('listings')))
  })

  it('a query across collections is refused, also with a limit', async () => {
    await assertFails(guest().collectionGroup('listings').limit(1).get())
    await assertFails(as(ALICE).collectionGroup('favorites').limit(1).get())
  })

  it('REST: a limited query works, one without a limit or above it does not', async () => {
    expect((await runQuery({ limit: 2 })).status).toBe(200)
    expect((await runQuery({})).status).toBe(403)
    expect((await runQuery({ limit: MAX_LIST_READS + 1 })).status).toBe(403)
  })

  it('REST: an offset, whose skipped documents cost reads too, is refused', async () => {
    expect((await runQuery({ limit: 1, offset: 2 })).status).toBe(403)
  })

  it('REST: the collection cannot be downloaded in big pages', async () => {
    // Without `pageSize` the server cuts the list into small pages itself.
    expect((await rest(`/listings?pageSize=${MAX_LIST_READS}`)).status).toBe(200)
    expect((await rest(`/listings?pageSize=${MAX_LIST_READS + 1}`)).status).toBe(403)
  })

  it('REST: counting the whole collection is refused', async () => {
    const count = (query: object) =>
      rest(':runAggregationQuery', {
        structuredAggregationQuery: {
          structuredQuery: { from: [{ collectionId: 'listings' }], ...query },
          aggregations: [{ alias: 'n', count: {} }],
        },
      })
    expect((await count({})).status).toBe(403)
  })
})

describe('/users/{uid}/favorites lists', () => {
  const favorites = (db: ReturnType<typeof as>) => db.collection(`users/${ALICE}/favorites`)

  it('the owner reads one favorite and a limited list', async () => {
    await assertSucceeds(favorites(as(ALICE)).doc('l1').get())
    await assertSucceeds(favorites(as(ALICE)).orderBy('createdAt', 'desc').limit(MAX_FAVORITES).get())
  })

  it('the owner pages through older favorites and asks about chosen listings', async () => {
    const own = favorites(as(ALICE))
    await assertSucceeds(own.orderBy('createdAt', 'desc').startAfter(new Date()).limit(21).get())
    await assertSucceeds(own.where('__name__', 'in', ['l1', 'l2']).limit(2).get())
    await assertFails(own.where('__name__', 'in', ['l1', 'l2']).get())
  })

  it('the owner cannot list without a limit or above it', async () => {
    await assertFails(favorites(as(ALICE)).get())
    await assertFails(favorites(as(ALICE)).limit(MAX_FAVORITES + 1).get())
  })

  it.each([['another user', () => as('bob')], ['guest', guest]] as const)('%s reads nothing, also with a limit', async (_, db) => {
    await assertFails(favorites(db()).doc('l1').get())
    await assertFails(favorites(db()).limit(1).get())
  })
})
