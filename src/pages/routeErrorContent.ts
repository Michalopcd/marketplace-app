/** Texts of the route error view (RouteError, Issue #76). */
export const ROUTE_ERROR_CONTENT = {
  title: 'Coś poszło nie tak',
  message: 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie lub wróć na stronę główną.',
  status: (status: number) => `Błąd ${status}`,
  retry: 'Spróbuj ponownie',
  home: 'Wróć na stronę główną',
} as const
