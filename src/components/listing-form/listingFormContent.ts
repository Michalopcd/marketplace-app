export const LISTING_FORM_CONTENT = {
  heading: 'Dodaj ogłoszenie',
  headingEdit: 'Edytuj ogłoszenie',
  lead: 'Wypełnij formularz, aby wystawić przedmiot na sprzedaż.',
  leadEdit: 'Zaktualizuj dane swojego ogłoszenia.',

  labels: {
    title: 'Tytuł',
    description: 'Opis',
    price: 'Cena (PLN)',
    category: 'Kategoria',
    condition: 'Stan',
    subcategory: 'Podkategoria',
    size: 'Rozmiar',
    images: 'Zdjęcia',
  },

  placeholders: {
    title: 'np. Kurtka zimowa damska',
    description: 'Opisz przedmiot — stan, rozmiar, materiał, wady…',
    price: '0,00',
    category: 'Wybierz kategorię',
    condition: 'Wybierz stan',
    subcategory: 'Wybierz podkategorię',
    size: 'Wybierz rozmiar',
  },

  hints: {
    price: 'Cena w złotych, np. 49,99',
    images: 'Dodaj od 1 do 10 zdjęć. Pierwsze zdjęcie będzie główne.',
  },

  errors: {
    titleRequired: 'Podaj tytuł ogłoszenia.',
    titleMin: 'Tytuł musi mieć co najmniej 3 znaki.',
    titleMax: 'Tytuł może mieć maksymalnie 100 znaków.',
    descriptionRequired: 'Podaj opis ogłoszenia.',
    descriptionMin: 'Opis musi mieć co najmniej 10 znaków.',
    descriptionMax: 'Opis może mieć maksymalnie 5000 znaków.',
    priceRequired: 'Podaj cenę.',
    priceInvalid: 'Podaj poprawną cenę, np. 49,99.',
    priceMin: 'Cena musi wynosić co najmniej 0,01 zł.',
    priceMax: 'Cena nie może przekraczać 999 999,99 zł.',
    priceDecimal: 'Cena może mieć maksymalnie 2 miejsca po przecinku.',
    categoryRequired: 'Wybierz kategorię.',
    conditionRequired: 'Wybierz stan przedmiotu.',
    subcategoryRequired: 'Wybierz podkategorię dla Mody.',
    sizeInvalid: 'Wybrany rozmiar nie pasuje do podkategorii.',
    imagesRequired: 'Dodaj co najmniej 1 zdjęcie.',
    imagesMax: 'Możesz dodać maksymalnie 10 zdjęć.',
  },

  imageUpload: {
    dropzone: 'Przeciągnij zdjęcia tutaj lub kliknij, aby wybrać',
    dropzoneActive: 'Upuść zdjęcia tutaj',
    addMore: 'Dodaj zdjęcia',
    mainBadge: 'Główne',
    remove: 'Usuń',
    moveUp: 'Przesuń w górę',
    moveDown: 'Przesuń w dół',
    counter: (current: number, max: number) => `${current}/${max}`,
    processing: 'Przetwarzanie…',
    fileTooBig: 'Plik jest za duży. Maksymalny rozmiar to 5 MB.',
    unsupportedFormat: 'Ten format nie jest obsługiwany. Użyj JPG, PNG lub WebP.',
    processingError: 'Nie udało się przetworzyć zdjęcia.',
    limitReached: (max: number) => `Osiągnięto limit ${max} zdjęć.`,
  },

  sizeSelect: {
    clothing: 'Odzież',
    shoes: 'Obuwie',
    kidsHeight: 'Wzrost (cm)',
    kidsShoes: 'Obuwie',
  },

  submit: 'Opublikuj ogłoszenie',
  submitEdit: 'Zapisz zmiany',
  submitting: 'Publikowanie…',
  submittingEdit: 'Zapisywanie…',

  errorSummary: 'Formularz zawiera błędy. Popraw zaznaczone pola.',
} as const
