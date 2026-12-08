/** Polish copy of the LOGIN and REGISTER pages (Issue #24, accepted Makiety A). */
export const AUTH_CONTENT = {
  checking: 'Sprawdzanie sesji…',
  showPassword: 'Pokaż hasło',
  login: {
    title: 'Zaloguj się',
    lead: 'Wróć do swoich ogłoszeń i ulubionych.',
    submit: 'Zaloguj się',
    submitting: 'Logowanie…',
    switchText: 'Nie masz konta?',
    switchLink: 'Załóż konto',
    aside: {
      eyebrow: 'Konto NÓW',
      title: 'Dobre rzeczy czekają na drugie życie.',
      text: 'Zaloguj się, żeby wrócić do swoich ogłoszeń i zapisanych przedmiotów.',
    },
  },
  register: {
    title: 'Załóż konto',
    lead: 'Jedno konto do kupowania i sprzedawania.',
    submit: 'Załóż konto',
    submitting: 'Tworzenie konta…',
    switchText: 'Masz już konto?',
    switchLink: 'Zaloguj się',
    nameHint: 'Widoczne dla innych użytkowników.',
    emailHint: 'Nie pokazujemy go innym.',
    passwordHint: 'Minimum 8 znaków, w tym wielka litera A–Z i znak specjalny.',
    aside: {
      eyebrow: 'Nowe konto',
      title: 'Dołącz do NÓW.',
      points: [
        'Jedno konto do kupowania i sprzedawania',
        'Inni widzą tylko Twoje imię, e-mail pozostaje prywatny',
        'Rejestracja zajmuje mniej niż minutę',
      ],
    },
  },
  fields: {
    name: 'Imię',
    email: 'E-mail',
    password: 'Hasło',
    confirmPassword: 'Powtórz hasło',
  },
} as const
