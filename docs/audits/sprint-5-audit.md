# Audyt Sprintu 5 – dane Firestore na żywo, wyszukiwanie i filtry

**Issue:** #54 (listenery real-time), #55 (wyszukiwanie i filtry na danych Firestore)
**Środowisko:** wyłącznie lokalne emulatory projektu `demo-now-marketplace`; żadnych operacji na produkcyjnym Firebase.

Dokument jest uzupełniany w kolejnych Issue Sprintu 5. Pełny audyt sprintu powstaje w #60.

## 1. Wyszukiwanie i filtry (#55)

| Kryterium | Jak sprawdzone | Wynik |
|---|---|---|
| Wyszukiwanie w tytule i opisie, bez wielkości liter, polskich znaków i nadmiarowych spacji | `listingFilters.test.ts`, `search-filters.spec.ts`, `search-filters-mobile.spec.ts` | tak |
| Filtry kategorii, podkategorii Mody, stanu i ceny na dokumentach z emulatora | `search-filters*.spec.ts` | tak |
| Sortowanie po cenie i dacie, także dla ogłoszenia w trakcie zapisu (szacowany `createdAt`) | `useMarketplaceListings.test.tsx` | tak |
| Nowe ogłoszenie pasujące do filtrów pojawia się bez odświeżania, niepasujące nie | `useMarketplaceListings.test.tsx`, `search-filters.spec.ts` | tak |
| Liczba widocznych wyników nie „skacze”: aktualizacja listenera nie resetuje `?page=` | `useMarketplaceListings.test.tsx` | tak |
| Zmniejszenie listy na ostatniej stronie pokazuje pozostałe ogłoszenia, nie pustą stronę | `useMarketplaceListings.test.tsx` | tak |
| Dokument spoza modelu danych (nieznana kategoria lub stan, `fashion` bez podkategorii, podkategoria poza Modą) jest pomijany, listener działa dalej; kategorie, stany i podkategorie pochodzą z `src/utils/constants.ts` | `listingsService.test.ts` | tak |
| Pusta baza („Jeszcze nic tu nie ma”) odróżniona od braku wyników („Brak wyników”) | `useMarketplaceListings.test.tsx`, `Marketplace.test.tsx` | tak |

## 2. Dług techniczny

1. **Pobieranie całej kolekcji `listings`.** Listener (`subscribeToListings`) pobiera wszystkie ogłoszenia, a wyszukiwanie, filtry, sortowanie i paginacja działają po stronie klienta. Przy MVP i niewielkiej liczbie ogłoszeń to wystarcza, ale koszt odczytów, transfer i pamięć rosną liniowo z liczbą dokumentów, a każda zmiana dowolnego ogłoszenia wysyła snapshot do każdego otwartego klienta.
   - **Kiedy wrócić:** przy kilku tysiącach ogłoszeń albo gdy pierwszy snapshot zacznie wyraźnie opóźniać stronę.
   - **Kierunek:** zapytania z `where` i `orderBy` po stronie Firestore z indeksami złożonymi oraz paginacja kursorem (`startAfter`, `limit`); wyszukiwanie pełnotekstowe przez zewnętrzną usługę (poza zakresem #55).
2. **Normalizacja tekstu przy każdym filtrowaniu.** `normalizeSearchText` przetwarza tytuł i opis każdego ogłoszenia przy każdej zmianie danych lub kryteriów. Przy obecnej skali to pomijalne; przy dużej liście warto zapamiętywać znormalizowany tekst przy mapowaniu dokumentu.
