/** Texts of the FAVORITES page (Issue #59). */
export const FAVORITES_CONTENT = {
  eyebrow: 'Twoje konto',
  title: 'Ulubione',
  lead: 'Ogłoszenia, które zapisujesz na później. Kliknij serce, aby usunąć je z listy.',
  loading: 'Ładowanie ulubionych…',
  emptyTitle: 'Nie masz jeszcze ulubionych',
  emptyDescription: 'Kliknij serce na karcie ogłoszenia, aby zapisać je tutaj.',
  emptyAction: 'Przeglądaj ogłoszenia',
  removed: (title: string) => `Usunięto z ulubionych: ${title}.`,
} as const
