# Audyt Sprintu 4 – ogłoszenia na Firestore i Storage, bezpieczeństwo, E2E

**Issue:** #41 · [Sprint 4] E2E & security tests, Sprint 4 audit
**Zakres:** dodawanie ogłoszenia (`/listing/create`), edycja (`/listing/:id/edit`), akcje właściciela w szczegółach (`/product/:id`: status „sprzedane”, usuwanie), publiczny profil `/users/{uid}`, Security Rules Firestore i Storage, sprzątanie danych testowych
**Narzędzia:** Playwright na emulatorach Auth, Firestore i Storage (`e2e/listing-create.spec.ts`, `listing-owner.spec.ts`, `listing-mobile.spec.ts`, `auth-flow.spec.ts`, `emulator-guards.spec.ts`), `npm run test:rules` (reguły i testy integracyjne), obliczenia kontrastu WCAG 2.2 z tokenów w `src/styles/globals.css`, sonda opóźnień emulatorów (sekcja 4)
**Środowisko:** wyłącznie lokalne emulatory projektu `demo-now-marketplace`; żadnych operacji na produkcyjnym Firebase.

**Zakres audytu:** sprawdzenia automatyczne i obliczenia kontrastu opisane poniżej oraz przegląd w przeglądarce (sekcja 1). Nie jest to pełny audyt zgodności z WCAG 2.2 (bez czytnika ekranu i bez ręcznego przeglądu wszystkich kryteriów).

## 1. Responsywność (375 / 768 / 1440 px)

| Kryterium | Jak sprawdzone | Wynik |
|---|---|---|
| Brak poziomego scrolla: formularz dodawania, szczegóły z kartą właściciela | `listing-mobile.spec.ts` (375 px, pomiar `scrollWidth`) | brak |
| Dialog usuwania na 375 px jako arkusz od dołu, na całą szerokość | `listing-mobile.spec.ts` (pomiar `boundingBox`) | tak |
| Przyciski kafelków zdjęć ≥ 44 × 44 px | `listing-mobile.spec.ts` | tak |
| Pełne przepływy na 1440 px (tworzenie, edycja, status, usuwanie) | `listing-create.spec.ts`, `listing-owner.spec.ts` | działają |
| 768 px: formularz dodawania, strona edycji, szczegóły z kartą właściciela, dialog usuwania | przegląd w przeglądarce (Vite w trybie `e2e` na emulatorach, 15.12.2026) | brak poziomego scrolla; dialog na środku ekranu, fokus na „Anuluj”, Escape zamyka i oddaje fokus „Usuń ogłoszenie”; puste wysłanie formularza pokazuje 6 komunikatów i ustawia fokus na „Tytuł” |
| Błędy w konsoli i nieobsłużone wyjątki | fixture `consoleErrors` w każdym teście ogłoszeń | brak, poza ostrzeżeniami Firestore opisanymi w sekcji 4 |

## 2. Klawiatura, fokus i ARIA

| Kryterium | Wynik |
|---|---|
| Wysłanie pustego formularza: komunikat zbiorczy w `role="alert"`, komunikaty przy polach, fokus na pierwszym błędnym polu | tak – **po poprawce w #41** (sekcja 6, punkt 1) |
| Pola z błędem: `aria-invalid`, `aria-describedby` z komunikatem | tak (`ListingForm.test.tsx`, E2E) |
| Przełącznik „Oznacz jako sprzedane” / „Przywróć do sprzedaży” z klawiatury (Enter); fokus zostaje na przycisku po zmianie | tak (`listing-owner.spec.ts`) |
| Dialog usuwania: nazwa „Usunąć ogłoszenie?”, opis z tytułem, Escape zamyka bez usuwania i oddaje fokus przyciskowi | tak (`listing-owner.spec.ts`) |
| Komunikat „Ogłoszenie zostało usunięte” odczytywany przez czytniki ekranu | **poprawione w #41**: pusty region `role="status"` jest na stronie od początku, a tekst trafia do niego po zmianie wpisu historii (wcześniej region pojawiał się razem z tekstem i mógł nie zostać odczytany) |
| Pasek postępu publikacji i zapisu: `role="progressbar"` z `aria-valuemin/max/now` | tak (testy komponentów #39/#40) |

## 3. Kontrast nowych elementów (WCAG 2.2, 1.4.3 i 1.4.11)

| Para kolorów | Gdzie | Kontrast | Wymóg | Wynik |
|---|---|---|---|---|
| `forest` na `mint` | nagłówek karty „To Twoje ogłoszenie” | 8,89 | 4,5 | ✅ |
| `muted` na `mint` | notka pod nagłówkiem karty | 4,56 | 4,5 | ✅ (blisko progu) |
| `danger` na `white` | przycisk „Usuń ogłoszenie”, komunikaty walidacji | 6,16 | 4,5 | ✅ |
| `white` na `danger` | przycisk „Usuń na stałe” | 6,16 | 4,5 | ✅ |
| `ink` na `danger/8` | alerty błędów formularza | 14,16 | 4,5 | ✅ |
| `danger` na `danger/10` | kafelek odrzuconego zdjęcia | 5,31 | 4,5 | ✅ |
| `white` na `ink/80` (nad zdjęciem) | etykieta „Sprzedane” | ≥ 8,28 | 4,5 | ✅ |
| `field` na `white` | ramka pól formularza (token zmieniony w #38) | 3,72 | 3 | ✅ – usterka 1,38 : 1 z audytu Sprintu 3 rozwiązana |
| `forest` na `sage` | wypełnienie paska postępu na torze | 7,88 | 3 | ✅ |
| `focus` na `white` | obrys fokusu | 4,40 | 3 | ✅ |
| `muted` na `surface` | wyłączone pola w trakcie zapisu | 4,37 | – | zwolnione (nieaktywne kontrolki, 1.4.3) |

Tor paska postępu (`sage` na `white`, 1,26 : 1) nie przenosi informacji: postęp podaje wypełnienie (7,88 : 1) i tekst „Zapisywanie zmian: N%”.

## 4. Izolacja testów i stabilność środowiska

### Izolacja danych (P4)

- Każdy test ma własne konto; po teście `uniqueUser` usuwa wyłącznie dane tego konta: profil `/users/{uid}`, ogłoszenia z jego `userId`, pliki w `users/{uid}/` i konto (`deleteUserData` w `e2e/emulator.ts`). Wcześniej usuwane było tylko konto, więc każdy przebieg zostawiał 8–9 profili. Samo rozszerzenie sprzątania nie wystarczyło: strona testu była jeszcze otwarta z ważnym tokenem, więc po usunięciu profilu mechanizm naprawy z #35 tworzył go ponownie (z tego okresu zostało w emulatorze 11 profili „Anna Testowa” bez kont; nie usuwałem ich). Teraz fixture najpierw zamyka strony testu (`closePages`), a dopiero potem usuwa dane. Sprawdzone: 36 testów z logowaniem (`--repeat-each=2`) – liczba profili przed i po przebiegu taka sama (12).
- Helpery odmawiają pracy poza emulatorem (host, port, projekt, bucket) i dla identyfikatorów, które mogłyby poszerzyć ścieżkę lub prefiks (`''`, `..`, `/`, `*`). Prefiks plików kończy się `/`, więc sprzątanie konta `abc` nie dotyka konta `abcx`.
- `e2e/emulator-guards.spec.ts` (4 testy) sprawdza te blokady, brak jakiegokolwiek żądania przy niebezpiecznym id oraz to, że sprzątanie jednego konta zostawia dane drugiego konta i konta o podobnym id.
- Brak globalnego czyszczenia Firestore i Storage w E2E i testach integracyjnych. Testy reguł używają osobnego projektu emulatora na każde uruchomienie.

### Wyniki przebiegów

Przebiegi z 15.12.2026, emulatory uruchomione przez `npm run emulators`:

| Przebieg | Wynik |
|---|---|
| `tsc -b`, ESLint, `vite build` | bez błędów |
| Vitest | 1261/1261 (83 pliki) |
| `npm run test:rules` (reguły + integracja) | 134/134 w drugim z trzech uruchomień; w pozostałych dwóch po 1 błędzie w `ownerActions.integration.test.ts` (raz `storage/unauthorized` przy przygotowaniu danych); przyczyna: wyścig przy przeładowaniu reguł Storage, opis poniżej |
| `npx playwright test --workers=1` | 37/41 – nie przeszły 4 pierwsze testy przebiegu, wszystkie z niezmienionego `auth-a11y.spec.ts` (przekroczenie czasu `page.goto` zaraz po starcie serwerów); wszystkie nowe testy ogłoszeń i helperów przeszły |
| `npx playwright test --workers=1 --repeat-each=3` | 122/123 – nie przeszło 1 z 3 powtórzeń `listing-mobile.spec.ts`: ogłoszenie utworzone i usunięte, brak plików, ale asercja konsoli zgłosiła „Could not reach Cloud Firestore backend” |
| Nowe scenariusze osobno | każdy z 9 scenariuszy US-4.9 przeszedł; pojedyncze niepowodzenia testów właściciela zbiegały się z przestojami opisanymi poniżej (ślady Playwright) |

**Kryterium „E2E zielone przy `workers: 1` i `--repeat-each=3`” nie zostało spełnione w 100%** – z przyczyny środowiskowej opisanej niżej, nie przez błąd funkcjonalny. Asercji nie usuwano i limitów czasu nie zwiększano.

**Powtórka po restarcie komputera (15.12.2026, emulatory uruchomione od zera):**

| Przebieg | Wynik |
|---|---|
| `npm run test:rules` | **134/134** za pierwszym razem |
| `npx playwright test --workers=1` | **40/41** – nie przeszedł tylko pierwszy test przebiegu (`auth-a11y`, 375 px): `page.goto` nie doczekał się zdarzenia `load` w limicie 60 s |
| `npx playwright test --workers=1 --repeat-each=3` | **121/123** – w 2 z 3 powtórzeń `listing-mobile.spec.ts` zawisło logowanie (`page.goto('/auth/login')` w `fixtures/auth.ts`, limit 60 s). Ten sam test przeszedł w trzecim powtórzeniu |
| Sonda opóźnień (tylko odczyt) | 77 przestojów emulatorów ok. 10 s, w tym 7 po ok. 20 s; przestoje po 20 s zbiegają się z oknem obu niepowodzeń `listing-mobile` |
| Sprzątanie danych | migawka przed i po: konto kontrolne z ogłoszeniem i 4 plikami nietknięte; 0 nadmiarowych dokumentów, plików i kont po 298 testach (również po niepowodzeniach) |

Restart nie usunął przestojów, więc ich przyczyna leży w środowisku sieciowym tego komputera (pętla zwrotna 127.0.0.1), nie w stanie systemu po długiej pracy. Wszystkie niepowodzenia to przekroczenia czasu w nawigacji lub połączeniu z emulatorem, żadne nie dotyczy asercji funkcjonalnej.

### Przestoje emulatorów na komputerze deweloperskim

Część testów kończy się przekroczeniem czasu (`page.goto` 60 s, oczekiwanie na zapis 5 s) albo komunikatem w konsoli `@firebase/firestore: Could not reach Cloud Firestore backend. Backend didn't respond within 10 seconds`. Diagnoza z 15.12.2026:

1. **Ślady Playwright** nieudanych testów: w tej samej chwili trzy pobrania zdjęć ze Storage, kanał nasłuchu i kanał zapisu Firestore czekały ok. 10 s, a wszystkie skończyły się jednocześnie. Emulator Firestore nie zarejestrował w tym czasie żadnego żądania. Klient Firestore przechodzi wtedy w tryb offline i trzyma zapis w kolejce, więc test widzi „Oznaczanie jako sprzedane…” albo „Zapisywanie zmian: 80%” dłużej niż 5 s.
2. **Sonda niezależna od aplikacji** (osobny proces Node, co 200 ms odczyt z emulatora Firestore i listy plików ze Storage, bez zapisów): w trakcie przebiegów E2E większość jej żądań trwała ok. 10 s lub 20 s; w Storage kończyły się zerwaniem połączenia (`ECONNRESET`, `UND_ERR_SOCKET`). Przy pełnym przebiegu z jednym workerem: 46 takich przestojów w 7 minut.
3. **Bez przebiegu E2E** ta sama sonda przez 60 s nie zanotowała żadnego przestoju; sam serwer Vite (bez przeglądarki) również ich nie wywołuje.
4. **Komputer się nie zawiesza:** próbki co ok. 2 s w czasie przestojów pokazywały CPU 5–15% i ok. 4,4 GB wolnej pamięci, a sam próbnik działał bez przerw.
5. Przestoje dotyczą też niezmienionych testów Sprintu 3 (`auth-a11y.spec.ts`), które przy #40 przechodziły w całości. Strona logowania czeka na emulator Auth, który działa w tym samym procesie co Storage.
6. Ten sam takt 10 s opisano w audycie Sprintu 3 (sekcja 4) – wtedy przy kilku workerach, także dla zwykłego serwera Node niezwiązanego z aplikacją. Na komputerze nadal działają sterowniki Avast filtrujące ruch (m.in. `aswStm`, `aswRdr`, `aswNetHub`) i usługa ExpressVPN; ich udziału nie potwierdzono, bo wymagałoby to przebiegu z wyłączonymi programami ochrony – decyzja należy do właściciela komputera.

Wniosek: przyczyna leży w lokalnych połączeniach z emulatorami na tym komputerze w trakcie przebiegu E2E, a nie w kodzie aplikacji ani testów; dokładnego źródła nie ustalono. Nie zwiększano limitów czasu i nie usuwano asercji. Testy ogłoszeń przeszły w przebiegach, w których przestój nie trafił w chwilę zapisu.

**Niestabilność `npm run test:rules` – przyczyna ustalona w #50:** w dwóch z trzech uruchomień przed restartem padł po jednym teście w `ownerActions.integration.test.ts`, raz z `storage/unauthorized` przy przygotowaniu danych. Wcześniejsza hipoteza (ponowienie przesyłania po zerwanym połączeniu traktowane przez reguły jako nadpisanie) się nie potwierdziła. Rzeczywista przyczyna: emulator Storage ma jeden zestaw reguł, a `initializeTestEnvironment` w `tests/rules/storage.test.ts` go podmienia. Do czasu skompilowania nowych reguł emulator odrzuca każde żądanie do Storage – z SDK jako `storage/unauthorized`, przez REST jako 403 „Storage Emulator has no loaded ruleset” (także żądania administracyjne). Vitest uruchamiał pliki testów równolegle, więc testy integracyjne trafiały w to okno. Potwierdzenie: kod `firebase-tools` (`replaceRules`), ostrzeżenie „no Storage ruleset is currently loaded” w logu emulatora, a z plikami uruchamianymi po kolei 134/134 bez ostrzeżenia. Poprawka `fileParallelism: false` w `vitest.rules.config.ts` jest na branchu #50 (nie w #41): `npm run test:rules` na świeżych emulatorach 3 razy z rzędu 134/134. Do scalenia #50 testy reguł na tym branchu mogą nadal sporadycznie zgłaszać ten błąd. Wyścig dotyczy wyłącznie testów – aplikacja nie zmienia reguł Storage.

## 5. Bezpieczeństwo i znane ograniczenia

| Obszar | Stan | Dowód |
|---|---|---|
| Uprawnienia właściciela (edycja, status, usuwanie, pliki) | tylko właściciel; zapis bezpośrednio do Firestore/Storage z pominięciem aplikacji odrzucany | `tests/rules/*` (98), `ownerActions.integration.test.ts`, E2E scenariusz 7 |
| Brak e-maila w `/users/{uid}` | dokument ma dokładnie `name`, `avatarUrl`, `bio`, `createdAt`, `updatedAt` | reguły (`hasOnly`), E2E scenariusz 8 |
| EXIF i GPS w zdjęciach | usuwane: zapisane pliki to WebP bez bloków `EXIF`/`XMP` i bez znacznika testowego, mimo że plik źródłowy miał EXIF z GPS | E2E scenariusz 1 (sprawdza pliki w emulatorze Storage) |
| Typy i rozmiary plików | HEIC i plik > 5 MB odrzucane w przeglądarce; Storage przyjmuje tylko `image/webp`/`image/jpeg` < 2 MB z pasującym rozszerzeniem | E2E scenariusz 2, `tests/rules/storage.test.ts` |
| Osierocone pliki | **ograniczenie.** Pliki zostają w Storage po zamknięciu karty w trakcie przesyłania, po nieudanym sprzątaniu po błędzie zapisu i po częściowym usunięciu ogłoszenia (P2 z #40: dokument usunięty, pliki nie – sukces z wpisem w konsoli). Nic ich później nie usuwa: Cloud Functions wymagają płatnego planu Blaze. Darmowa propozycja na przyszłość: przy logowaniu właściciel listuje `users/{uid}/listings/` (reguły przewidują listowanie tylko przez właściciela; działanie `listAll` trzeba najpierw potwierdzić, zob. decyzje #36) i usuwa foldery bez dokumentu ogłoszenia. | analiza kodu, decyzje #36/#40 |
| `DeleteListingOutcome.filesLeft` | używane tylko w testach; po częściowym usunięciu informacja trafia do konsoli, nie do interfejsu (zgodnie z P2) | przegląd #40 |
| Ponowienie przesyłania po zerwanym połączeniu | **możliwe ograniczenie, niezaobserwowane** (błąd w testach miał inną przyczynę – sekcja 4). Jeśli pierwsza próba zapisała plik, ponowienie jest odrzucane jako nadpisanie i użytkownik widzi „Brak uprawnień do tej operacji”. Publikacja kończy się błędem z możliwością ponowienia, a przesłane pliki są sprzątane. Propozycja: przy `storage/unauthorized` sprawdzić, czy plik już istnieje, i traktować to jako sukces. | sekcja 4 |
| Brak sieci | **ograniczenie (P2 z #41).** Zapisy Firestore czekają na potwierdzenie serwera bez limitu czasu: dialog usuwania zostaje na „Usuwanie…” i nie da się go zamknąć, a zapis edycji i zmiana statusu pokazują ładowanie. Propozycja: po ok. 15 s bez potwierdzenia pokazać komunikat „Brak połączenia – zmiana zostanie zapisana po jego odzyskaniu” i odblokować dialog; ewentualnie `waitForPendingWrites` z limitem czasu w warstwie serwisu. Mechanizmu zapisu nie zmieniano. | analiza kodu |
| Limity nadużyć | brak limitu liczby ogłoszeń i częstotliwości przesyłania | – |
| Wyszukiwanie | HOME i MARKETPLACE pokazują dane demonstracyjne; ogłoszenia z Firestore widać tylko w szczegółach (Sprint 5, D1) | – |

## 6. Wnioski

1. **Naprawiony błąd z #38, wykryty przez E2E:** po wysłaniu niepoprawnego formularza ogłoszenia pojawiał się tylko komunikat zbiorczy, bez komunikatów przy polach i bez `aria-invalid`. Przyczyna: `useListingForm` czytał `form.formState.errors`, a React Compiler zapamiętywał ten odczyt dla niezmiennego obiektu `form`. Poprawka: `useFormState({ control })`, test regresyjny w `ListingForm.test.tsx`. Formularze logowania i rejestracji mają podobny odczyt, ale ich walidację pól sprawdzają przechodzące testy E2E – bez zmian.
2. **Komunikat podkategorii Mody** („Wybierz podkategorię dla Mody.”) pojawia się dopiero, gdy pozostałe pola są poprawne – reguła Zod obejmuje cały obiekt. Nie blokuje to publikacji niepoprawnych danych; do rozważenia przy kolejnych zmianach formularza.
3. **Drobne poprawki z przeglądu #40 wykonane:** usunięte nieużywane teksty `markedSold`/`markedAvailable`, wcięcie w `ProductDetails.tsx`, region `role="status"` dla „Ogłoszenie zostało usunięte”, komunikat o zdjęciach zmienionych w innej karcie z prośbą o odświeżenie strony.
4. **Niewykonane świadomie:** nadtytuł „Twoje ogłoszenie” na stronie edycji (wymaga zmiany `ListingForm`, który rysuje nagłówek) oraz `filesLeft` – opisane w sekcji 5.
5. **Stabilność E2E na tym komputerze** zależy od przestojów opisanych w sekcji 4. Kryterium „wszystkie testy zielone przy `--repeat-each=3`” – zob. wyniki w sekcji 4.
6. **Sprzątanie danych E2E naprawione** – fixture'y zamykają strony testu przed usunięciem danych, więc mechanizm naprawy profilu z #35 nie odtwarza już usuniętych profili (sekcja 2).
7. **Gotowość Sprintu 4:** funkcjonalnie wszystkie 9 scenariuszy US-4.9 przechodzi, reguły (134/134) i testy jednostkowe są zielone, a testy sprzątają wyłącznie własne dane. Formalne kryterium „E2E zielone przy `--repeat-each=3`” nie zostało spełnione ani przed restartem (122/123), ani po nim (121/123) – z powodu przestojów pętli zwrotnej na tym komputerze. Kryterium pozostaje niespełnione do czasu zielonego przebiegu w GitHub Actions (#50: workflow `.github/workflows/e2e.yml` z `--workers=1 --repeat-each=3` oraz poprawka niestabilności `npm run test:rules`).
