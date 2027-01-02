# Architektura

Jak zbudowana jest aplikacja i jak przepływają w niej dane. Uruchomienie: [SETUP](SETUP.md). Uprawnienia i walidacja: [SECURITY](SECURITY.md).

## Ogólny obraz

Aplikacja jest typu SPA: działa w całości w przeglądarce i łączy się bezpośrednio z Firebase. Nie ma własnego serwera ani Cloud Functions, więc dostęp do danych chronią reguły Firestore i Storage.

```mermaid
flowchart LR
  UI[Strony i komponenty] --> H[Custom hooks]
  H --> R[Redux]
  H --> S[Serwisy]
  R -->|thunki| S
  S --> A[Authentication]
  S --> F[Firestore]
  S --> C[Storage]
```

Obecnie wszystkie trzy usługi działają na lokalnych emulatorach. Kod i konfiguracja obsługują już build produkcyjny. Projekt produkcyjny nie został jeszcze wybrany ani wdrożony. Wdrożenie to przyszły etap ([Issue #84](https://github.com/Michalopcd/marketplace-app/issues/84), [instrukcja](DEPLOYMENT.md)).

## Struktura katalogów

```text
src/
├── main.tsx, App.tsx   start aplikacji, dostawca Redux i router
├── routes.tsx          drzewo tras
├── pages/              strony, po jednej na trasę, oraz widok błędu
├── components/         komponenty pogrupowane według obszaru
│   └── ui/             elementy wspólne: przyciski, komunikaty, toasty
├── hooks/              dane i akcje dla stron i komponentów
├── redux/              store, typowane hooki i slices/
├── services/           jedyne miejsce kontaktu z SDK Firebase
├── utils/              czysta logika: schematy Zod, filtry, błędy, stałe
├── types/              typy domenowe
├── data/               przykładowe dane dla seeda i testów
├── styles/, assets/    style globalne i fonty
└── test/               narzędzia testowe
e2e/                    testy Playwright: na serwerze deweloperskim i na gotowym buildzie
tests/rules/            testy reguł Firestore i Storage
tests/integration/      testy serwisów na emulatorach
scripts/                dev:local, seed:local, build produkcyjny i build dla E2E
public/                 pliki statyczne, w tym zdjęcia
docs/                   dokumentacja i audyty
```

Testy jednostkowe leżą obok testowanego pliku jako `*.test.ts` lub `*.test.tsx`.

## Warstwy

| Warstwa | Odpowiada za | Zasada |
|---|---|---|
| Strony | układ widoku i połączenie hooków z komponentami | bez wywołań Firebase |
| Komponenty | prezentacja i interakcje | teksty zwykle w plikach `*Content.ts` |
| Hooki | subskrypcje, stan operacji, akcje | łączą interfejs z Redux i serwisami |
| Redux | stan wspólny dla wielu stron | tylko dane serializowalne |
| Serwisy | odczyt i zapis w Firebase | tylko tu wolno importować SDK `firebase/*` |
| Utils | walidacja, filtrowanie, formatowanie | bez SDK Firebase |

Wyjątek od podziału: `ImageUpload.tsx` wywołuje bezpośrednio `processImage` z `imageService`. Ta funkcja przetwarza zdjęcie w przeglądarce i nie łączy się z Firebase.

TypeScript działa w trybie `strict`. Główny `tsconfig.json` łączy osobne konfiguracje dla aplikacji, narzędzi i trzech rodzajów testów. React Compiler jest włączony w `vite.config.ts`.

## Stan aplikacji

### Redux

Store (`src/redux/store.ts`) ma trzy slices:

| Slice | Zawartość |
|---|---|
| `auth` | stan sesji (`checking`, `authenticated`, `unauthenticated`), użytkownik, błąd i stan profilu w Firestore |
| `listingResults` | wyniki pobierane stronami (HOME, MARKETPLACE), osobno dla każdego zestawu filtrów, oraz jedna wspólna kopia każdego ogłoszenia widzianego w dowolnym widoku |
| `favorites` | identyfikatory ulubionych, trwające zapisy i stan nasłuchu |

W komponentach używaj typowanych `useAppDispatch` i `useAppSelector` z `src/redux/hooks.ts`.

### Context API

Jedyny własny kontekst to `ToastContext`. `ToastProvider` otacza układ strony, a komponenty wywołują `useToast()`.

### Stan w adresie i stan lokalny

- **Adres URL:** filtry, sortowanie i liczba wczytanych stron na Marketplace oraz liczba stron w Ulubionych. Dzięki temu link i przycisk Wstecz zachowują wynik.
- **Stan lokalny:** formularze oraz dane jednej strony, na przykład własny profil i „Moje ogłoszenia”.

### Najważniejsze hooki

| Obszar | Hooki |
|---|---|
| Sesja | `useAuthListener`, `useAuth`, `useLogout`, `useUserProfile` |
| Odczyt ogłoszeń | `useListingResults`, `useListingsByIds`, `useMarketplaceListings`, `useFeaturedListings`, `useListing`, `useMyListings` |
| Zmiany ogłoszeń | `useCreateListing`, `useUpdateListing`, `useDeleteListing`, `useToggleSold` |
| Filtry i stronicowanie | `useListingFilters`, `usePageParam`, `useLoadMore` |
| Ulubione | `useFavoritesSync`, `useFavoriteToggle`, `useFavoriteListings` |
| Profil | `useOwnProfile`, `useSeller`, `useEditProfile` |
| Formularze | `useLoginForm`, `useRegisterForm`, `useListingForm` |

## Integracja z Firebase

| Serwis | Zadanie |
|---|---|
| `firebaseConfig.ts` | odczyt i sprawdzenie zmiennych środowiskowych |
| `firebase.ts` | jedna instancja aplikacji i Auth |
| `firestoreLoader.ts` | pobiera kod Firestore przy pierwszym użyciu |
| `firestore/` | cały kod korzystający z biblioteki Firestore: instancja bazy, ogłoszenia, profile, ulubione |
| `firebaseStorage.ts` | instancja Storage, osobno od kodu startowego |
| `authService.ts` | rejestracja, logowanie, wylogowanie, nasłuch sesji |
| `usersService.ts` | profile w Firestore |
| `listingsService.ts` | odczyt, nasłuch i zmiany ogłoszeń |
| `favoritesService.ts` | ulubione użytkownika |
| `imageService.ts` | sprawdzanie, zmniejszanie i kompresja zdjęć |
| `storageService.ts` | wysyłanie i usuwanie plików |
| `avatarService.ts` | kompresja i zapis zdjęcia profilowego |
| `pictureService.ts` | zdjęcia z Firestore jako adresy `blob:` dla `<img>` |

- Instancje powstają przy pierwszym użyciu, a nie przy imporcie.
- **Firestore ładuje się po pierwszym renderze.** `usersService`, `listingsService` i `favoritesService` to lekkie funkcje, które pobierają `firestore/` jednym wspólnym importem. Poza `firestoreLoader.ts` nikt nie importuje tego folderu, najwyżej same typy.
  - Funkcje `subscribe*` od razu zwracają funkcję zatrzymującą. Zatrzymanie w trakcie pobierania oznacza, że nasłuch nie powstanie.
  - Zapis jest odrzucany, jeśli w trakcie pobierania zmieniło się konto albo użytkownik się wylogował.
  - Po nieudanym pobraniu „Spróbuj ponownie” odświeża stronę, bo Safari zapamiętuje taki błąd.
  - Pobieranie przerwane przez opuszczenie strony nie jest pokazywane jako błąd.
- `firebaseConfig.ts` wybiera emulatory albo, tylko w buildzie produkcyjnym z `VITE_FIREBASE_TARGET=production`, prawdziwy projekt. W każdym innym przypadku `getFirebaseAuth()`, `getFirebaseDb()` i `getFirebaseStorage()` zgłaszają błąd ([środowiska](SETUP.md#zmienne-środowiskowe)).
- Przykładowi użytkownicy i ogłoszenia z `src/data/` służą tylko testom i `seed:local`; kod aplikacji ich nie importuje.
- Kod Storage jest pobierany dopiero przy zapisie lub usuwaniu zdjęć, a Zod przy stronach z formularzami i zapisie profilu.
- Obiekt `User` z Firebase nie opuszcza serwisów. Reszta aplikacji dostaje własny typ `AuthUser`.

## Model danych

### Firestore

| Ścieżka | Pola |
|---|---|
| `/users/{uid}` | `name`, `avatarUrl`, `bio`, `location?`, `createdAt`, `updatedAt` |
| `/users/{uid}/avatar/photo` | `data`: bajty zdjęcia profilowego (WebP lub JPEG), najwyżej 60 kB |
| `/users/{uid}/favorites/{listingId}` | `createdAt` |
| `/listings/{listingId}` | `userId`, `title`, `description`, `price`, `category`, `subcategory?`, `size?`, `condition`, `images[]`, `isSold`, `createdAt`, `updatedAt` |

Każdy element `images[]` ma pola `id`, `path`, `thumbPath`, `url`, `thumbUrl`, `width` i `height`. Pierwsze zdjęcie jest główne.

- Podkategoria jest wymagana w kategorii `fashion` i niedozwolona w pozostałych. Rozmiar jest opcjonalny i dotyczy tylko Mody.
- E-mail jest w Firebase Authentication, nie w publicznym profilu.
- W aplikacji daty są tekstem ISO 8601; serwisy zamieniają na niego typ `Timestamp`.
- Dokumenty ogłoszeń o nieprawidłowej strukturze są pomijane przy odczycie list.

Pełna lista kategorii, rozmiarów i limitów: [wymagania](requirements.md#43-ogłoszenia). W kodzie: `src/utils/constants.ts`.

### Storage

```text
users/{uid}/listings/{listingId}/{imageId}.webp         zdjęcie, najwyżej 1200×900
users/{uid}/listings/{listingId}/{imageId}_thumb.webp   miniatura, najwyżej 400×300
```

Gdy przeglądarka nie zapisze WebP, pliki mają format JPEG i rozszerzenie `.jpg`. Zdjęcia profilowe są od Issue #84 w Firestore; reguły Storage dla dawnego folderu `avatar` znikną razem z resztą Storage.

## Przepływ danych

### Odczyt ogłoszeń

Żaden widok nie pobiera całej kolekcji (Issue #84), a reguły odrzucają listę bez limitu:

| Widok | Zapytanie | Odczyty |
|---|---|---|
| HOME | 4 najnowsze ogłoszenia, na żywo | 4 |
| MARKETPLACE, pierwsza strona | 20 ogłoszeń na żywo i jedno dodatkowe, które mówi, czy są następne | 21 |
| MARKETPLACE, każda następna strona | jednorazowe pobranie po kursorze | ok. 20 |
| Szczegóły i edycja | jeden dokument po `id`, na żywo | 1 |
| Ulubione, każda strona | 20 ogłoszeń po `id`, na żywo | najwyżej 20 |
| „Moje ogłoszenia” | 60 najnowszych ogłoszeń właściciela, na żywo | tyle, ile ma ogłoszeń, najwyżej 60 |
| Identyfikatory ulubionych | 100 najnowszych po zalogowaniu, na żywo; potrzebne do serc na kartach | tyle, ile ma ulubionych, najwyżej 101 |
| Starsze identyfikatory | po 20, gdy Ulubione ich potrzebują | najwyżej 21 na stronę |
| Serca kart przy ponad 100 ulubionych | jedno zapytanie o ogłoszenia widoczne na stronie | tyle, ile z nich jest ulubionych, co najmniej 1 |
| Zdjęcie profilowe: nagłówek, profil, karta sprzedającego | jeden dokument, tylko gdy profil ma zdjęcie | 1 na osobę i wczytanie strony |

Mniejszy wynik kosztuje tyle odczytów, ile ma ogłoszeń. Zmiana jednego ogłoszenia na widocznej stronie to jeden dodatkowy odczyt. Powrót na HOME lub MARKETPLACE w ciągu 5 minut nie kosztuje nic.

1. `useListingResults` uruchamia nasłuch pierwszej strony i dobiera następne, aż wyników wystarczy na `?page=N` (N × 20).
2. Wyniki trafiają do slice `listingResults` pod kluczem z filtrów i sortowania. Spóźniona odpowiedź dla poprzednich filtrów nie może więc trafić do obecnych wyników. Store pamięta 5 ostatnich zestawów, dlatego Wstecz pokazuje je od razu. Kolejne strony nie są pobierane ponownie.
   Nasłuch pierwszej strony działa jeszcze 5 minut po wyjściu z widoku (`keptListeners.ts`, najwyżej 2 nieużywane). To nie jest pamięć podręczna: wyniki cały czas się aktualizują, a nowe lub edytowane ogłoszenie na liście kosztuje jeden odczyt, sprzedane lub usunięte najwyżej dwa. Oszczędność znika dopiero przy ok. 10–20 zmianach na pierwszej stronie MARKETPLACE w ciągu 5 minut (na HOME przy 2–4). Później powrót czyta pierwszą stronę od nowa (21 odczytów).
3. **Nowe ogłoszenie podczas przeglądania** pojawia się na żywo, a ogłoszenie wypchnięte z pierwszej strony zostaje na liście. Następna strona zaczyna się od kursora, a listę łączy `id`, więc nic się nie powtarza ani nie znika.
4. **Limit 100 odczytów:** gdy wyszukiwanie sprawdzi 100 dokumentów i nie zapełni strony, zatrzymuje się i pokazuje „Szukaj dalej”. „Brak wyników” pojawia się dopiero po sprawdzeniu wszystkiego. Tak samo zatrzymuje się adres z bardzo dużym `?page=`, po 10 pobraniach.
5. **Liczba wyników** jest podawana dopiero, gdy wczytano wszystkie; wcześniej widać neutralny opis, np. „Pokazujemy najnowsze oferty”. HOME nie pokazuje liczby ofert w kategoriach.

**Zapytania stronicowane (etap 1).** `getListingsPage(filters, { pageSize, cursor })` pobiera z Firestore jedną stronę dostępnych ogłoszeń zamiast całej kolekcji:

- `listingsQuery.ts` zamienia filtry na zapytanie. Indeksy są w `firestore.indexes.json` (21, darmowy limit to 200). Emulator nie zgłasza braku indeksu, dlatego `listingsQuery.test.ts` porównuje indeksy ze wszystkimi kombinacjami filtrów i sortowania oraz z „Moimi ogłoszeniami”.
- Strona z 20 ogłoszeniami kosztuje 21 odczytów; dodatkowy mówi, czy jest następna. Jedno wywołanie czyta najwyżej 100 dokumentów. Rzadkie wyszukiwanie może więc zwrócić niepełną stronę z kursorem do dalszej części.
- Firestore nie ma wyszukiwania tekstu. Ogłoszenie przechowuje w `searchTokens` fragmenty słów (2, 3 i 5 znaków) i słowa bez końcówek (`src/utils/searchText.ts`). Serwer szuka jednego fragmentu najdłuższego słowa, a `matchesSearch` sprawdza całe zapytanie, tak samo jak filtry aplikacji. Zapytanie z samych pojedynczych znaków nie ma fragmentu, więc ogłoszenia są sprawdzane po kolei.
- Przy identycznym czasie dodania (co do milisekundy) Firestore układa ogłoszenia według malejącego `id`, a lista w aplikacji według rosnącego. Kolejność takich ogłoszeń jest umowna; żadne nie znika ani się nie powtarza.
- Ogłoszenia zapisane przed tą zmianą nie mają `searchTokens`. Dostaną je przy edycji; do tego czasu serwer nie znajdzie ich po słowach.

Każda subskrypcja ma identyfikator, więc store ignoruje spóźnione odpowiedzi zatrzymanego nasłuchu. „Moje ogłoszenia” mają osobny nasłuch z filtrem `userId`. Limit 60 wynika z reguł; planowany limit konta to 5 aktywnych i 10 wszystkich ogłoszeń, więc lista będzie pełna.

> **Ograniczenia:** na żywo jest tylko pierwsza strona. Zmiana na dalszej stronie, zrobiona przez inną osobę, będzie widoczna po odświeżeniu albo otwarciu ogłoszenia. Przy sortowaniu po cenie nowe ogłoszenie, które wypada poza pierwszą stroną, też pojawi się dopiero po odświeżeniu.

### Dodawanie ogłoszenia

1. `ImageUpload` przekazuje pliki do `processImage`, które tworzy zdjęcie główne i miniaturę.
2. Schemat `listingFormSchema` (Zod) sprawdza pola formularza.
3. `createListing` wysyła zdjęcia po kolei; przejściowe błędy ponawia najwyżej dwa razy.
4. Dokument w Firestore powstaje dopiero po wysłaniu wszystkich zdjęć.
5. Przy błędzie lub anulowaniu przed zapisem serwis próbuje usunąć wysłane pliki.
6. Nowe ogłoszenie trafia od razu do Redux, a nasłuch je potwierdza.

Przy usuwaniu kolejność jest odwrotna: najpierw dokument, potem pliki. Nieudane usunięcie plików nie przywraca ogłoszenia.

### Ulubione

Kliknięcie serca zmienia widok od razu, a zapis trwa w tle. Przy błędzie zmiana jest wycofywana i pojawia się komunikat. Gość trafia na logowanie, a potem wraca na poprzednią stronę.

Strona Ulubione (`useListingsByIds`) pobiera ogłoszenia po 20, na żywo:

- Każde `id` jest pobierane raz. Po usunięciu z ulubionych doczytywane jest tylko ogłoszenie, które wskakuje na wolne miejsce.
- Ogłoszenie sprzedane zostaje na liście z oznaczeniem. Usunięte jest pomijane, a stronę uzupełniają następne ulubione.
- Gdy następna strona się nie wczyta, wcześniejsze karty zostają, a „Spróbuj ponownie” pobiera tylko brakujące.
- Liczba ulubionych nie ma limitu. Na żywo jest 100 najnowszych identyfikatorów, a starsze są pobierane stronami po kursorze (`loadOlderFavorites`). Ulubione wypchnięte z setki przez nowsze zostaje na liście.
- Przy ponad 100 ulubionych serce nieznanego ogłoszenia jest sprawdzane na serwerze (`checkFavorites`), jednym zapytaniem dla całej strony. Do odpowiedzi wygląda na puste; kliknięcie w tym czasie może tylko dodać, więc niczego nie usunie.
- Zmiana starszego ulubionego zrobiona na innym urządzeniu będzie widoczna po odświeżeniu.
- Odpowiedź, która przyjdzie po wylogowaniu lub zmianie konta, jest pomijana.

### Sesja i profil

`useAuthListener` w `RootLayout` śledzi sesję Firebase. Po zalogowaniu sprawdza, czy istnieje `/users/{uid}`, i w razie potrzeby tworzy brakujący profil. Jeśli się to nie uda, strona profilu pozwala ponowić próbę.

Zapis profilu przebiega kolejno: dane tekstowe w Firestore, zdjęcie w Firestore, kopia nazwy w Firebase Auth. Źródłem prawdy jest dokument w Firestore.

### Zdjęcie profilowe

- **Zapis:** `processAvatar` zmniejsza zdjęcie do 400×300 px i obniża jakość, a w razie potrzeby także wymiary, aż plik zmieści się w 60 kB. `saveAvatar` zapisuje bajty i `avatarUrl` w jednej transakcji: oba albo żadne.
- **Zgubiona odpowiedź serwera:** po błędzie aplikacja pyta serwer, czy nowy adres jest już zapisany. Jeśli tak, zapis się udał.
- **Adres:** `avatarUrl` ma postać `firestore:users/{uid}/avatar/photo?v={wersja}`. Każdy zapis daje nową wersję, więc stare zdjęcie z pamięci nie zastąpi nowego.
- **Nagłówek** bierze adres zdjęcia z `/users/{uid}`, który aplikacja i tak czyta po zalogowaniu i po odświeżeniu (`checkAndRepairProfile`). Firebase Auth nie zna zdjęcia.
- **Kontrola przed wyświetleniem:** `readPictureHeader` ustala format z bajtów pliku i odrzuca zdjęcie, które nie jest WebP ani JPEG, albo ma bok dłuższy niż 1200 px. Widać wtedy inicjał.
- **Wyświetlanie:** `usePicture` zamienia ten adres na `blob:`. Zdjęcie jest czytane raz na wczytanie strony, niezależnie od liczby miejsc, a świeżo zapisane wcale.
- **Pamięć:** adres `blob:` wyświetlanego zdjęcia jest zachowany; z nieużywanych zostaje 20 ostatnich, a starsze są zwalniane.
- **Bez zdjęcia lub połączenia** widać inicjał. Po powrocie sieci zdjęcie wczytuje się samo.
- Zmiana konta lub wylogowanie w trakcie kompresji albo pobierania kodu Firestore przerywa zapis.

## Routing

| Adres | Strona | Dostęp |
|---|---|---|
| `/` | Strona główna | wszyscy |
| `/marketplace` | Lista ogłoszeń | wszyscy |
| `/product/:id` | Szczegóły ogłoszenia | wszyscy |
| `/auth/login`, `/auth/register` | Logowanie, rejestracja | niezalogowani; pozostali są przekierowani |
| `/profile`, `/profile/edit` | Profil i jego edycja | zalogowani |
| `/favorites` | Ulubione | zalogowani |
| `/listing/create` | Nowe ogłoszenie | zalogowani |
| `/listing/:id/edit` | Edycja ogłoszenia | właściciel; inni widzą „Nie znaleziono ogłoszenia” |
| pozostałe | Nie znaleziono strony | wszyscy |

- Kod strony głównej, `NotFound` i `RouteError` jest pobierany na starcie. Pozostałe strony są ładowane na żądanie.
- `ProtectedRoute` czeka na sprawdzenie sesji, a gościa kieruje na logowanie z zapamiętanym adresem powrotu.
- `RootLayout` zawiera nagłówek, stopkę, toasty i globalne nasłuchy sesji i ulubionych.
- Adresy buduj przez `PATHS` i funkcje z `src/utils/paths.ts`.

## Obsługa błędów

| Rodzaj błędu | Obsługa |
|---|---|
| Firebase | `authErrors.ts`, `listingErrors.ts` i `storageErrors.ts` zamieniają kody na polskie komunikaty |
| Formularz | błąd walidacji przy polu, błąd zapisu w osobnym komunikacie formularza |
| Wczytywanie danych | `ErrorMessage` z przyciskiem „Spróbuj ponownie” |
| Brak połączenia | dane z pamięci podręcznej z informacją `StaleDataNotice`; bez danych – komunikat o braku połączenia |
| Awaria strony | `RouteError` wewnątrz układu; błąd samego układu zajmuje cały ekran |
| Nieudane pobranie kodu strony | `RouteError`, a „Spróbuj ponownie” przeładowuje stronę |
| Wynik zapisu ogłoszenia | toast po dodaniu lub edycji |

## Testy

| Poziom | Co sprawdza |
|---|---|
| Vitest i React Testing Library | logikę, slices, hooki, serwisy z atrapami Firebase i komponenty |
| Testy reguł | uprawnienia i walidację w `firestore.rules` i `storage.rules` |
| Testy integracyjne | prawdziwe serwisy na emulatorach |
| Playwright | pełne scenariusze, układ na różnych ekranach, konsolę i dostępność (axe) w Chromium, Firefoksie i WebKit |

`setupStore()` pozwala testom tworzyć osobny store z wybranym stanem. Polecenia: [SETUP](SETUP.md#testy).

## Znane ograniczenia

- Aplikacja nie była jeszcze uruchomiona z prawdziwym projektem Firebase.
- Lighthouse Performance na telefonie jest poniżej celu (ponad 90). Wyniki lokalne i dalsze możliwości: [audyt wydajności](audits/sprint-6-performance-audit.md). Ostateczny pomiar należy zrobić na publicznym adresie po wdrożeniu.
- Zdjęcie na górze strony głównej jest tylko w formacie AVIF. Przeglądarka bez AVIF (np. Safari starsze niż 16.4) pokazuje w tym miejscu opis zdjęcia; tekst i przyciski działają. Takich przeglądarek nie obsługuje też Tailwind 4.
- Lista rozmiarów Mody jest zapisana w trzech miejscach: `constants.ts`, `firestore/listings.ts` i `firestore.rules`. Zmieniaj je razem.
