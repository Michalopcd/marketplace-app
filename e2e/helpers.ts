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

  // ── Auth forms (Issue #26) ───────────────────────────────────────────
  nameInput: (page: Page) =>
    page.getByLabel('Imię', { exact: true }),

  emailInput: (page: Page) =>
    page.getByLabel('E-mail', { exact: true }),

  passwordInput: (page: Page) =>
    page.getByLabel('Hasło', { exact: true }),

  confirmPasswordInput: (page: Page) =>
    page.getByLabel('Powtórz hasło', { exact: true }),

  loginSubmit: (page: Page) =>
    page.getByRole('main').getByRole('button', { name: 'Zaloguj się' }),

  registerSubmit: (page: Page) =>
    page.getByRole('main').getByRole('button', { name: 'Załóż konto' }),

  /** Firebase error above the form. */
  formAlert: (page: Page) =>
    page.getByRole('main').getByRole('alert'),

  // ── Account (Issue #25) ──────────────────────────────────────────────
  /** Header button; its name is "Menu konta: <name or Moje konto>". */
  accountButton: (page: Page) =>
    page.getByRole('banner').getByRole('button', { name: /^Menu konta:/ }),

  accountList: (page: Page) =>
    page.getByRole('banner').getByRole('list', { name: 'Konto' }),

  headerLoginLink: (page: Page) =>
    page.getByRole('banner').getByRole('link', { name: 'Zaloguj się' }),

  logoutButton: (page: Page) =>
    page.getByRole('button', { name: 'Wyloguj się' }),

  profileHeading: (page: Page) =>
    page.getByRole('heading', { name: 'Mój profil', level: 1 }),

  /** The private account data on PROFILE (the e-mail). */
  profileData: (page: Page) =>
    page.getByRole('region', { name: 'Dane konta' }),

  /** The public profile card on PROFILE, named by the user's name (Issue #57). */
  profileCard: (page: Page, name: string) =>
    page.getByRole('main').getByRole('region', { name }),

  /** Below 768 px the header shows only the photo, a link to the profile (Issue #57). */
  profilePhotoLink: (page: Page) =>
    page.getByRole('banner').getByRole('link', { name: /^Mój profil:/ }),

  myListings: (page: Page) =>
    page.getByRole('region', { name: 'Moje ogłoszenia' }),

  homeHeading: (page: Page) =>
    page.getByRole('heading', { name: /Daj rzeczom/, level: 1 }),

  // ── Listing form, owner actions (Issue #41) ──────────────────────────
  titleInput: (page: Page) => page.getByLabel('Tytuł', { exact: true }),
  descriptionInput: (page: Page) => page.getByLabel('Opis', { exact: true }),
  priceInput: (page: Page) => page.getByLabel('Cena (PLN)', { exact: true }),
  categorySelect: (page: Page) => page.getByLabel('Kategoria', { exact: true }),
  conditionSelect: (page: Page) => page.getByLabel('Stan', { exact: true }),
  subcategorySelect: (page: Page) => page.getByLabel('Podkategoria', { exact: true }),
  /** The hidden file input behind the drop zone. */
  photoInput: (page: Page) => page.locator('input[type="file"]'),
  publish: (page: Page) => page.getByRole('button', { name: 'Opublikuj ogłoszenie' }),
  saveChanges: (page: Page) => page.getByRole('button', { name: 'Zapisz zmiany' }),

  ownerCard: (page: Page) => page.getByRole('region', { name: 'To Twoje ogłoszenie' }),
  editLink: (page: Page) => page.getByRole('link', { name: 'Edytuj ogłoszenie' }),
  markSold: (page: Page) => page.getByRole('button', { name: 'Oznacz jako sprzedane' }),
  markAvailable: (page: Page) => page.getByRole('button', { name: 'Przywróć do sprzedaży' }),
  deleteListing: (page: Page) => page.getByRole('button', { name: 'Usuń ogłoszenie' }),
  deleteDialog: (page: Page) => page.getByRole('dialog', { name: 'Usunąć ogłoszenie?' }),
  confirmDelete: (page: Page) => page.getByRole('button', { name: 'Usuń na stałe' }),

  // ── Mobile drawer ────────────────────────────────────────────────────
  openMenu: (page: Page) =>
    page.getByRole('button', { name: 'Otwórz menu' }),

  drawer: (page: Page) =>
    page.getByRole('dialog', { name: 'Menu' }),
} as const
