// Seed data for the dev:local emulators: pure parts only, no emulator or network needed.
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { searchTokens } from '../src/utils/searchText.ts'
import {
  LOCAL_TARGET,
  SEED_COUNT,
  assertLocalTarget,
  firestoreFields,
  listingFields,
  seedListings,
  seedSellers,
} from './seedLocal.mjs'

describe('assertLocalTarget', () => {
  it('accepts the dev:local emulators', () => {
    expect(() => assertLocalTarget(LOCAL_TARGET)).not.toThrow()
  })

  it.each([
    ['a real project', { projectId: 'now-marketplace' }],
    ['the E2E project', { projectId: 'demo-now-marketplace' }],
    ['a remote Firestore host', { firestoreUrl: 'https://firestore.googleapis.com' }],
    ['a remote Storage host', { storageUrl: 'http://10.0.0.5:9198' }],
    ['a remote Auth host', { authUrl: 'http://example.com:9098' }],
    ['the E2E Firestore port', { firestoreUrl: 'http://127.0.0.1:8080' }],
    ['the E2E hub', { hubUrl: 'http://127.0.0.1:4400' }],
    ['a real bucket', { bucket: 'now-marketplace.firebasestorage.app' }],
  ])('refuses %s', (_name, change) => {
    expect(() => assertLocalTarget({ ...LOCAL_TARGET, ...change })).toThrow(/Odmowa/)
  })
})

describe('seed data', () => {
  const listings = seedListings()
  const sellers = seedSellers()

  it('has about 20 listings with stable ids, so a second run finds them', () => {
    expect(listings).toHaveLength(SEED_COUNT)
    expect(SEED_COUNT).toBe(20)
    expect(new Set(listings.map((listing) => listing.id)).size).toBe(SEED_COUNT)
    expect(listings.every((listing) => listing.id.startsWith('seed-'))).toBe(true)
    expect(seedListings().map((listing) => listing.id)).toEqual(listings.map((listing) => listing.id))
  })

  it('covers every category and keeps the fashion rule (subcategory only and always in fashion)', () => {
    expect(new Set(listings.map((listing) => listing.category))).toEqual(
      new Set(['fashion', 'electronics', 'home', 'sports', 'other']),
    )
    for (const listing of listings) {
      expect('subcategory' in listing).toBe(listing.category === 'fashion')
    }
  })

  it('has available and sold listings, prices and descriptions', () => {
    expect(listings.some((listing) => listing.isSold)).toBe(true)
    expect(listings.some((listing) => !listing.isSold)).toBe(true)
    for (const listing of listings) {
      expect(listing.price).toBeGreaterThan(0)
      expect(listing.description.length).toBeGreaterThan(20)
    }
  })

  it('uses local photo files that exist in public/images/listings', () => {
    for (const listing of listings) {
      expect(listing.photos.length).toBeGreaterThan(0)
      for (const photo of listing.photos) {
        expect(photo.file).toMatch(/public[\\/]images[\\/]listings[\\/]listing-[\d-]+\.webp$/)
        expect(existsSync(photo.file)).toBe(true)
      }
    }
  })

  it('stores photos where the app keeps listing photos', () => {
    const [first] = listings
    expect(first.photos[0].path).toBe(`users/${first.userId}/listings/${first.id}/img1.webp`)
    expect(first.photos[0].thumbPath).toBe(`users/${first.userId}/listings/${first.id}/img1_thumb.webp`)
  })

  it('belongs to seed sellers with public profiles only (no e-mail)', () => {
    const sellerIds = new Set(sellers.map((seller) => seller.id))
    expect(listings.every((listing) => sellerIds.has(listing.userId))).toBe(true)
    for (const seller of sellers) {
      expect(seller.id.startsWith('seed-')).toBe(true)
      expect(Object.keys(seller.fields).sort()).toEqual(['avatarUrl', 'bio', 'createdAt', 'location', 'name', 'updatedAt'])
    }
  })
})

describe('listingFields', () => {
  it('adds the words the listing is found by (Issue #84)', () => {
    const [listing] = seedListings()
    const { searchTokens: saved } = listingFields(listing, [])
    expect(saved.arrayValue.values.map(({ stringValue }) => stringValue)).toEqual(
      searchTokens(listing.title, listing.description),
    )
  })
})

describe('firestoreFields', () => {
  it('encodes values the way the app reads them', () => {
    expect(
      firestoreFields({
        title: 'Lampa',
        price: 89.99,
        whole: 120,
        isSold: false,
        avatarUrl: null,
        createdAt: new Date('2026-11-16T09:20:00.000Z'),
        images: [{ id: 'img1', width: 640 }],
      }),
    ).toEqual({
      title: { stringValue: 'Lampa' },
      price: { doubleValue: 89.99 },
      whole: { integerValue: '120' },
      isSold: { booleanValue: false },
      avatarUrl: { nullValue: null },
      createdAt: { timestampValue: '2026-11-16T09:20:00.000Z' },
      images: {
        arrayValue: {
          values: [{ mapValue: { fields: { id: { stringValue: 'img1' }, width: { integerValue: '640' } } } }],
        },
      },
    })
  })
})
