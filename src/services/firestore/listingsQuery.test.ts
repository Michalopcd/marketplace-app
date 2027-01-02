import { describe, expect, it } from 'vitest'
import indexesFile from '../../../firestore.indexes.json'
import type { ListingFilters } from '../../types/listing'
import { CATEGORIES, CONDITIONS, FASHION_SUBCATEGORIES, SORT_OPTIONS } from '../../utils/constants'
import { DEFAULT_LISTING_FILTERS } from '../../utils/listingFilters'
import { listingsQuerySpec, USER_LISTINGS_ORDER, type ListingsQuerySpec } from './listingsQuery'

const spec = (patch: Partial<ListingFilters> = {}) => listingsQuerySpec({ ...DEFAULT_LISTING_FILTERS, ...patch })

describe('listingsQuerySpec', () => {
  it('by default: available listings, newest first', () => {
    expect(spec()).toEqual({ where: [['isSold', '==', false]], orderBy: [['createdAt', 'desc']] })
  })

  it('sends every filter to Firestore', () => {
    expect(
      spec({ category: 'fashion', subcategory: 'men', condition: 'good', minPrice: 0, maxPrice: 50, query: 'Kurtki', sortBy: 'price-asc' }),
    ).toEqual({
      where: [
        ['isSold', '==', false],
        ['category', '==', 'fashion'],
        ['subcategory', '==', 'men'],
        ['condition', '==', 'good'],
        ['searchTokens', 'array-contains-any', ['kurtk', '=kurtk']],
        ['price', '>=', 0],
        ['price', '<=', 50],
      ],
      orderBy: [['price', 'asc'], ['createdAt', 'desc']],
    })
  })

  it('a subcategory counts only in fashion', () => {
    expect(spec({ category: 'home', subcategory: 'men' }).where).toEqual([['isSold', '==', false], ['category', '==', 'home']])
  })

  it('newest first within a price range keeps the date as the first order', () => {
    expect(spec({ maxPrice: 50 }).orderBy).toEqual([['createdAt', 'desc'], ['price', 'desc']])
  })
})

interface IndexField { fieldPath: string; order?: 'ASCENDING' | 'DESCENDING'; arrayConfig?: 'CONTAINS' }
interface Indexes {
  indexes: { collectionGroup: string; queryScope: string; fields: IndexField[] }[]
  fieldOverrides: { collectionGroup: string; fieldPath: string; indexes: unknown[] }[]
}

/**
 * The emulator never reports a missing index, so this checks what the cloud needs: for every
 * equality field of a query an index with that field, no other equality fields than the query's
 * and exactly the query's order. Firestore merges such indexes.
 */
describe('firestore.indexes.json', () => {
  const file = indexesFile as Indexes
  const isOrder = ({ fieldPath }: IndexField) => fieldPath === 'createdAt' || fieldPath === 'price'
  const indexes = file.indexes.map(({ fields }) => ({
    equal: fields.filter((field) => !isOrder(field)).map(({ fieldPath }) => fieldPath),
    order: JSON.stringify(fields.filter(isOrder).map(({ fieldPath, order }) => [fieldPath, order])),
  }))
  const usable = ({ where, orderBy }: ListingsQuerySpec) => {
    const equal = [...new Set(where.filter(([, op]) => op !== '>=' && op !== '<=').map(([field]) => field as string))]
    const order = JSON.stringify(orderBy.map(([field, dir]) => [field, dir === 'asc' ? 'ASCENDING' : 'DESCENDING']))
    return { equal, matching: indexes.filter((index) => index.order === order && index.equal.every((field) => equal.includes(field))) }
  }
  const userListings: ListingsQuerySpec = { where: [['userId', '==', 'anna']], orderBy: [USER_LISTINGS_ORDER] }
  const all: ListingFilters[] = [null, ...CATEGORIES].flatMap((category) =>
    (category === 'fashion' ? [null, ...FASHION_SUBCATEGORIES] : [null]).flatMap((subcategory) =>
      [null, ...CONDITIONS].flatMap((condition) =>
        ['', 'kurtka'].flatMap((query) =>
          [[null, null], [10, null], [null, 50], [10, 50]].flatMap(([minPrice, maxPrice]) =>
            SORT_OPTIONS.map((sortBy) => ({ category, subcategory, condition, query, minPrice, maxPrice, sortBy })),
          ),
        ),
      ),
    ),
  )

  it('covers every combination of filters and sorting', () => {
    for (const filters of all) {
      const { equal, matching } = usable(listingsQuerySpec(filters))
      expect(equal.filter((field) => !matching.some((index) => index.equal.includes(field))), JSON.stringify(filters)).toEqual([])
    }
  })

  it('covers "Moje ogłoszenia"', () => {
    expect(usable(userListings).matching.map(({ equal }) => equal)).toContainEqual(['userId'])
  })

  it('has no unused index and stays within the free limit of 200', () => {
    const used = new Set([userListings, ...all.map(listingsQuerySpec)].flatMap((query) => usable(query).matching))
    expect(used.size).toBe(indexes.length)
    expect(indexes.length).toBeLessThanOrEqual(200)
    expect(file.indexes.every(({ collectionGroup, queryScope }) => collectionGroup === 'listings' && queryScope === 'COLLECTION')).toBe(true)
  })

  it('has no automatic indexes for the long texts and the profile photo', () => {
    expect(file.fieldOverrides.map(({ collectionGroup, fieldPath, indexes: own }) => [collectionGroup, fieldPath, own])).toEqual([
      ['listings', 'description', []],
      ['listings', 'searchTokens', []],
      ['avatar', 'data', []],
    ])
  })
})
