import type { ListingFilters } from '../../types/listing'
import { serverSearchTokens } from '../../utils/searchText'

type Condition = readonly [field: string, op: '==' | '>=' | '<=' | 'array-contains-any', value: unknown]
type Order = readonly [field: 'createdAt' | 'price', direction: 'asc' | 'desc']

export interface ListingsQuerySpec {
  where: Condition[]
  orderBy: Order[]
}

/** "Moje ogłoszenia", newest first; with `userId` it needs an index as well. */
export const USER_LISTINGS_ORDER: Order = ['createdAt', 'desc']

/**
 * The marketplace filters as a Firestore query of available listings (Issue #84), as plain data.
 * Each kind needs its indexes in `firestore.indexes.json`; the emulator never misses one, so
 * `listingsQuery.test.ts` compares the two.
 */
export function listingsQuerySpec(filters: ListingFilters): ListingsQuerySpec {
  const { category, subcategory, condition, minPrice, maxPrice, sortBy } = filters
  const where: Condition[] = [['isSold', '==', false]]
  if (category !== null) where.push(['category', '==', category])
  if (category === 'fashion' && subcategory !== null) where.push(['subcategory', '==', subcategory])
  if (condition !== null) where.push(['condition', '==', condition])

  const tokens = serverSearchTokens(filters.query)
  if (tokens !== null) where.push(['searchTokens', 'array-contains-any', tokens])

  if (minPrice !== null) where.push(['price', '>=', minPrice])
  if (maxPrice !== null) where.push(['price', '<=', maxPrice])

  if (sortBy === 'price-asc') return { where, orderBy: [['price', 'asc'], ['createdAt', 'desc']] }
  if (sortBy === 'price-desc') return { where, orderBy: [['price', 'desc'], ['createdAt', 'desc']] }
  const hasPriceRange = minPrice !== null || maxPrice !== null
  // Firestore orders by every field with a range; named here so the index is explicit.
  return { where, orderBy: hasPriceRange ? [['createdAt', 'desc'], ['price', 'desc']] : [['createdAt', 'desc']] }
}
