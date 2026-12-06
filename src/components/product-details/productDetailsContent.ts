/** PRODUCT DETAILS copy (Issue #14 mockup). */
export const PRODUCT_DETAILS = {
  backToResults: 'Wróć do wyników',
  back: 'Wróć',
  breadcrumbLabel: 'Ścieżka',
  marketplace: 'Marketplace',
  gallery: 'Galeria zdjęć',
  previousPhoto: 'Poprzednie zdjęcie',
  nextPhoto: 'Następne zdjęcie',
  sold: 'Sprzedane',
  soldNote: 'Ta oferta została już sprzedana.',
  description: 'Opis',
  addFavorite: 'Dodaj do ulubionych',
  removeFavorite: 'Usuń z ulubionych',
  addedFavorite: 'Dodano do ulubionych.',
  removedFavorite: 'Usunięto z ulubionych.',
  buyNow: 'Kup teraz',
  buySoon: 'Zakupy będą dostępne wkrótce.',
  contactSeller: 'Napisz do sprzedającego',
  contactSoon:
    'Wiadomości będą dostępne w kolejnej wersji NÓW. Do tego czasu możesz zapisać ofertę w ulubionych.',
  seller: 'Sprzedający',
  sellerMissing: 'Sprzedający niedostępny.',
  notFoundTitle: 'Nie znaleziono ogłoszenia',
  loadErrorTitle: 'Nie udało się wczytać ogłoszenia',
  notFoundDescription: 'Ta oferta mogła zostać usunięta albo link jest nieprawidłowy.',
  toMarketplace: 'Przejdź do Marketplace',
  loading: 'Ładowanie ogłoszenia…',
} as const

export const photoLabel = (index: number, total: number) => `Zdjęcie ${index + 1} z ${total}`
export const thumbnailLabel = (index: number, total: number) =>
  `Pokaż zdjęcie ${index + 1} z ${total}`
export const sizeLabel = (size: string) => `Rozmiar ${size}`
export const addedOn = (date: string) => `Dodano ${date}`
export const memberSince = (date: string) => `Na NÓW od ${date}`
