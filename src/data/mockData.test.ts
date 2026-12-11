import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  CONDITIONS,
  FASHION_SUBCATEGORIES,
} from '../utils/constants'
import { isShippedImage } from '../test/publicImages'
import { listingImagePath, mockListings } from './mockListings'
import { mockUsers } from './mockUsers'

const isIsoDate = (value: string) =>
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value

describe('mockUsers', () => {
  it('contains 5 users with unique ids and emails', () => {
    expect(mockUsers).toHaveLength(5)
    expect(new Set(mockUsers.map((user) => user.id)).size).toBe(5)
    expect(new Set(mockUsers.map((user) => user.email)).size).toBe(5)
  })

  it('has valid ISO creation dates', () => {
    for (const user of mockUsers) {
      expect(isIsoDate(user.createdAt)).toBe(true)
    }
  })
})

describe('mockListings', () => {
  const userIds = new Set(mockUsers.map((user) => user.id))

  it('contains at least 20 listings with unique ids', () => {
    expect(mockListings.length).toBeGreaterThanOrEqual(20)
    expect(new Set(mockListings.map((listing) => listing.id)).size).toBe(
      mockListings.length,
    )
  })

  it('references existing sellers only', () => {
    for (const listing of mockListings) {
      expect(userIds.has(listing.userId)).toBe(true)
    }
  })

  it('uses only known categories and conditions', () => {
    for (const listing of mockListings) {
      expect(CATEGORIES).toContain(listing.category)
      expect(CONDITIONS).toContain(listing.condition)
    }
  })

  it('covers every category', () => {
    const used = new Set(mockListings.map((listing) => listing.category))
    expect([...used].sort()).toEqual([...CATEGORIES].sort())
  })

  it('has positive prices, non-empty titles and at least one image', () => {
    for (const listing of mockListings) {
      expect(listing.price).toBeGreaterThan(0)
      expect(listing.title.trim()).not.toBe('')
      expect(listing.images.length).toBeGreaterThan(0)
    }
  })

  it('assigns a subcategory to every fashion listing and to no other category', () => {
    for (const listing of mockListings) {
      if (listing.category === 'fashion') {
        expect(FASHION_SUBCATEGORIES).toContain(listing.subcategory)
      } else {
        expect(listing.subcategory).toBeUndefined()
      }
    }
  })

  it('covers every fashion subcategory (women, men, kids)', () => {
    const used = new Set(
      mockListings
        .filter((listing) => listing.category === 'fashion')
        .map((listing) => listing.subcategory),
    )
    expect([...used].sort()).toEqual([...FASHION_SUBCATEGORIES].sort())
  })

  it('uses unique local photos named after the listing, main photo first', () => {
    const allUrls = mockListings.flatMap((listing) => listing.images.map((img) => img.url))
    expect(new Set(allUrls).size).toBe(allUrls.length)

    for (const listing of mockListings) {
      expect(listing.images[0]?.url).toBe(listingImagePath(listing.id))
      expect(listing.images[0]?.url).toBe(`/images/listings/${listing.id}.webp`)
      listing.images.slice(1).forEach((img, index) => {
        expect(img.url).toBe(listingImagePath(listing.id, index + 2))
        expect(img.url).toBe(`/images/listings/${listing.id}-${index + 2}.webp`)
      })
    }
  })

  it('uses thumbUrl equal to url for mock data (P3)', () => {
    for (const listing of mockListings) {
      for (const img of listing.images) {
        expect(img.thumbUrl).toBe(img.url)
      }
    }
  })

  it('has a few listings with a multi-photo gallery (Issue #14)', () => {
    const withGallery = mockListings.filter((listing) => listing.images.length >= 3)
    expect(withGallery.map((listing) => listing.id)).toEqual([
      'listing-1',
      'listing-5',
      'listing-11',
      'listing-13',
    ])
  })

  it('ships every listing photo in public/ (no broken images)', () => {
    for (const listing of mockListings) {
      for (const img of listing.images) {
        expect(isShippedImage(img.url), `${listing.id}: ${img.url}`).toBe(true)
      }
    }
  })

  it('has valid ISO dates with updatedAt not before createdAt', () => {
    for (const listing of mockListings) {
      expect(isIsoDate(listing.createdAt)).toBe(true)
      expect(isIsoDate(listing.updatedAt)).toBe(true)
      expect(Date.parse(listing.updatedAt)).toBeGreaterThanOrEqual(
        Date.parse(listing.createdAt),
      )
    }
  })

  it('includes both available and sold listings', () => {
    expect(mockListings.some((listing) => listing.isSold)).toBe(true)
    expect(mockListings.some((listing) => !listing.isSold)).toBe(true)
  })
})
