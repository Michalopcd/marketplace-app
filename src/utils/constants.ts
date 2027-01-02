export const APP_NAME = 'NÓW Marketplace'

export const CURRENCY = 'PLN'
export const LOCALE = 'pl-PL'

export const CATEGORIES = [
  'fashion',
  'electronics',
  'home',
  'sports',
  'other',
] as const

export const CATEGORY_LABELS = {
  fashion: 'Moda',
  electronics: 'Elektronika',
  home: 'Dom',
  sports: 'Sport',
  other: 'Inne',
} as const satisfies Record<(typeof CATEGORIES)[number], string>

/** Subcategories apply to the `fashion` category only. */
export const FASHION_SUBCATEGORIES = ['women', 'men', 'kids'] as const

export const FASHION_SUBCATEGORY_LABELS = {
  women: 'Kobiety',
  men: 'Mężczyźni',
  kids: 'Dzieci',
} as const satisfies Record<
  (typeof FASHION_SUBCATEGORIES)[number],
  string
>

export const CONDITIONS = ['new', 'like-new', 'good', 'fair'] as const

export const CONDITION_LABELS = {
  new: 'Nowy',
  'like-new': 'Jak nowy',
  good: 'Dobry',
  fair: 'Zadowalający',
} as const satisfies Record<(typeof CONDITIONS)[number], string>

export const SORT_OPTIONS = ['newest', 'price-asc', 'price-desc'] as const

export const SORT_LABELS = {
  newest: 'Najnowsze',
  'price-asc': 'Cena: od najniższej',
  'price-desc': 'Cena: od najwyższej',
} as const satisfies Record<(typeof SORT_OPTIONS)[number], string>

/** The most documents one page of results may read (the free plan has 50 000 reads a day). */
export const MAX_PAGE_READS = 100

/** Listings per "Załaduj więcej" step (Issue #13). */
export const MARKETPLACE_PAGE_SIZE = 20

/** Search phrases longer than a listing title (max 100 chars) can't match anything. */
export const MAX_SEARCH_QUERY_LENGTH = 100

/** Validation limits shared by Zod schemas (#38) and Firestore Security Rules (#34). */
export const LISTING_LIMITS = {
  TITLE_MIN: 3,
  TITLE_MAX: 100,
  DESCRIPTION_MIN: 10,
  DESCRIPTION_MAX: 5000,
  PRICE_MIN: 0.01,
  PRICE_MAX: 999_999.99,
  PRICE_DECIMAL_PLACES: 2,
  IMAGES_MIN: 1,
  IMAGES_MAX: 10,
  LOCATION_MAX: 60,
} as const

/**
 * Size lists per fashion subcategory (D8, P1). Each subcategory has clothing
 * and shoe sizes in a single flat list; the form groups them with `<optgroup>`.
 * Kids ranges (height 56–164, shoes 19–38) don't overlap, so every value is unambiguous.
 */
export const FASHION_SIZES: Record<(typeof FASHION_SUBCATEGORIES)[number], readonly string[]> = {
  women: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '35', '36', '37', '38', '39', '40', '41', '42'],
  men: ['S', 'M', 'L', 'XL', 'XXL', '3XL', '39', '40', '41', '42', '43', '44', '45', '46', '47'],
  kids: [
    '56', '62', '68', '74', '80', '86', '92', '98', '104', '110',
    '116', '122', '128', '134', '140', '146', '152', '158', '164',
    '19', '20', '21', '22', '23', '24', '25', '26', '27', '28',
    '29', '30', '31', '32', '33', '34', '35', '36', '37', '38',
  ],
} as const

/**
 * The most documents one list query may ask for (Issue #84), also in `firestore.rules`: nobody
 * can download the whole collection.
 */
export const MAX_LIST_READS = 60

/** The newest favorites, kept live for the hearts; older ones are read when needed (Issue #84). */
export const FAVORITES_WINDOW = 100

/**
 * The most favorites one query may ask for, also in `firestore.rules`: the window and one more,
 * which tells that there are older ones.
 */
export const MAX_FAVORITES = FAVORITES_WINDOW + 1
