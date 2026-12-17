/** Polish copy of the account page and the account menus (Issue #25, accepted Makiety B). */
export const ACCOUNT_CONTENT = {
  eyebrow: 'Twoje konto',
  title: 'Moje konto',
  lead: 'Dane, którymi logujesz się w NÓW Marketplace.',
  dataTitle: 'Dane konta',
  nameLabel: 'Imię',
  emailLabel: 'E-mail',
  emailNote: 'Widoczny tylko dla Ciebie.',
  noName: 'Nie podano imienia',
  /** Firebase allows accounts without an e-mail (not created by this app). */
  noEmail: 'Brak adresu e-mail',
  menu: {
    /** Read before the visible name, e.g. "Menu konta: Anna". */
    buttonPrefix: 'Menu konta:',
    /** The header photo on phones (Issue #57), e.g. "Mój profil: Anna". */
    photoLinkPrefix: 'Mój profil:',
    /** The same link when the account has no name yet. */
    photoLinkNoName: 'Mój profil',
    profileLink: 'Moje konto',
    logout: 'Wyloguj się',
    loggingOut: 'Wylogowywanie…',
    logoutFailed: 'Nie udało się wylogować.',
  },
  drawerTitle: 'Twoje konto',
  repair: {
    title: 'Profil sprzedającego',
    errorMessage: 'Nie udało się utworzyć profilu sprzedającego. Bez niego nie możesz wystawiać ogłoszeń.',
    missingMessage: 'Twój profil sprzedającego nie został jeszcze utworzony.',
    retryButton: 'Spróbuj ponownie',
    retrying: 'Tworzenie profilu…',
    nameLabel: 'Imię',
    namePlaceholder: 'Podaj swoje imię',
    nameRequired: 'Imię jest wymagane.',
    nameTooShort: 'Imię musi mieć co najmniej 2 znaki.',
    nameTooLong: 'Imię może mieć maksymalnie 50 znaków.',
    success: 'Profil został utworzony.',
  },
} as const
