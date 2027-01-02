# Audyt Sprintu 5 – profil, ulubione i dane Firestore na żywo

**Issue:** #54 (listenery real-time), #55 (wyszukiwanie i filtry), #56 (model profilu, awatar, reguły Storage), #57 (strona i edycja profilu), #58 (ulubione w Firestore), #59 (interfejs ulubionych), #63 (lokalne środowisko `dev:local`), #67 (wyścig profilu przy rejestracji), audyt: #60
**Środowisko:** wyłącznie lokalne emulatory projektu `demo-now-marketplace` (Auth 9099, Firestore 8080, Storage 9199) i Vite w trybie `e2e` (5174); żadnych operacji na produkcyjnym Firebase.
**Narzędzia:** Vitest + React Testing Library, testy reguł i integracyjne na emulatorach (`npm run test:rules`), Playwright (Chromium), obliczenia kontrastu WCAG 2.2 z tokenów `src/styles/globals.css`.

**Zakres audytu:** sprawdzenia automatyczne opisane poniżej. Nie jest to pełny audyt zgodności z WCAG 2.2 (bez czytnika ekranu i bez ręcznego przeglądu wszystkich kryteriów).

## 1. Pokrycie funkcjonalności Sprintu 5

| Obszar | Testy jednostkowe / komponentów | Reguły i integracja (emulatory) | E2E | Ryzyko / luki |
|---|---|---|---|---|
| Rejestracja, logowanie, wylogowanie | `authSlice`, `useAuthListener` (w tym wyścig #67), `authService`, `Login`, `Register` | – | `auth-flow`, `protected-route`, `auth-a11y` | Test rejestracji sporadycznie pada przez przestoje połączeń (#70). |
| Profil i jego edycja (#56, #57) | `profileSchema`, `usersService`, `avatarService`, `saveProfile`, `useEditProfile`, `Profile`, `EditProfile`, `ProfileCard`, `Avatar` | reguły `users/{uid}` i `users/{uid}/avatar/*`; `profileAvatar.integration` | `profile` (edycja, zdjęcie, walidacja, fokus pod nagłówkiem na telefonie), `sprint-5-flows` | Pusta karta przy statusie `ready` (#71) – zob. sekcja 4.2. |
| Tworzenie, edycja i usuwanie ogłoszeń (Sprint 4) | `listingsService`, formularze, `SoldToggle` | `listingsCrud`, `ownerActions`, `createListingCancel` | `listing-create`, `listing-owner`, `listing-mobile`, `sprint-5-flows` | Bez zmian względem Sprintu 4. |
| Zdjęcia: przesyłanie i wyświetlanie | `imageService`, `storageService` | reguły Storage, `listingsCrud`, `profileAvatar.integration` | `listing-create` (WebP, rozmiary, brak EXIF), `profile` | – |
| HOME i MARKETPLACE na danych Firestore (#54) | `listingsSlice`, `useListingsSubscription`, `Home`, `Marketplace` | `listingsListener.integration` (`subscribeToListings`, `subscribeToUserListings`) | `realtime-listings` (nowe, edycja, sprzedaż, usunięcie, utrata połączenia), `sprint-5-flows` (drugi kontekst przeglądarki) | Listener pobiera całą kolekcję (dług techniczny, sekcja 6). |
| Wyszukiwanie, filtry, sortowanie, paginacja (#55) | `listingFilters`, `normalizeSearchText`, `useMarketplaceListings`, `listingFiltersParams` | – | `search-filters`, `search-filters-mobile`, `deep-link`, `browsing-flow`, `mobile` | – |
| Szczegóły ogłoszenia | `ProductDetails`, `useListing` (cache, usunięte, błąd sieci) | `listingsCrud` (`getListing`) | `deep-link`, `not-found`, `realtime-listings` | – |
| Ulubione: dodawanie i usuwanie (#58, #59) | `favoritesSlice` (wyścigi, rollback, zmiana konta), `favoritesService`, `useFavoritesSync`, `FavoriteButton`, `ProductCard`, `FavoriteProductCard`, `ProductGridFavorites` | reguły `users/{uid}/favorites/*` (tylko właściciel, tylko `createdAt` z czasem serwera); `favorites.integration` (listener, paginacja sprzątania) | `favorites`, `sprint-5-flows`, `sprint-5-a11y` | – |
| Strona `/favorites` | `Favorites` (loading, error, empty, kolejność, usunięte i sprzedane, komunikat dopiero po zapisie, rollback, fokus) | – | `favorites`, `sprint-5-flows` | – |
| Błędy, puste listy, ładowanie | testy stron i `ProductGrid` (stany loading/error/empty/stale) | – | `realtime-listings` (utrata połączenia), `not-found` | Brak E2E dla pustej bazy (wymagałby czyszczenia emulatora – celowo pominięte). |
| Ochrona tras i uprawnienia | `routes.test.tsx`, `ProtectedRoute` | 195 testów reguł Firestore i Storage | `protected-route`, `favorites` (gość, wylogowanie), `listing-owner` (inny użytkownik) | – |
| Sprzątanie danych testów (#41) | – | `emulatorAdmin.ts` (tylko konta testu, paginacja) | `emulator-guards` (odmowa obcego projektu, hosta, portu i niebezpiecznych id) | – |

## 2. Testy dodane w #60

- **`e2e/sprint-5-flows.spec.ts`**
  - edycja profilu → serce na karcie MARKETPLACE → `/favorites` → usunięcie (z kontrolą Firestore i komunikatu);
  - ogłoszenie opublikowane przez formularz w **drugim kontekście przeglądarki** pojawia się na otwartym MARKETPLACE gościa bez odświeżania.
- **`e2e/sprint-5-a11y.spec.ts`** (375, 768 i 1440 px)
  - HOME, szczegóły, `/favorites`, `/profile`, `/profile/edit` i MARKETPLACE bez poziomego przewijania i bez błędów konsoli;
  - serce na karcie osiągnięte klawiszem Tab ma widoczny fokus, przełącza się klawiszami Enter i Spacja, ma `aria-pressed` i nazwę z tytułem ogłoszenia, a zmiana jest ogłaszana w regionie `role="status"`.
- **`src/pages/Profile.test.tsx`**: `it.fails` dla #71 (zob. sekcja 4.2).
- **Poprawka istniejących testów:** `e2e/favorites.spec.ts` otwierał MARKETPLACE z `?q=…`, a aplikacja czyta parametr `?query=…`. Wyszukiwanie było więc ignorowane i test działał tylko dlatego, że karta mieściła się na pierwszej stronie. Teraz używa `?query=`.

## 3. Dostępność i responsywność

| Sprawdzenie | Jak | Wynik |
|---|---|---|
| Brak poziomego przewijania 375 / 768 / 1440 px | `auth-a11y` (logowanie, rejestracja, profil), `sprint-5-a11y` (HOME, szczegóły, MARKETPLACE, `/favorites`, profil, edycja profilu) | tak |
| Klawiatura i widoczny fokus | `auth-a11y` (formularz logowania, menu konta), `listing-owner` („sprzedane” klawiaturą), `sprint-5-a11y` (serce na karcie) | tak |
| Etykiety pól i przycisków | testy komponentów (`getByLabelText`, `getByRole` z nazwą), `sprint-5-a11y` (nazwa serca) | tak |
| Komunikaty `aria-live` | `FavoriteButton`, `ProductGridFavorites`, `Favorites`, `EditProfileForm` (licznik znaków), `sprint-5-a11y` | tak |
| Dialogi i menu | `listing-mobile` (dialog usuwania), `auth-a11y` (menu konta jako disclosure), `mobile` (szuflada filtrów) | tak |
| Konsola bez błędów | fixture `consoleErrors` we wszystkich specach E2E | tak, poza ostrzeżeniami SDK przy przestojach (#70) |

**Kontrast (WCAG 2.2) kolorów używanych w widokach Sprintu 5:**

| Element | Kolory | Kontrast | Wymóg |
|---|---|---|---|
| Serce aktywne | `favorite` `#b3564e` na białym tle przycisku | 4,82 : 1 | 3 : 1 (1.4.11) |
| Serce nieaktywne | `ink` `#18251d` na białym | 15,89 : 1 | 3 : 1 |
| Ramka fokusu | `focus` `#5f8068` na białym / na `cream` | 4,40 : 1 / 4,10 : 1 | 3 : 1 (2.4.11 / 1.4.11) |
| Błąd zapisu na karcie | `danger` `#a44235` na białym | 6,16 : 1 | 4,5 : 1 |
| Tekst pomocniczy | `muted` `#667169` na `cream` | 4,74 : 1 | 4,5 : 1 |

Przycisk serca ma tło `bg-white/90` nad zdjęciem; obliczenia przyjmują białe tło (przy 90 % krycia wartości są praktycznie takie same). Znane z Sprintu 3 ograniczenie – ramka pól formularza 1,38 : 1 (`docs/audits/sprint-3-audit.md`, sekcja 5) – dotyczy też formularza edycji profilu i nadal czeka na decyzję.

## 4. Znane błędy

### 4.1 Przestoje połączeń ok. 10 s w E2E (#70)

- **Objaw:** co pewien czas wszystkie lokalne połączenia przeglądarki stoją ok. 10 s – zarówno do emulatora Firestore (8080), jak i do serwera Vite (5174). Zapis Firestore jest wtedy wysyłany dopiero po przestoju, a asercje z domyślnym limitem 5 s kończą się wcześniej. SDK loguje wtedy `Could not reach Cloud Firestore backend`.
- **Dotyczy m.in.:** `auth-flow` (rejestracja), `favorites`, `sprint-5-flows`, `listing-mobile`; występuje także na `main`.
- **Diagnoza:** przyczyna nie jest ustalona. Wcześniejsze przypisanie problemu emulatorowi zostało w #70 wycofane. Ten sam obraz – lokalne połączenia TCP do `127.0.0.1` zatrzymujące się w taktach ok. 10 s, także do serwera niezwiązanego z aplikacją – opisuje już audyt Sprintu 3 (`docs/audits/sprint-3-audit.md`, sekcja 4), z uwagą o programach filtrujących ruch sieciowy na tym komputerze (Avast, ExpressVPN), których udziału nie zweryfikowano. To najmocniejszy trop do sprawdzenia w #70.
- **Decyzja:** nie zwiększamy limitów czasu i nie oznaczamy tych testów jako przechodzących. Błąd środowiska jest raportowany osobno od błędów aplikacji.

### 4.2 Pusta karta profilu przy statusie `ready` (#71)

- **Odtworzony deterministycznie objaw:** gdy `profileStatus` ma wartość `ready`, a `getPublicUser()` zwraca `null`, `ProfileCard` nie renderuje nic: brak karty, komunikatu i przycisku ponowienia (`if (!profile) return null`). Istniejące testy tego nie wykrywały.
- **Test:** `Profile.test.tsx`, `it.fails('#71: …')`. Przechodzi tylko, dopóki błąd istnieje; po naprawie #71 zacznie padać i trzeba go zmienić na zwykłe `it`.
- **Nieodtworzone:** dlaczego odczyt po rejestracji zwraca `null`, choć dokument jest zapisany. Logiki profilu nie zmieniano w #60 – to zakres #71.

## 5. Wyniki weryfikacji

Przebieg z 21.12.2026 na branchu `feature/issue-60-sprint-5-audit` (lokalnie, Windows):

| Kontrola | Wynik |
|---|---|
| `tsc -b` | bez błędów |
| ESLint | bez błędów |
| Vitest | 1611 zaliczonych, 1 oczekiwany błąd (#71, `it.fails`), 0 niezaliczonych |
| `npm run test:rules` (reguły i integracja) | 195/195 |
| `npm run build` | bez błędów |
| Playwright, `--workers=1 --repeat-each=3` (61 testów × 3 = 183 przebiegi) | **179 zaliczonych, 4 niezaliczone** |

Niezaliczone przebiegi E2E – wszystkie z obrazem przestoju z sekcji 4.1:

| Test | Oczekiwane | Rzeczywiste | Na `main` |
|---|---|---|---|
| `auth-a11y` › 375 px › profil i menu konta (1 z 3) | brak błędów konsoli | ostrzeżenie SDK „Backend didn't respond within 10 seconds” | ten sam test i obraz znany z #67/#70 |
| `auth-a11y` › 768 px › profil i menu konta (1 z 3) | jw. | jw. | jw. |
| `listing-mobile` › tworzenie i usuwanie (1 z 3) | nagłówek „Dodaj ogłoszenie” | strona zostaje na „Sprawdzanie sesji…” | tak: na niezmienionym `main` 3/5 błędów (pomiar z #59) |
| `listing-mobile` › tworzenie i usuwanie (1 z 3) | brak błędów konsoli | ostrzeżenie SDK „Backend didn't respond within 10 seconds” | jw. |

Żaden niezaliczony przebieg nie dotyczy testów dodanych w #60 ani nowych funkcji Sprintu 5. Kryterium „wszystkie E2E zielone przy `--repeat-each=3`” **nie jest spełnione** lokalnie z powodu #70; przebieg w GitHub Actions (#50) nie był w tym Issue uruchamiany (wymaga pusha).

## 6. Dług techniczny

1. **Pobieranie całej kolekcji `listings`.** *Rozwiązane w #84 dla HOME, MARKETPLACE i szczegółów; Ulubione w etapie 3 migracji. Opis poniżej dotyczy stanu ze Sprintu 5.* Listener (`subscribeToListings`) pobiera wszystkie ogłoszenia, a wyszukiwanie, filtry, sortowanie i paginacja działają po stronie klienta. Przy MVP i niewielkiej liczbie ogłoszeń to wystarcza, ale koszt odczytów, transfer i pamięć rosną liniowo z liczbą dokumentów, a każda zmiana dowolnego ogłoszenia wysyła snapshot do każdego otwartego klienta.
   - **Kiedy wrócić:** przy kilku tysiącach ogłoszeń albo gdy pierwszy snapshot zacznie wyraźnie opóźniać stronę.
   - **Kierunek:** zapytania z `where` i `orderBy` po stronie Firestore z indeksami złożonymi oraz paginacja kursorem (`startAfter`, `limit`); wyszukiwanie pełnotekstowe przez zewnętrzną usługę.
2. **Normalizacja tekstu przy każdym filtrowaniu.** `normalizeSearchText` przetwarza tytuł i opis każdego ogłoszenia przy każdej zmianie danych lub kryteriów. Przy obecnej skali to pomijalne; przy dużej liście warto zapamiętywać znormalizowany tekst przy mapowaniu dokumentu.
3. **Sprzątanie osieroconych plików ogłoszeń (`cleanupOrphanedListingFiles`)** – świadomie odłożone z #57.
4. **Stopka pokazuje „Zaloguj się” także zalogowanym użytkownikom** – zauważone przy #59, poza zakresem Sprintu 5.

## 7. Poza zakresem

Safari i Firefox, optymalizacja wydajności (Sprint 6) i produkcyjny Firebase.
