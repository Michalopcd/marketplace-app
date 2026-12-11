import { describe, expect, it } from 'vitest'
import { mockListings } from '../data/mockListings'
import { getListings } from './listingsService'

describe('getListings', () => {
  it('resolves with all mock listings', async () => {
    const listings = await getListings(0)
    expect(listings).toEqual(mockListings)
  })

  it('returns a copy so callers cannot mutate the mock source', async () => {
    const listings = await getListings(0)
    listings[0].title = 'Changed'
    listings.pop()

    expect(mockListings[0].title).not.toBe('Changed')
    expect(await getListings(0)).toHaveLength(mockListings.length)
  })

  it('returns a deep copy of mock listings', async () => {
    const listings = await getListings(0)

    const originalUrl = mockListings[0].images[0]?.url
    listings[0].images[0] = { id: 'x', path: 'x', thumbPath: 'x', url: 'changed.jpg', thumbUrl: 'changed.jpg', width: 1, height: 1 }

    expect(mockListings[0].images[0]?.url).toBe(originalUrl)
  })
})