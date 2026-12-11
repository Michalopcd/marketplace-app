import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  CONDITIONS,
  FASHION_SIZES,
  FASHION_SUBCATEGORIES,
  LISTING_LIMITS,
} from './constants'

describe('LISTING_LIMITS', () => {
  it('has the documented values (D4)', () => {
    expect(LISTING_LIMITS.TITLE_MIN).toBe(3)
    expect(LISTING_LIMITS.TITLE_MAX).toBe(100)
    expect(LISTING_LIMITS.DESCRIPTION_MIN).toBe(10)
    expect(LISTING_LIMITS.DESCRIPTION_MAX).toBe(5000)
    expect(LISTING_LIMITS.PRICE_MIN).toBe(0.01)
    expect(LISTING_LIMITS.PRICE_MAX).toBe(999_999.99)
    expect(LISTING_LIMITS.PRICE_DECIMAL_PLACES).toBe(2)
    expect(LISTING_LIMITS.IMAGES_MIN).toBe(1)
    expect(LISTING_LIMITS.IMAGES_MAX).toBe(10)
    expect(LISTING_LIMITS.LOCATION_MAX).toBe(60)
  })
})

describe('FASHION_SIZES', () => {
  it('has entries for every fashion subcategory', () => {
    for (const sub of FASHION_SUBCATEGORIES) {
      expect(FASHION_SIZES[sub].length).toBeGreaterThan(0)
    }
  })

  it('contains all sizes used in mock data', () => {
    const mockSizes = ['S', 'M', 'L', 'XL', '38', '39', '98', '27']
    const allSizes = new Set(Object.values(FASHION_SIZES).flat())
    for (const s of mockSizes) {
      expect(allSizes.has(s), `Mock size "${s}" missing from FASHION_SIZES`).toBe(true)
    }
  })

  it('has no duplicate values within a single subcategory', () => {
    for (const sub of FASHION_SUBCATEGORIES) {
      const sizes = FASHION_SIZES[sub]
      expect(new Set(sizes).size).toBe(sizes.length)
    }
  })

  it('kids height and shoe ranges do not overlap', () => {
    const kidsSizes = FASHION_SIZES.kids
    const heights = kidsSizes.filter((s) => Number(s) >= 56 && Number(s) <= 164)
    const shoes = kidsSizes.filter((s) => Number(s) >= 19 && Number(s) <= 38)
    const overlap = heights.filter((h) => shoes.includes(h))
    expect(overlap).toEqual([])
  })
})

describe('CATEGORIES', () => {
  it('contains the 5 known categories', () => {
    expect([...CATEGORIES]).toEqual(['fashion', 'electronics', 'home', 'sports', 'other'])
  })
})

describe('CONDITIONS', () => {
  it('contains the 4 known conditions', () => {
    expect([...CONDITIONS]).toEqual(['new', 'like-new', 'good', 'fair'])
  })
})
