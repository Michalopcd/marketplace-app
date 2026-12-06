import type { Page } from '@playwright/test'

/**
 * Shared locator factories for E2E tests (Issue #15).
 *
 * Every locator is role-based with an accessible name, mirroring the selectors
 * used in the Vitest + RTL unit tests. No `data-testid` attributes needed.
 */
export const loc = {
  // ── Marketplace ──────────────────────────────────────────────────────
  searchBox: (page: Page) =>
    page.getByRole('searchbox', { name: 'Szukaj produktów' }),

  sortSelect: (page: Page) =>
    page.getByRole('combobox', { name: 'Sortuj' }),

  filtersSidebar: (page: Page) =>
    page.getByRole('complementary', { name: 'Filtry' }),

  /** Mobile trigger button – text includes badge count, e.g. "Filtry, 1 aktywny". */
  filtersButton: (page: Page) =>
    page.getByRole('button', { name: /^Filtry/ }),

  filtersDialog: (page: Page) =>
    page.getByRole('dialog', { name: 'Filtry' }),

  showResults: (page: Page) =>
    page.getByRole('button', { name: /^Pokaż/ }),

  loadMore: (page: Page) =>
    page.getByRole('button', { name: 'Załaduj więcej' }),

  resultsRegion: (page: Page) =>
    page.getByRole('region', { name: 'Lista produktów' }),

  productCards: (page: Page) =>
    page.getByRole('article'),

  // ── Product Details ──────────────────────────────────────────────────
  gallery: (page: Page) =>
    page.getByRole('region', { name: 'Galeria zdjęć' }),

  nextPhoto: (page: Page) =>
    page.getByRole('button', { name: 'Następne zdjęcie' }),

  prevPhoto: (page: Page) =>
    page.getByRole('button', { name: 'Poprzednie zdjęcie' }),

  buyNow: (page: Page) =>
    page.getByRole('button', { name: 'Kup teraz' }),

  contactSeller: (page: Page) =>
    page.getByRole('button', { name: 'Napisz do sprzedającego' }),

  addFavorite: (page: Page) =>
    page.getByRole('button', { name: 'Dodaj do ulubionych' }),

  removeFavorite: (page: Page) =>
    page.getByRole('button', { name: 'Usuń z ulubionych' }),

  backToResults: (page: Page) =>
    page.getByRole('link', { name: 'Wróć do wyników' }),

  notFoundHeading: (page: Page) =>
    page.getByRole('heading', { name: 'Nie znaleziono ogłoszenia', level: 1 }),

  marketplaceLink: (page: Page) =>
    page.getByRole('link', { name: 'Przejdź do Marketplace' }),
} as const
