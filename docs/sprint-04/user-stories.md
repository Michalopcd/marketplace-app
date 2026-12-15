# Sprint 4 – plan implementacji i user stories

**Status:** plan zaakceptowany – decyzje D1–D12 i P1–P6 przyjęte, Makiety C zaakceptowane (10.12.2026); Issues #32–#41 utworzone na GitHubie, implementacja zaczyna się od #33
**Data analizy:** 10.12.2026, gałąź `main` po scaleniu Sprintu 3 (PR #31)
**Źródła:** `CLAUDE.md`, `docs/requirements.md`, `docs/roadmap.md`, `docs/implementation-plan.md` (Sprint 4), `docs/superpowers/specs/2026-11-13-marketplace-mvp-design.md` (Design Doc, sekcje 7, 17, 18), kod w `src/` i `e2e/`, GitHub Issues #1–#26

---

## 1. Zakres Sprintu 4

`docs/implementation-plan.md` → „Sprint 4: Firestore + Cloud Storage + CRUD Listings (1,5 tygodnia)”, z uzupełnieniami wynikającymi z decyzji D1–D12:

| # | Zadanie z planu | User story |
|---|---|---|
| 1 | Konfiguracja Firestore + Security Rules | US-4.1, US-4.2 |
| 2 | Cloud Storage + Security Rules (tylko emulator – D11) | US-4.1, US-4.2 |
| 3 | `imageService` (1200×900, miniatura 400×300, bez zniekształcania) | US-4.5 |
| 4 | `storageService` (upload, usuwanie) | US-4.5 |
| 5 | `listingsService` (create, update, delete, getListing, getUserListings) | US-4.4 |
| 6 | `ListingForm` (tytuł, opis, cena, kategoria, podkategoria, stan, rozmiar, zdjęcia) | US-4.6 |
| 7 | `ImageUpload` (multi-select, podgląd, drag-drop) | US-4.6 |
| 8 | Strony „Dodaj ogłoszenie” i „Edytuj ogłoszenie” | US-4.7, US-4.8 |
| 9 | Profil w `/users` po rejestracji (bez edycji profilu i awatara – D7) | US-4.3 |
| 10 | Testy jednostkowe, E2E, testy reguł bezpieczeństwa | US-4.9 oraz testy w każdej US |
| + | „Oznacz jako sprzedane” (D9), makiety (D12), odczyt pojedynczego ogłoszenia z Firestore (D1) | US-4.8, US-4.0, US-4.4 |

**Poza zakresem Sprintu 4:** odczyt list ogłoszeń z Firestore na HOME i MARKETPLACE, migracja danych demonstracyjnych (D1, D3 – Sprint 5); edycja profilu, awatar, „Moje ogłoszenia”, ulubione w Firestore (Sprint 5); produkcyjne Firestore/Storage i plan Blaze (D11); Cloud Functions; HEIC (D5).

Issues Sprintu 4 na GitHubie: #32–#41 (kolejność, zależności i branche – sekcja 5).

---

## 2. Stan aplikacji po Sprincie 3 (punkt wyjścia)

| Obszar | Stan w kodzie | Konsekwencja dla Sprintu 4 |
|---|---|---|
| Firebase | `src/services/firebase.ts` – tylko Auth (`getFirebaseAuth`, leniwa inicjalizacja, emulator przez `resolveFirebaseSetup`) | Dodać `getFirebaseDb()` i `getFirebaseStorage()` w tym samym wzorcu; Firebase importuje tylko `src/services/` |
| Konfiguracja | `firebaseConfig.ts`: `DEMO_FIREBASE_OPTIONS` bez `storageBucket`, `REQUIRED_KEYS` bez bucketu, jeden adres emulatora (`VITE_AUTH_EMULATOR_URL`) | Bucket demo i adresy emulatorów Firestore/Storage z tą samą walidacją adresów lokalnych |
| `firebase.json` | tylko emulator `auth` (9099), UI wyłączone, `singleProjectMode` | Dodać `firestore` i `storage` oraz pliki reguł |
| Narzędzia | Java nie jest zainstalowana; `firebase-tools` 15.38; brak CI (`.github/workflows` nie istnieje) | JDK wymagane przez emulatory Firestore i Storage (D2) |
| Ogłoszenia | `listingsService.getListings()` → 26 ogłoszeń mock; `listingsSlice`; `useListing` czyta ze slice'a | `getListings()` bez zmian (D1); `useListing` dostaje odczyt z Firestore dla id spoza danych demonstracyjnych |
| Typ `Listing` | `images: string[]`, `subcategory?`, `size?`, `isSold`, daty jako string ISO | Nowy typ zdjęcia (D5, pytanie P3); Timestamp mapowany na ISO w serwisie (Redux musi być serializowalny) |
| Użytkownicy | `usersService.getPublicUser()` z mock; `PublicUser` (`name, avatarUrl, bio, location, createdAt`), `User` (+`email`), `toPublicUser()` | `/users` = tylko `PublicUser` (D6); odczyt sprzedającego z Firestore dla ogłoszeń z Firestore |
| Rejestracja | `authService.register()` → konto + `updateProfile(displayName)`; przy błędzie nazwy `profileError` | Utworzenie `/users/{uid}` z imieniem z formularza + mechanizm naprawy (D7) |
| Trasy | `/`, `/marketplace`, `/product/:id`, `/auth/*` (lazy), `/profile` (ProtectedRoute), `*` | `PATHS.createListing = '/listing/create'` już istnieje – linki „Sprzedaj” prowadzą dziś na 404 |
| Szczegóły produktu | `BuyNowButton`, `ContactSellerButton`, `FavoriteButton`, `sizeLabel()` | Akcje właściciela zamiast akcji kupującego (US-4.8) |
| Formularze | RHF + Zod (`authSchemas.ts`, `AuthForm`, `FormField` z `aria-invalid`/`aria-describedby`) | Wzorzec dla `ListingForm` |
| Testy | Vitest + RTL (731), Playwright na Auth Emulator (`e2e/fixtures/auth.ts`, blokada w `e2e/emulator.ts`), `workers: 1` | Rozszerzenie o Firestore/Storage z tą samą izolacją danych |

---

## 3. Przyjęte decyzje

| # | Decyzja | Konsekwencje w planie |
|---|---|---|
| D1 | Odczyt **pojedynczego** ogłoszenia z Firestore dla szczegółów, edycji i weryfikacji po utworzeniu. HOME i MARKETPLACE na danych demonstracyjnych do Sprintu 5. Po utworzeniu – przejście do szczegółów. | `getListing(id)` w US-4.4; `useListing` łączy oba źródła (D3); przekierowanie na `productPath(id)` w US-4.7 |
| D2 | Instalacja JDK; nowa zależność deweloperska `@firebase/rules-unit-testing`. | Testy reguł na emulatorach (US-4.2); JDK instaluje użytkownik (P5) |
| D3 | Dane demonstracyjne zostają do Sprintu 5. | Mock nie jest kopiowany do Firestore; brak seeda w Sprincie 4 |
| D4 | Tytuł 3–100 znaków, opis 10–5000 znaków, cena 0,01–999 999,99 zł, 1–10 zdjęć. | Te same wartości w stałych (`src/utils/constants.ts`), Zod i Security Rules |
| D5 | WebP, miniatury, dopasowanie bez kadrowania, losowe nazwy plików, metadane zdjęć w dokumencie; walidacja typu i rozmiaru; bezpieczna obsługa błędów uploadu i usuwania; bez HEIC. | US-4.5 (przetwarzanie, ścieżki), sekcja 4 (strategia błędów), US-4.2 (reguły Storage) |
| D6 | `/users` bez e-maila. `location` opcjonalne – tylko ogólna lokalizacja (miasto/region). | Reguły `hasOnly` bez `email`; `location` – opcjonalny string ≤ 60 znaków; w Sprincie 4 nieustawiane (brak edycji profilu) |
| D7 | Profil tworzony automatycznie po rejestracji; edycja profilu i awatar w Sprincie 5; błąd tworzenia obsłużony z możliwością ponowienia; brak niekompletnego profilu bez mechanizmu naprawy. | US-4.3: idempotentne `ensureUserProfile`, samonaprawa przy każdym przywróceniu sesji, komunikat z „Spróbuj ponownie”, blokada dodawania ogłoszeń bez profilu |
| D8 | Rozmiar tylko dla Mody, opcjonalny, z listy zależnej od podkategorii. | Listy w `src/utils/constants.ts` (sekcja 3.1); reguła w Zod i Rules |
| D9 | „Oznacz jako sprzedane” tylko dla właściciela. | US-4.8; reguły: `isSold` zmienia tylko właściciel |
| D10 | Usuwanie trwałe, po potwierdzeniu w dialogu; bezpieczna obsługa błędów; brak wspólnej transakcji Firestore + Storage. | Sekcja 4 (kolejność operacji, idempotencja, sprzątanie), US-4.8 |
| D11 | Tylko lokalne emulatory; bez produkcyjnych Firestore/Storage i planu Blaze. | Konfiguracja produkcyjna poza Sprintem 4; aplikacja poza emulatorem nie może wywołać zapisu do niezainicjalizowanych usług (czytelny błąd konfiguracji) |
| D12 | Najpierw Makiety C (tworzenie, edycja, usuwanie, akcje właściciela); implementacja po ich akceptacji. | US-4.0 jest pierwszym Issue i blokuje wszystkie pozostałe |

### 3.1. Listy rozmiarów (D8, P1 – przyjęte)

Rozmiar to jedna wartość z listy przypisanej do podkategorii; listy łączą odzież i obuwie (jak w danych demonstracyjnych). Wszystkie rozmiary użyte dziś w mocku (`S, M, L, XL, 38, 39, 98, 27`) mieszczą się w listach.

| Podkategoria | Odzież | Obuwie (EU) |
|---|---|---|
| Kobiety (`women`) | XS, S, M, L, XL, XXL | 35, 36, 37, 38, 39, 40, 41, 42 |
| Mężczyźni (`men`) | S, M, L, XL, XXL, 3XL | 39, 40, 41, 42, 43, 44, 45, 46, 47 |
| Dzieci (`kids`) – wzrost w cm | 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164 | 19–38 (co 1) |

- Wartości przechowywane jako string (`'M'`, `'39'`, `'98'`); w formularzu pogrupowane (`<optgroup>` „Odzież” / „Obuwie”), dla Dzieci z opisem „wzrost w cm”.
- U Dzieci zakresy wzrostu (56–164) i obuwia (19–38) się nie pokrywają, więc każda wartość jest jednoznaczna.
- `sizeLabel()` w szczegółach pozostaje bez zmian („Rozmiar M”); ewentualne „Rozmiar 98 cm” dla Dzieci – do decyzji w Makietach C.
- Zmiana kategorii lub podkategorii czyści rozmiar; Rules odrzucają rozmiar spoza listy podkategorii i rozmiar dla kategorii innej niż Moda.

---

## 4. Model danych, bezpieczeństwo i obsługa błędów

### 4.1. Firestore

**`/users/{uid}`** (publiczny, D6):

| Pole | Typ | Reguła |
|---|---|---|
| `name` | string | 2–50 znaków (`NAME_MIN_LENGTH`/`NAME_MAX_LENGTH` z `authSchemas.ts`), po przycięciu |
| `avatarUrl` | null | w Sprincie 4 zawsze `null` (awatar – Sprint 5) |
| `bio` | string | w Sprincie 4 `''` (limit długości – Sprint 5, razem z edycją profilu) |
| `location` | string (opcjonalne) | ≤ 60 znaków, wyłącznie miasto/region; w Sprincie 4 nieustawiane |
| `createdAt`, `updatedAt` | timestamp | `== request.time` (z `serverTimestamp()`); `createdAt` niezmienne |

Brak pól `email`, `uid` i innych – `keys().hasOnly([...])`. Odczyt publiczny, zapis tylko `request.auth.uid == uid`, usuwanie zabronione (brak takiej funkcji w MVP).

**`/listings/{listingId}`:**

| Pole | Typ | Reguła |
|---|---|---|
| `userId` | string | `== request.auth.uid` przy tworzeniu; niezmienne |
| `title` | string | 3–100 znaków |
| `description` | string | 10–5000 znaków |
| `price` | number | 0,01–999 999,99; maks. 2 miejsca po przecinku (sposób sprawdzenia w Rules potwierdzi test reguł) |
| `category` | string | jedna z `CATEGORIES` |
| `subcategory` | string | wymagana dla `fashion` (jedna z `FASHION_SUBCATEGORIES`), niedozwolona dla innych kategorii |
| `size` | string (opcjonalne) | tylko dla `fashion`, z listy podkategorii (3.1) |
| `condition` | string | jedna z `CONDITIONS` |
| `images` | list (1–10) | elementy: `{ id, path, thumbPath, url, thumbUrl, width, height }`; `path`/`thumbPath` muszą zaczynać się od `users/{userId}/listings/{listingId}/` |
| `isSold` | bool | przy tworzeniu `false` |
| `createdAt`, `updatedAt` | timestamp | `== request.time`; `createdAt` niezmienne |

- **Odczyt:** publiczny.
- **Tworzenie:** zalogowany, `userId == auth.uid`, **istnieje `/users/{auth.uid}`** (gwarancja serwerowa dla D7: brak ogłoszeń bez profilu sprzedającego), wszystkie pola poprawne, `hasOnly`.
- **Aktualizacja:** tylko właściciel; `userId`, `createdAt` bez zmian; pozostałe pola walidowane jak przy tworzeniu.
- **Usuwanie:** tylko właściciel.
- **Ograniczenie Rules:** brak pętli – elementy `images` walidowane funkcją pomocniczą wywoływaną dla indeksów 0–9 warunkowo (`images.size() > i`). Koszt i czytelność do sprawdzenia w US-4.2; minimum bezpieczeństwa to walidacja `path`/`thumbPath` i rozmiaru listy.

### 4.2. Cloud Storage (emulator)

Ścieżka: `users/{uid}/listings/{listingId}/{imageId}.webp` i `{imageId}_thumb.webp` (`imageId` – losowy, `crypto.randomUUID()`; `.jpg` tylko jako wyjście awaryjne, gdy przeglądarka nie koduje WebP).

- **Odczyt:** publiczny (zdjęcia ogłoszeń są publiczne).
- **Zapis:** tylko `request.auth.uid == uid`; `contentType` ∈ `image/webp`, `image/jpeg`; rozmiar < 2 MB (plik po przetworzeniu; limit 5 MB dotyczy pliku wejściowego, sprawdzanego w przeglądarce); nazwa pliku zgodna z wzorcem `^[A-Za-z0-9-]{1,64}(_thumb)?\.(webp|jpg)$`; bez nadpisywania istniejącego pliku (`resource == null`).
- **Usuwanie i listowanie:** tylko właściciel (listowanie potrzebne do sprzątania – 4.3).
- Wszystko poza `users/{uid}/listings/**` – zabronione.

### 4.3. Kolejność operacji i obsługa błędów (D5, D10)

Firestore i Storage nie mają wspólnej transakcji. Każda operacja jest więc ułożona tak, żeby **dokument nigdy nie wskazywał na brakujące pliki**, a ewentualne pozostałości dotyczyły tylko plików bez dokumentu (niewidocznych dla użytkowników).

**Tworzenie:**
1. Walidacja formularza (Zod) i plików (typ po sygnaturze bajtów i `File.type`, rozmiar ≤ 5 MB, ≤ 10 plików).
2. Identyfikator dokumentu generowany lokalnie (`doc(collection(db, 'listings'))`).
3. Przetwarzanie i upload zdjęć sekwencyjnie, z postępem; błąd pliku → do 2 automatycznych ponowień, potem komunikat przy zdjęciu i „Spróbuj ponownie”.
4. Zapis dokumentu (`setDoc`) dopiero po udanym uploadzie wszystkich zdjęć.
5. Błąd zapisu dokumentu, anulowanie lub opuszczenie strony → usunięcie wgranych plików (best effort); formularz zachowuje dane i pozwala ponowić.

**Edycja:**
1. Upload nowych zdjęć (jak wyżej).
2. Aktualizacja dokumentu (`updateDoc`) z nową listą zdjęć.
3. Dopiero po sukcesie – usunięcie plików zdjęć usuniętych z ogłoszenia.
4. Błąd w kroku 2 → usunięcie nowo wgranych plików; dokument i stare zdjęcia bez zmian.

**Usuwanie (po potwierdzeniu w dialogu):**
1. Usunięcie dokumentu (`deleteDoc`). Błąd → nic się nie zmieniło; komunikat w dialogu i „Spróbuj ponownie”.
2. Usunięcie plików z folderu ogłoszenia (`listAll` + `deleteObject`); `storage/object-not-found` traktowane jako sukces (operacja idempotentna); do 2 automatycznych ponowień.
3. Jeśli pliki nadal zostały – ogłoszenie i tak jest usunięte dla użytkowników; komunikat sukcesu, błąd w konsoli deweloperskiej, pozostałości obsłuży sprzątanie.

**Sprzątanie pozostałości:** `cleanupOrphanedListingFiles(uid)` w `storageService` – listuje `users/{uid}/listings/*` i usuwa foldery bez dokumentu. W Sprincie 4: zaimplementowane, przetestowane na emulatorze i wywoływane po nieudanym sprzątaniu z kroków powyżej. Automatyczne wywoływanie (np. przy „Moich ogłoszeniach”) – Sprint 5. Pełna gwarancja wymaga Cloud Functions – poza MVP, odnotowane w audycie.

### 4.4. Pozostałe zasady bezpieczeństwa

- Zod i Rules używają tych samych limitów (stałe w `src/utils/constants.ts`); zmiana pola wymaga jednoczesnej zmiany Zod, Rules i testów reguł.
- Ponowne kodowanie zdjęć usuwa metadane EXIF (w tym GPS).
- Dane sprzedającego dla innych użytkowników tylko jako `PublicUser`.
- Aplikacja w trybie emulatora i testy łączą się wyłącznie z `127.0.0.1`/`localhost`, właściwymi portami i projektem `demo-now-marketplace` (rozszerzenie blokady z #26).
- Brak limitów nadużyć (liczba ogłoszeń, rozmiar całkowity) bez Cloud Functions/App Check – ryzyko odnotowane do Sprintu 6.

---

## 5. Kolejność realizacji – 10 Issues

| Kolejność | Issue | Tytuł | User story | Zależy od | Branch | Status |
|---|---|---|---|---|---|---|
| 1 | #32 | `[Sprint 4] Mockups: create, edit & delete listing (Makiety C)` | US-4.0 | – | – (zadanie projektowe) | zaakceptowane |
| 2 | #33 | `[Sprint 4] Firestore & Storage emulators setup` | US-4.1 | #32, JDK (P5) | `feature/issue-33-firestore-storage-emulators` | zrobione (PR #42) |
| 3 | #34 | `[Sprint 4] Listings & users data model with Security Rules and rules tests` | US-4.2 | #33 | `feature/issue-34-data-model-security-rules` | zrobione (PR #43) |
| 4 | #35 | `[Sprint 4] Public user profile in /users with repair flow` | US-4.3 | #34 | `feature/issue-35-user-profile-repair` | zrobione (PR #44) |
| 5 | #36 | `[Sprint 4] Image processing & Cloud Storage services` | US-4.5 | #34 | `feature/issue-36-image-storage-services` | zrobione (PR #45) |
| 6 | #37 | `[Sprint 4] Listings CRUD service on Firestore` | US-4.4 | #34, #36 | `feature/issue-37-listings-crud-service` | zrobione (PR #46) |
| 7 | #38 | `[Sprint 4] ListingForm & ImageUpload components` | US-4.6 | #32, #34 | `feature/issue-38-listing-form` | zrobione (PR #47) |
| 8 | #39 | `[Sprint 4] CREATE LISTING page` | US-4.7 | #35, #37, #38 | `feature/issue-39-create-listing-page` | zrobione (PR #48) |
| 9 | #40 | `[Sprint 4] EDIT LISTING, delete, mark as sold & owner actions` | US-4.8 | #39 | `feature/issue-40-edit-delete-owner-actions` | zrobione (PR #49) |
| 10 | #41 | `[Sprint 4] E2E & security tests, Sprint 4 audit` | US-4.9 | #40 | `feature/issue-41-e2e-security-audit` | w przeglądzie (zmiany niezatwierdzone; wyniki i ograniczenia w `docs/audits/sprint-4-audit.md`) |

```
#32 Makiety C ─► #33 Emulatory ─► #34 Model + Rules ─┬─► #35 Profil /users ────────────────────┐
                                                     ├─► #36 Zdjęcia + Storage ─► #37 CRUD ────┤
                                                     └─► #38 Formularz ────────────────────────┤
                                                                                               ▼
                                  #39 Dodaj ogłoszenie ─► #40 Edycja / usuwanie / sprzedane ─► #41 E2E + audyt
```

Po #34 można pracować równolegle nad #35, #36 i #38 (osobne pliki). Każde Issue zawiera: tytuł (EN, konwencja Sprintów 1–3 i `CLAUDE.md` §9), opis (PL), zakres prac, wymagania techniczne i bezpieczeństwa, kryteria akceptacji (checklista), wymagane testy, zależności, branch, estymację. Etykiety: `enhancement`, a przy zadaniach z UI także `accessibility`; projekt nie używa milestone'ów – Sprint oznacza prefiks `[Sprint 4]`.

**Decyzje przyjęte razem z Makietami C:** ramka pól `#7d877f` (3,7:1, WCAG 1.4.11 – zmiana obejmuje też formularze logowania i rejestracji, #38); rozmiar u Dzieci z jednostką „cm”; brak „Dodaj do ulubionych” przy własnym ogłoszeniu; po usunięciu ogłoszenia przejście na „Moje konto” z komunikatem (#40).

---

## 6. User stories

Konwencje wspólne: TypeScript strict bez `any`; logika w hookach i serwisach, komponenty prezentacyjne; Firebase tylko w `src/services/`; teksty PL w plikach `*Content.ts`, kod EN; RHF + Zod; stany loading/error/empty/success; mobile-first 375/768/1440; dostępność (etykiety, `aria-invalid`, `aria-describedby`, fokus na pierwszym błędzie, `role="alert"`/`role="status"`); jedyna nowa zależność: `@firebase/rules-unit-testing` (D2).

### US-4.0 – Makiety C: tworzenie, edycja, usuwanie i akcje właściciela
**Jako** sprzedający **chcę** czytelnego formularza ogłoszenia i jasnych akcji przy moim ogłoszeniu **aby** szybko wystawić przedmiot i nim zarządzać.
- **Zakres:** desktop 1440 i mobile 375; własna identyfikacja NÓW (nie kopia Vinted); istniejący Design System (`Button`, `FormField`, `Container`, `Eyebrow`, `Badge`). Format jak Makiety B (artefakt Design canvas).
- **Widoki i stany:**
  1. „Dodaj ogłoszenie” – pusty formularz; błędy walidacji; Moda z podkategorią i listą rozmiarów (3.1); zdjęcia: podgląd, kolejność, usuwanie, błąd pliku (typ, rozmiar, HEIC), upload w toku z postępem, błąd uploadu z ponowieniem; wysyłanie; błąd zapisu.
  2. Brak profilu sprzedającego (D7) – komunikat z „Spróbuj ponownie” z polem „Imię”, gdy imię zostało utracone (P2).
  3. „Edytuj ogłoszenie” – formularz z istniejącymi zdjęciami; zapis; błąd zapisu.
  4. Szczegóły własnego ogłoszenia – „Edytuj”, „Oznacz jako sprzedane” / „Przywróć do sprzedaży” (P6), „Usuń” w miejscu „Kup teraz” / „Napisz do sprzedającego”; stan „Sprzedane”.
  5. Dialog usuwania – potwierdzenie, usuwanie w toku, błąd z ponowieniem.
  6. `/profile` z komunikatem o błędzie profilu (D7).
- **Pliki:** artefakt makiet; bez zmian w `src/`.
- **Kryteria akceptacji:** wszystkie widoki i stany na 375 i 1440 px; teksty po polsku; kontrast nowych elementów ≥ 4,5:1 (tekst) i ≥ 3:1 (elementy interfejsu); akceptacja użytkownika przed #33.
- **Testy:** brak (projekt).
- **Ryzyka:** znany niski kontrast ramek pól (1,38:1, audyt Sprintu 3) – przy akceptacji makiet decyzja: docelowa ramka czy obecna.

### US-4.1 – Emulatory Firestore i Cloud Storage
**Jako** deweloper **chcę** lokalnych emulatorów Firestore i Storage **aby** budować i testować CRUD bez prawdziwego projektu Firebase.
- **Serwisy:** `src/services/firebase.ts` – `getFirebaseDb()`, `getFirebaseStorage()` (leniwe, jedna instancja, `connectFirestoreEmulator`/`connectStorageEmulator`); `src/services/firebaseConfig.ts` – `storageBucket` w `DEMO_FIREBASE_OPTIONS`, adresy `VITE_FIRESTORE_EMULATOR_URL` i `VITE_STORAGE_EMULATOR_URL` z walidacją jak dla Auth; poza emulatorem `getFirebaseDb()`/`getFirebaseStorage()` kończą się czytelnym błędem konfiguracji (D11).
- **Konfiguracja:** `firebase.json` (emulatory `firestore` 8080, `storage` 9199, `firestore.rules`, `storage.rules`), szkielet reguł „wszystko zabronione”, skrypt `emulators` → `--only auth,firestore,storage`; `src/vite-env.d.ts`, `.env.example`, `.env.e2e`.
- **E2E:** `playwright.config.ts` (webServer emulatorów), `e2e/emulator.ts` (blokada hosta, portów 9099/8080/9199 i projektu `demo-now-marketplace`), `e2e/global-setup.ts` (sprawdzenie trzech emulatorów).
- **Dokumentacja:** README – wymaganie JDK, nowe porty, rozwiązywanie problemów.
- **Zależności:** #32; JDK zainstalowane (P5).
- **Kryteria akceptacji:** `npm run emulators` startuje 3 emulatory; tryb emulatora łączy się tylko z adresami lokalnymi; aplikacja bez emulatora działa jak dziś (przeglądanie, logowanie) i nie inicjalizuje Firestore/Storage, dopóki nie są potrzebne; brak sekretów w repozytorium; istniejące testy (Vitest, E2E) zielone.
- **Testy:** jednostkowe `firebaseConfig` (nowe adresy, odrzucenie adresów nielokalnych i złych portów, brak bucketu poza emulatorem); `firebase.test.ts` (jedna instancja, podłączenie emulatorów); blokada w `e2e/emulator.ts`.
- **Ryzyka:** zajęte porty 8080/9199; dłuższy start E2E; wersja Javy wymagana przez `firebase-tools` 15 – sprawdzić przy instalacji.

### US-4.2 – Model danych i Security Rules
**Jako** właściciel ogłoszenia **chcę** żeby tylko ja mógł je zmieniać **aby** nikt nie zmodyfikował ani nie usunął moich danych.
- **Zakres:** model i reguły z sekcji 4.1–4.2; stałe `LISTING_LIMITS` i `FASHION_SIZES` w `src/utils/constants.ts`; typ `ListingImage` i zmiany w `Listing` (P3); `PublicUser.location` opcjonalne (D6).
- **Pliki:** `firestore.rules`, `storage.rules`, `src/utils/constants.ts` (+ test), `src/types/listing.ts`, `src/types/user.ts`, `src/data/mockListings.ts` i `mockUsers.ts` (tylko dostosowanie do typów, P3), testy reguł w `tests/rules/` (osobny projekt Vitest w środowisku `node`, skrypt `test:rules`); aktualizacja `docs/requirements.md` §4.3 (limity, rozmiary – wymóg z `CLAUDE.md`).
- **Zależności:** #33; P1, P3, P6.
- **Kryteria akceptacji – testy reguł obejmują:**
  - odczyt anonimowy ogłoszeń, profili i zdjęć – dozwolony;
  - tworzenie ogłoszenia: gość, cudzy `userId`, brak profilu `/users`, każde pole poza limitem D4, cena z 3 miejscami po przecinku, Moda bez podkategorii, podkategoria przy innej kategorii, rozmiar spoza listy podkategorii, rozmiar przy innej kategorii, 0 i 11 zdjęć, ścieżka zdjęcia w cudzym folderze, dodatkowe pole, `isSold: true` przy tworzeniu, `createdAt` ≠ `request.time` – odmowa;
  - aktualizacja i usuwanie cudzego ogłoszenia, zmiana `userId` lub `createdAt` – odmowa; własne – dozwolone;
  - `/users`: zapis cudzego profilu, pole `email`, imię poza limitem, `location` > 60 znaków – odmowa;
  - Storage: zapis do cudzego folderu, typ `image/png`/`image/gif`/`text/html`, plik ≥ 2 MB, zła nazwa pliku, nadpisanie istniejącego pliku, usuwanie i listowanie cudzych plików – odmowa; własne – dozwolone.
- **Testy:** reguły na emulatorach (`@firebase/rules-unit-testing`); każdy plik testów ma własny `projectId` z prefiksem `demo-` albo czyści tylko swoje dane – bez globalnego czyszczenia w trakcie innych przebiegów (zasada z #26).
- **Ryzyka:** Rules to jedyna walidacja serwerowa – rozbieżność z Zod oznacza lukę; walidacja listy map bez pętli (4.1); `request.time` wymaga `serverTimestamp()`.

### US-4.3 – Publiczny profil w `/users` z mechanizmem naprawy
**Jako** nowy użytkownik **chcę** automatycznie otrzymać profil sprzedającego **aby** móc wystawiać ogłoszenia, **a jeśli coś pójdzie nie tak – chcę o tym wiedzieć i móc to naprawić**.
- **Serwis:** `usersService.ts` – `ensureUserProfile(uid, name)`: transakcja „utwórz, jeśli nie istnieje” (idempotentna, nie nadpisuje istniejącego profilu); `getPublicUser(id)` – Firestore dla użytkowników spoza mocka, mock dla sprzedających demonstracyjnych (D3); kontrakt `Promise<PublicUser | null>` bez zmian.
- **Przepływ:**
  1. Rejestracja: po `createUserWithEmailAndPassword` → `ensureUserProfile(uid, imię z formularza)`. Imię pochodzi z formularza, nie z `displayName`, więc profil powstaje także przy dzisiejszym `profileError` z `updateProfile`.
  2. Każde logowanie i przywrócenie sesji: sprawdzenie profilu; brak → `ensureUserProfile(uid, displayName)` (samonaprawa kont sprzed Sprintu 4 i nieudanych prób).
  3. Stan w Redux: `authSlice.profileStatus: 'unknown' | 'checking' | 'ready' | 'missing' | 'error'` + akcja ponowienia.
  4. `error`/`missing`: komunikat (`role="alert"`) na `/profile` i na stronie „Dodaj ogłoszenie” z „Spróbuj ponownie”; formularz ogłoszenia zablokowany do stanu `ready` (dodatkowo wymuszone przez Rules – 4.1).
  5. Brak imienia (formularz utracony po przeładowaniu i brak `displayName`) → pole „Imię” w komunikacie naprawy (P2).
- **Zachowanie rejestracji z #24:** błąd profilu nie blokuje rejestracji (konto istnieje, użytkownik jest zalogowany), ale użytkownik dostaje komunikat i ścieżkę naprawy – zgodnie z D7.
- **Pliki:** `src/services/usersService.ts` (+ test), `src/services/authService.ts` (+ test), `src/redux/slices/authSlice.ts` (+ test), `src/hooks/useAuthListener.ts` (+ test), `src/hooks/useUserProfile.ts` (nowy, + test), `src/components/account/ProfileRepairNotice.tsx` (+ test), `src/pages/Profile.tsx` (+ test), `src/hooks/useSeller.ts` (bez zmian API).
- **Zależności:** #34; P2.
- **Kryteria akceptacji:** po rejestracji istnieje `/users/{uid}` z imieniem z formularza, bez e-maila; ponowne logowanie nie nadpisuje profilu; symulowany błąd zapisu → komunikat i udane ponowienie; konto bez profilu dostaje profil przy następnym logowaniu; sprzedający ogłoszenia z Firestore widoczny w szczegółach; testy rejestracji i logowania z #24–#26 zielone.
- **Testy:** jednostkowe serwisu (mock SDK); slice i hooki (statusy, ponowienie); komponent komunikatu (a11y, fokus); integracyjne na emulatorze (tworzenie, idempotencja, brak e-maila, równoczesne wywołania).
- **Ryzyka:** wyścig `onAuthStateChanged` z rejestracją (opisany w `authService.register`) – `ensureUserProfile` jest idempotentne, więc podwójne wywołanie jest bezpieczne; jeden dodatkowy odczyt Firestore przy starcie sesji.

### US-4.5 – `imageService` i `storageService`
**Jako** sprzedający **chcę** żeby moje zdjęcia ładowały się szybko i bez zniekształceń **aby** kupujący dobrze widzieli przedmiot.
- **`imageService`** (bez nowych bibliotek):
  - walidacja wejścia: `image/jpeg`, `image/png`, `image/webp` – po `File.type` **i** sygnaturze pierwszych bajtów; ≤ 5 MB; HEIC/HEIF i inne – komunikat „Ten format nie jest obsługiwany. Użyj JPG, PNG lub WebP.”;
  - `createImageBitmap(file, { imageOrientation: 'from-image' })` → `OffscreenCanvas`/`<canvas>` → `toBlob('image/webp', ~0,82)`; JPEG awaryjnie, gdy wynik nie jest WebP;
  - dopasowanie w ramce 1200×900 (główne) i 400×300 (miniatura) z zachowaniem proporcji, bez kadrowania i bez powiększania mniejszych zdjęć;
  - przetwarzanie sekwencyjne (pamięć na telefonach); uszkodzony plik → komunikat dla tego pliku.
- **`storageService`:** `uploadListingImage(uid, listingId, processed, onProgress)` (`uploadBytesResumable`, `contentType`, `cacheControl`), `deleteListingImages(paths)` (idempotentne), `deleteListingFolder(uid, listingId)`, `cleanupOrphanedListingFiles(uid)` (4.3); błędy Storage → polskie komunikaty (`src/utils/storageErrors.ts`, wzorzec `authErrors.ts`).
- **Pliki:** `src/services/imageService.ts` (+ test), `src/services/storageService.ts` (+ test), `src/utils/imageSize.ts` (+ test), `src/utils/imageFileType.ts` (+ test), `src/utils/storageErrors.ts` (+ test).
- **Zależności:** #34 (reguły Storage).
- **Kryteria akceptacji:** wymiary zgodne z ramkami dla zdjęć poziomych, pionowych, kwadratowych i mniejszych niż ramka (proporcje zachowane, tolerancja 1 px); wynik < 2 MB; pliki > 5 MB, HEIC oraz plik `.jpg` o innej zawartości – odrzucone z komunikatem; upload raportuje postęp; usuwanie nieistniejącego pliku nie jest błędem; sprzątanie usuwa tylko foldery bez dokumentu i tylko w folderze właściciela.
- **Testy:** jednostkowe obliczeń wymiarów i rozpoznawania typu (pełne pokrycie); jsdom nie koduje obrazów, więc przetwarzanie testowane w Playwright (prawdziwa przeglądarka) na plikach w `e2e/fixtures/images/` (poziome, pionowe, małe, PNG z przezroczystością, plik > 5 MB, fałszywy JPG); integracyjne uploadu, usuwania i sprzątania na emulatorze Storage.
- **Ryzyka:** pamięć przy 10 dużych zdjęciach; przezroczystość PNG zachowana w WebP, w awaryjnym JPEG – białe tło; różnice kodowania między przeglądarkami (testy na Chromium; Safari i Firefox – Sprint 6).

### US-4.4 – `listingsService` na Firestore (CRUD)
**Jako** sprzedający **chcę** zapisywać, zmieniać i usuwać ogłoszenia **aby** zarządzać swoją ofertą.
- **Serwis:** `getListing(id)`, `getUserListings(userId)` (dla sprzątania i Sprintu 5), `createListing(input, images, onProgress)`, `updateListing(id, input, imageChanges, onProgress)`, `setListingSold(id, isSold)`, `deleteListing(listing)` – zgodnie z kolejnością z 4.3; mapowanie dokument ⇄ `Listing` (Timestamp → ISO); błędy Firestore → polskie komunikaty (`src/utils/listingErrors.ts`: `permission-denied`, `not-found`, `unavailable`, `deadline-exceeded`). `getListings()` bez zmian (mock – D1).
- **Odczyt w aplikacji (D1, D3):** `useListing(id)` – najpierw ogłoszenia z sesji (mock), dla nieznanego id – `getListing(id)` z Firestore; brak w obu → „nie znaleziono”. Ogłoszenia z Firestore nie trafiają do list HOME i MARKETPLACE.
- **Redux:** zapis w hookach (`useCreateListing`, `useUpdateListing`, `useDeleteListing`, `useToggleSold`) ze stanem lokalnym; pojedyncze ogłoszenia z Firestore w `listingsSlice` (`listingUpserted`, `listingRemoved`), przechowywane osobno od listy mock.
- **Pliki:** `src/services/listingsService.ts` (+ test), `src/utils/listingErrors.ts` (+ test), `src/redux/slices/listingsSlice.ts` (+ test), `src/hooks/useListing.ts` (+ test).
- **Zależności:** #34 i #36.
- **Kryteria akceptacji:** CRUD działa na emulatorze; `createdAt`/`updatedAt` z `serverTimestamp()`; każda ścieżka błędu z 4.3 obsłużona i przetestowana; odmowa uprawnień → czytelny komunikat; istniejące komponenty bez zmian API; HOME i MARKETPLACE bez zmian.
- **Testy:** jednostkowe mapowania, błędów i kolejności operacji (mock SDK, wymuszony błąd na każdym kroku); integracyjne na emulatorze (create → get → update → sold → delete; odmowa dla cudzego); slice i `useListing` (mock, Firestore, brak).
- **Ryzyka:** ogłoszenia z Firestore nie pojawią się w wyszukiwaniu do Sprintu 5 – świadome ograniczenie (D1), opisane w README.

### US-4.6 – `ListingForm` i `ImageUpload`
**Jako** sprzedający **chcę** formularza z walidacją i podglądem zdjęć **aby** poprawnie wypełnić ogłoszenie za pierwszym razem.
- **Komponenty:** `src/components/listing-form/` – `ListingForm.tsx`, `ImageUpload.tsx` (input `multiple` + drag-drop jako ułatwienie; podgląd miniatur; usuwanie; zmiana kolejności przyciskami dostępnymi z klawiatury; pierwsze zdjęcie = główne; licznik „3/10”), `CategoryFields.tsx` (podkategoria i rozmiar tylko dla Mody), `SizeSelect.tsx` (listy z 3.1), `listingFormContent.ts`.
- **Logika:** `src/utils/listingSchemas.ts` (Zod: D4, reguła Mody, rozmiar z listy podkategorii, 1–10 zdjęć, cena z przecinkiem lub kropką → liczba z 2 miejscami) + test; `src/hooks/useListingForm.ts` (RHF, wartości początkowe dla edycji, czyszczenie podkategorii i rozmiaru przy zmianie kategorii).
- **Zależności:** #32 (makiety), #34 (stałe); może powstawać równolegle z #35–#37 (komponent przyjmuje `onSubmit`).
- **Kryteria akceptacji:** walidacja identyczna z Rules; błędy przy polach i fokus na pierwszym błędnym; zdjęcia: limit 10, typ, rozmiar, HEIC – komunikat przy pliku; podglądy zwalniane (`URL.revokeObjectURL`); pełna obsługa klawiaturą; układ zgodny z Makietami C na 375/768/1440.
- **Testy:** schemat Zod (przypadki brzegowe: 2/3/100/101 znaków, 0,00/0,01/999 999,99/1 000 000 zł, „12,5”, „12.555”); komponentowe RTL (walidacja, pola warunkowe Mody, dodawanie/usuwanie/kolejność zdjęć, `aria-*`, komunikaty).
- **Ryzyka:** React Compiler – bez ręcznych memo; cena jako pole tekstowe z `inputMode="decimal"` (polski format z przecinkiem).

### US-4.7 – Strona „Dodaj ogłoszenie” (`/listing/create`)
**Jako** zalogowany użytkownik **chcę** wystawić przedmiot **aby** go sprzedać.
- **Trasa:** `PATHS.createListing` za `ProtectedRoute` (gość → logowanie → powrót, mechanizm z #25); strona ładowana leniwie (jak Login/Register), żeby SDK Firestore/Storage nie trafiło do głównego bundla.
- **Strona:** `src/pages/CreateListing.tsx`; `useCreateListing` (status profilu z US-4.3 → przetwarzanie → upload z postępem → zapis → przekierowanie na `productPath(id)`); blokada podwójnego wysłania; anulowanie uploadu (ze sprzątaniem); ostrzeżenie przy opuszczaniu strony w trakcie uploadu (`useBlocker` z React Router – bez nowej biblioteki); tytuł karty „Dodaj ogłoszenie – NÓW Marketplace”.
- **Pliki:** `src/routes.tsx` (+ test), `src/pages/CreateListing.tsx` (+ test), `src/hooks/useCreateListing.ts` (+ test).
- **Zależności:** #35, #37, #38.
- **Kryteria akceptacji:** ogłoszenie z 1–10 zdjęciami zapisane w Firestore, zdjęcia i miniatury w folderze właściciela; po sukcesie szczegóły nowego ogłoszenia z galerią i danymi sprzedającego; błąd uploadu lub zapisu → komunikat, dane formularza zachowane, ponowienie działa, brak osieroconych plików po udanym ponowieniu; bez profilu → komunikat naprawy zamiast formularza; gość nie wejdzie na stronę; linki „Sprzedaj” działają.
- **Testy:** komponentowe (stany: brak profilu, wysyłanie, postęp, błąd, sukces – mock serwisów); `routes.test.tsx` (ochrona trasy, lazy, powrót po logowaniu); E2E w US-4.9.
- **Ryzyka:** długi upload na słabym łączu – postęp i anulowanie.

### US-4.8 – Edycja, usuwanie, „Oznacz jako sprzedane” i akcje właściciela
**Jako** właściciel ogłoszenia **chcę** je poprawić, oznaczyć jako sprzedane albo usunąć **aby** oferta była aktualna.
- **Trasa:** `/listing/:id/edit` (`editListingPath(id)` w `src/utils/paths.ts`), za `ProtectedRoute`, ładowana leniwie; nie-właściciel i nieistniejące ogłoszenie → ta sama strona „Nie znaleziono” (P4); ogłoszenia demonstracyjne (mock) nie są edytowalne.
- **Edycja:** `src/pages/EditListing.tsx` + `useUpdateListing` (pola i zdjęcia; kolejność z 4.3).
- **Sprzedane (D9):** `useToggleSold` – akcja dostępna tylko właścicielowi w szczegółach (i na stronie edycji – wg Makiet C); akcja odwracalna – „Przywróć do sprzedaży” (P6); Rules pozwalają właścicielowi zmieniać `isSold` w obie strony.
- **Usuwanie (D10):** `DeleteListingDialog` (`<dialog>`, fokus na „Anuluj”, Escape zamyka, nazwa z tytułu ogłoszenia; stany: potwierdzenie, w toku, błąd z ponowieniem) + `useDeleteListing` (4.3); po sukcesie przejście na `/profile` z komunikatem `role="status"` „Ogłoszenie zostało usunięte”.
- **PRODUCT DETAILS:** dla właściciela `OwnerActions` („Edytuj”, „Oznacz jako sprzedane”, „Usuń”) zamiast `BuyNowButton`/`ContactSellerButton`; `FavoriteButton` ukryty przy własnym ogłoszeniu (do potwierdzenia w makietach).
- **Pliki:** `src/routes.tsx`, `src/utils/paths.ts` (+ testy), `src/pages/EditListing.tsx` (+ test), `src/pages/ProductDetails.tsx` (+ test), `src/components/product-details/OwnerActions.tsx` (+ test), `src/components/listing-form/DeleteListingDialog.tsx` (+ test), `src/hooks/useUpdateListing.ts`, `useDeleteListing.ts`, `useToggleSold.ts` (+ testy).
- **Zależności:** #39.
- **Kryteria akceptacji:** właściciel edytuje wszystkie pola i zdjęcia; `updatedAt` się zmienia, `createdAt` i `userId` nie; usunięte zdjęcia znikają ze Storage po zapisie; stan „sprzedane” widoczny w szczegółach (istniejąca obsługa `isSold`); usunięcie kasuje dokument i folder zdjęć, a błąd na każdym kroku jest obsłużony wg 4.3; inny użytkownik i gość nie widzą akcji właściciela, a bezpośrednia próba zapisu kończy się odmową Rules; dialog obsługiwany z klawiatury.
- **Testy:** komponentowe (formularz z wartościami początkowymi, dialog i jego stany, akcje właściciela vs gość vs inny użytkownik); hooki (ścieżki błędów); integracyjne na emulatorze (update/sold/delete własnego i cudzego).
- **Ryzyka:** równoczesna edycja w dwóch kartach – ostatni zapis wygrywa (znane ograniczenie MVP).

### US-4.9 – Testy E2E, testy bezpieczeństwa i audyt Sprintu 4
**Jako** zespół **chcemy** automatycznie sprawdzonych przepływów i uprawnień **aby** bezpiecznie zamknąć Sprint 4.
- **E2E (Playwright, trzy emulatory):**
  1. Utworzenie ogłoszenia z 2 zdjęciami (poziome i pionowe) → szczegóły → weryfikacja dokumentu i plików w emulatorach (WebP, wymiary miniatur).
  2. Walidacja formularza (limity D4, Moda bez podkategorii, odrzucony plik HEIC i za duży).
  3. Edycja tytułu i kolejności zdjęć → usunięte zdjęcie znika ze Storage.
  4. Oznaczenie jako sprzedane → stan w szczegółach.
  5. Usunięcie po potwierdzeniu → brak dokumentu i folderu.
  6. Gość na `/listing/create` → logowanie → powrót do formularza.
  7. Inny użytkownik: brak akcji właściciela; `/listing/:id/edit` → „Nie znaleziono”.
  8. Rejestracja tworzy `/users/{uid}` bez e-maila.
  9. Mobile 375 px: tworzenie ogłoszenia i dialog usuwania.
- **Fixture'y:** `e2e/fixtures/listings.ts` – `ownListing` (tworzony przez SDK emulatora), sprzątanie wyłącznie własnych dokumentów i plików testu; `e2e/emulator.ts` – helpery Firestore/Storage z blokadą z US-4.1.
- **Bezpieczeństwo:** testy reguł z US-4.2 (`npm run test:rules`) w ramach zamknięcia sprintu; przegląd: brak e-maila w `/users`, brak EXIF w zapisanych zdjęciach, odrzucanie typów plików.
- **Audyt:** `docs/audits/sprint-4-audit.md` – responsywność 375/768/1440, klawiatura, kontrast nowych elementów, konsola, znane ograniczenia (osierocone pliki, brak ogłoszeń z Firestore w wyszukiwaniu, brak limitów nadużyć).
- **Zależności:** #40.
- **Kryteria akceptacji:** E2E zielone przy `workers: 1` i `--repeat-each=3`; testy Sprintów 1–3 zielone; `tsc -b`, ESLint, Vitest, testy reguł i build bez błędów; README zaktualizowane (JDK, emulatory, `test:rules`).
- **Ryzyka:** czas startu trzech emulatorów; znane opóźnienia połączeń lokalnych przy `--workers` > 1 na komputerze deweloperskim (audyt Sprintu 3, sekcja 4).

---

## 7. Rozstrzygnięte pytania (przyjęte 10.12.2026)

Wszystkie propozycje z kolumny „Rozstrzygnięcie” zostały przyjęte.

| # | Pytanie | Dotyczy | Rozstrzygnięcie |
|---|---|---|---|
| P1 | Akceptacja list rozmiarów z 3.1 | #32, #34, #38 | Listy z 3.1 |
| P2 | Gdy imię zostało utracone (nieudany zapis profilu i `updateProfile`, potem przeładowanie strony) – czy komunikat naprawy może zawierać jedno pole „Imię”? To dokończenie tworzenia profilu, nie jego edycja. | #32, #35 | Tak – jedno pole „Imię” w komunikacie naprawy |
| P3 | Zmiana typu `Listing.images` z `string[]` na `ListingImage[]` wymaga dostosowania `ProductCard`, `Gallery` i danych mock (mock: `thumbUrl = url`). Alternatywa: `images: string[]` + osobne pole metadanych (mniej zmian, dwa źródła prawdy). | #34 | `ListingImage[]`; karty używają miniatur 400×300 |
| P4 | Co widzi nie-właściciel na `/listing/:id/edit`? | #32, #40 | Strona „Nie znaleziono” (nie ujawnia istnienia ani właściciela) |
| P5 | Instalacja JDK – wykonuje użytkownik (instalacja systemowa), np. `winget install EclipseAdoptium.Temurin.21.JDK` | #33 | Użytkownik instaluje JDK przed startem #33 |
| P6 | Czy „Oznacz jako sprzedane” jest odwracalne („Przywróć do sprzedaży”)? | #32, #34, #40 | Tak – „Przywróć do sprzedaży” |

---

## 8. Rozbieżności dokumentacji i kodu

| # | Rozbieżność | Rozstrzygnięcie |
|---|---|---|
| 1 | Odczyt danych z Firestore: plan – Sprint 5; testy Sprintu 4 – weryfikacja ogłoszenia | D1: pojedyncze ogłoszenie w Sprincie 4, listy w Sprincie 5; scenariusz „Verify in MARKETPLACE” przechodzi do Sprintu 5 |
| 2 | E-mail w publicznym `/users` (Design Doc) vs `requirements.md` §7 i `PublicUser` | D6: bez e-maila |
| 3 | Trzy zestawy limitów walidacji | D4 |
| 4 | `subcategory` – w kodzie i `CLAUDE.md`, brak w schemacie i regułach Design Doc | Dodana w modelu i Rules (4.1) |
| 5 | `location` – w kodzie i mocku, brak w Design Doc | D6: opcjonalne, miasto/region |
| 6 | `images: string[]` vs miniatury i usuwanie plików | D5 + P3 |
| 7 | `avatarUrl` (kod) vs `avatar` (Design Doc) | Zostaje nazwa z kodu |
| 8 | `userService` (`updateProfile`, `uploadAvatar`) w Sprincie 4 i 5 | D7: Sprint 5 |
| 9 | „Oznacz jako sprzedane” – w wymaganiach, brak w planie | D9: Sprint 4 |
| 10 | Kryterium #26 „bez Javy” | D2: JDK od Sprintu 4 |
| 11 | Storage w Design Doc: `image_0.jpg`, `contentType image/.*`, 5 MB | D5: losowe nazwy, WebP/JPEG, < 2 MB po przetworzeniu (5 MB – limit pliku wejściowego) |
| 12 | Design Doc §16: „Sprint 4 – Search + Filters” | Nieaktualne; obowiązuje `implementation-plan.md` |
| 13 | `implementation-plan.md`: „5 slice'ów” (`user`, `search`), „11 tras” | Informacyjnie; Sprint 4 nie dodaje slice'ów (rozszerza `authSlice` i `listingsSlice`) |
| 14 | Plan: 4–6 Issues na sprint | Sprint 4: 10 Issues |

Dokumentów źródłowych nie zmieniam na etapie planowania. `docs/requirements.md` §4.3 (limity, rozmiary) zaktualizujemy w #34, a README i audyt – w #41.

---

## 9. Ryzyka przekrojowe

- **Walidacja serwerowa tylko w Rules** – limity w jednym miejscu (stałe), test reguły dla każdego ograniczenia.
- **Brak transakcji Firestore + Storage** – kolejność operacji i sprzątanie z 4.3; pełna gwarancja dopiero z Cloud Functions (po MVP).
- **Nadużycia** (liczba ogłoszeń, rozmiar całkowity) – bez Cloud Functions/App Check poza zakresem; do Sprintu 6.
- **Wydajność** – obróbka zdjęć na słabych telefonach (sekwencyjnie); SDK Firestore/Storage tylko w leniwie ładowanych stronach.
- **Środowisko** – JDK i trzy emulatory wydłużają start testów; brak CI (testy uruchamiane lokalnie).
- **Prywatność** – e-mail tylko w Firebase Auth; EXIF/GPS usuwane; `location` tylko ogólne.
