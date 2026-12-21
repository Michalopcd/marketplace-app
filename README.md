# NÓW Marketplace

Aplikacja marketplace do kupowania i sprzedawania przedmiotów, inspirowana Vinted, z własną identyfikacją wizualną. Zbudowana w React + TypeScript; uwierzytelnianie korzysta z Firebase Authentication.

**Zaimplementowane (Sprinty 1–3):**

- strona główna oraz Marketplace z wyszukiwaniem po nazwie, filtrami (kategoria, podkategoria Mody, cena, stan), sortowaniem i doładowywaniem kolejnych ogłoszeń;
- szczegóły produktu z galerią zdjęć oraz przyciskiem „Dodaj do ulubionych” (stan w Redux, bez osobnej listy ulubionych);
- rejestracja i logowanie (e-mail + hasło) z walidacją formularzy, sesja przywracana po odświeżeniu strony;
- chroniona strona „Moje konto” (`/profile`), menu konta w nagłówku i szufladzie mobilnej, wylogowanie;
- responsywny układ (mobile-first) i testy: Vitest + React Testing Library oraz Playwright E2E na Firebase Auth Emulator.

Ogłoszenia pochodzą na razie z danych demonstracyjnych (`src/data/`). Firestore, dodawanie i edycja ogłoszeń, upload zdjęć, edycja profilu oraz lista ulubionych są zaplanowane na kolejne sprinty – zob. [Project Roadmap](docs/roadmap.md).

## 📚 Project Documentation

- **[Project Roadmap](docs/roadmap.md)** ← Start here! Overview, sprint timeline, and MVP criteria
- **[Full Implementation Plan](docs/implementation-plan.md)** – Detailed 6-sprint plan with all tasks and acceptance criteria
- **[CLAUDE.md](CLAUDE.md)** – Project constraints, architecture standards, workflow

## 🛠️ Tech Stack

- **Frontend:** React 19.3 + TypeScript 6.0 + Vite 8.3
- **State:** Redux Toolkit
- **Styling:** Tailwind CSS
- **Routing:** React Router v7
- **Backend:** Firebase Authentication, Firestore i Cloud Storage (na emulatorach, D11)
- **Forms:** React Hook Form + Zod
- **Testing:** Vitest + React Testing Library + Playwright

## 🚀 Quick Start

```bash
npm install
npm run dev:local   # aplikacja + lokalne emulatory Firebase z trwałym zapisem danych
```

See [Project Roadmap](docs/roadmap.md) for detailed setup instructions (coming soon).

## 🔐 Firebase: konfiguracja lokalna i emulator

Logowanie i rejestracja korzystają z **Firebase Authentication** (e-mail + hasło). Cały kontakt z Firebase odbywa się w `src/services/` (`firebase.ts`, `authService.ts`); reszta aplikacji dostaje tylko obiekt `AuthUser`.

### Zalecane: `npm run dev:local` (Issue #63)

Jedno polecenie uruchamia emulatory Auth, Firestore i Storage oraz aplikację. Dane (konta, profile, ogłoszenia, zdjęcia) zostają między restartami.

**Wymagania:** Node.js i JDK 11+ (patrz niżej). Nie trzeba `.env.local` ani konta Firebase.

```powershell
npm run dev:local
```

Aplikacja: **http://127.0.0.1:5173/** (adres wypisuje Vite po starcie).

| | `npm run dev` | `npm run dev:local` | `npm run test:e2e` |
|---|---|---|---|
| Firebase | według `.env.local` | emulatory | emulatory |
| Projekt | Twój z `.env.local` | `demo-now-marketplace-local` | `demo-now-marketplace` |
| Auth / Firestore / Storage | – | 9098 / 8081 / 9198 | 9099 / 8080 / 9199 |
| Hub / logi emulatorów | – | 4401 / 4501 | 4400 / 4500 |
| Aplikacja | :5173 | 127.0.0.1:5173 | 127.0.0.1:5174 |
| Dane | – | `.emulator-data/`, trwałe | w pamięci, każdy test sprząta własne |

- **Uruchamianie:** `scripts/dev-local.mjs` (bez dodatkowych bibliotek) startuje `firebase emulators:start`, a gdy hub zgłosi gotowość Auth, Firestore i Storage – Vite w trybie `emulators`.
- **Konfiguracja:** `firebase.local.json` (te same `firestore.rules` i `storage.rules`, inne porty) i `.env.emulators` (w repozytorium, bez sekretów). Vite w trybie `emulators` stawia `.env.emulators` wyżej niż `.env.local`, a tryb emulatora pomija wszystkie `VITE_FIREBASE_*`, więc prawdziwy projekt z `.env.local` nie jest tu używany. Prefiks `demo-` w `VITE_EMULATOR_PROJECT_ID` jest wymagany: inny identyfikator aplikacja odrzuca przy starcie.
- **Izolacja od E2E:** inne porty, inny projekt i osobny katalog tymczasowy. Emulator Storage trzyma pliki w `<TEMP>/firebase/storage/blobs` i przy zatrzymaniu usuwa cały ten katalog, dlatego skrypt ustawia `TEMP`/`TMP`/`TMPDIR` na `.emulator-tmp/` dla siebie i wszystkich procesów potomnych. Oba środowiska mogą działać naraz, a helpery E2E (`e2e/emulator.ts`) przyjmują wyłącznie projekt `demo-now-marketplace` na portach 9099/8080/9199, więc testy nigdy nie zobaczą ani nie usuną danych developerskich.
- **Dane:** folder `.emulator-data/` w katalogu projektu. Pierwsze uruchomienie bez tego folderu startuje z pustą bazą; folder powstaje przy pierwszym zatrzymaniu. Przed każdym startem skrypt kopiuje `.emulator-data/` do `.emulator-backup/` (stan z poprzedniego zatrzymania) – tylko kompletny eksport, przez katalog pośredni i po porównaniu plików; poprzednia kopia jest usuwana dopiero, gdy nowa jest na miejscu (`scripts/emulatorData.mjs`, testy: `scripts/emulatorData.test.mjs`). `.emulator-data/`, `.emulator-tmp/`, `.emulator-backup/`, ich katalogi pośrednie (`.emulator-data.*`, `.emulator-backup.*`) i `firebase-export-*/` są w `.gitignore`.

**Bezpieczne zatrzymanie:** naciśnij **Ctrl+C raz** i poczekaj na komunikat `[dev:local] Stopped. It is now safe to close this window.` (zwykle 2–5 s). Na Windows PowerShell pokazuje znak zachęty wcześniej, bo `npm` kończy się od razu, a skrypt pracuje dalej – nie zamykaj okna przed tym komunikatem.

Na Windows Firebase CLI często nie może przenieść gotowego eksportu na miejsce `.emulator-data/` (`EPERM: operation not permitted, rename …`) – po usunięciu starego folderu. Skrypt to wykrywa: kopiuje eksport z `firebase-export-…` przez katalog pośredni do `.emulator-data/`, porównuje pliki i dopiero wtedy usuwa ten katalog tymczasowy (komunikat `copied it to .emulator-data/ instead`). Niekompletny `.emulator-data/` zostaje odłożony jako `.emulator-data.incomplete-…`, a przy błędzie kopiowania eksport zostaje w `firebase-export-…` (skrypt podaje ścieżkę i kończy się kodem 1).

Dane **nie zostaną zapisane**, jeśli:
- naciśniesz Ctrl+C drugi raz (natychmiastowe zatrzymanie bez eksportu),
- zamkniesz okno terminala lub zakończysz proces w Menedżerze zadań,
- emulator ulegnie awarii (np. `OutOfMemoryError` w `firestore-debug.log`).

W takim przypadku dane sprzed bieżącej sesji są w `.emulator-backup/`.

Zapisywany jest stan z chwili zatrzymania; zmiany od ostatniego zapisu przepadają tylko w powyższych przypadkach. Kopia zapasowa: skopiuj `.emulator-data/` przy zatrzymanym środowisku. Przywrócenie: przy zatrzymanym środowisku skopiuj zawartość `.emulator-backup/` (lub własnej kopii) do `.emulator-data/` i uruchom `npm run dev:local`. Pełny reset: usuń `.emulator-data/` przy zatrzymanym środowisku (dane przepadną bezpowrotnie).

**Typowe problemy:**
- *`Port 5173 is in use`* – działa inny `npm run dev`/`dev:local`; zamknij go (`--strictPort` nie pozwala Vite przejść na inny port, bo zmieniłby się adres aplikacji).
- *`Could not start ... port 9098/8081/9198/4401/4501/9151 taken`* – zostało poprzednie uruchomienie `dev:local`. Sprawdź proces: `Get-NetTCPConnection -LocalPort 8081 -State Listen` i zamknij go; nie zamykaj w ten sposób emulatorów E2E (9099/8080/9199).
- *Po restarcie aplikacja pokazuje „Zaloguj się”* – sesja z poprzedniego uruchomienia emulatora wygasa; konto zostaje, zaloguj się ponownie.
- *`Error: Process java is not found`* – zainstaluj JDK (patrz niżej).

### Przykładowe ogłoszenia: `npm run seed:local`

Dodaje do działającego `dev:local` 20 przykładowych ogłoszeń ze wszystkich kategorii (w tym sprzedane), 5 publicznych profili sprzedających i zdjęcia produktów z `public/images/listings`, wysyłane do emulatora Storage. Dane pochodzą z `src/data/mockListings.ts` i `mockUsers.ts`, więc nie zależą od zewnętrznych serwisów.

1. W pierwszym terminalu uruchom `npm run dev:local` i poczekaj, aż aplikacja wystartuje.
2. W drugim terminalu uruchom `npm run seed:local`. Skrypt wypisze, ile ogłoszeń dodał, a ile pominął.
3. Odśwież MARKETPLACE: ogłoszenia pojawią się od razu, a przy zatrzymaniu `dev:local` (Ctrl+C) zapiszą się w `.emulator-data/`.

- **Tylko świadomie:** seed nie uruchamia się sam, ani przy starcie `dev:local`, ani w testach.
- **Bez duplikatów:** dokumenty mają stałe identyfikatory `seed-…`. Ponowne uruchomienie pomija istniejące (komunikat „dodano 0”).
- **Twoje dane zostają:** skrypt tylko dodaje brakujące dokumenty `seed-…`, niczego nie nadpisuje ani nie usuwa.
- **Tylko lokalnie:** cel jest na stałe ustawiony na emulatory `dev:local` (projekt `demo-now-marketplace-local`, 127.0.0.1, porty 8081/9198/9098, hub 4401). Skrypt odmawia działania, gdy `dev:local` nie działa, i nigdy nie łączy się z prawdziwym Firebase ani z emulatorami E2E.
- **Sprzedający z seeda nie mają kont logowania:** ich ogłoszenia można przeglądać i dodawać do ulubionych, ale nie edytować.
- **Usunięcie seeda:** nie ma osobnej komendy. Najprościej przy zatrzymanym środowisku usunąć `.emulator-data/`, co kasuje jednak wszystkie dane lokalne, także Twoje.

Testy: `scripts/seedLocal.test.mjs`.

### Wariant A: emulatory uruchamiane ręcznie (współdzielone z E2E)

**Wymagania:** Java Development Kit (JDK) 11+ – wymagana przez emulatory Firestore i Storage. Zainstaluj np. `winget install EclipseAdoptium.Temurin.21.JDK` i sprawdź: `java -version`.

1. W pliku `.env.local` (nie trafia do repozytorium) ustaw:

   ```bash
   VITE_USE_AUTH_EMULATOR=true
   ```

2. W jednym terminalu uruchom emulatory, w drugim aplikację:

   ```bash
   npm run emulators   # Auth :9099, Firestore :8080, Storage :9199
   npm run dev
   ```

Emulatory uruchamiają Auth, Firestore i Storage (`--only auth,firestore,storage`, Emulator UI wyłączone). Używają projektu `demo-now-marketplace`: prefiks `demo-` gwarantuje, że nic nie trafia do prawdziwego projektu Firebase. Dane z emulatorów znikają po ich zatrzymaniu, a testy E2E używają tych samych emulatorów – do codziennej pracy wybierz `npm run dev:local`.

| Emulator | Port | Uwagi |
|---|---|---|
| Auth | 9099 | nie wymaga JDK |
| Firestore | 8080 | wymaga JDK |
| Storage | 9199 | wymaga JDK |

**Rozwiązywanie problemów:**
- *Port 8080 lub 9199 jest zajęty* – zwolnij port lub ustaw niestandardowy adres w `.env.local` (`VITE_FIRESTORE_EMULATOR_URL`, `VITE_STORAGE_EMULATOR_URL`).
- *`Error: Process java is not found`* – zainstaluj JDK i upewnij się, że `java` jest w `PATH`.
- *Firestore/Storage poza emulatorem* – te usługi są dostępne wyłącznie w trybie emulatora (D11). Aplikacja bez emulatora działa jak dotychczas (przeglądanie, logowanie).

### Wariant B: prawdziwy projekt Firebase

1. W [Firebase Console](https://console.firebase.google.com/) utwórz projekt i aplikację webową.
2. **Authentication → Sign-in method** → włącz dostawcę **Email/Password**.
3. Skopiuj `.env.example` do `.env.local` i uzupełnij wartości `VITE_FIREBASE_*` z **Project settings → General → Your apps**; ustaw `VITE_USE_AUTH_EMULATOR=false`.

Konfiguracja webowa Firebase nie jest sekretem, ale trzymamy ją wyłącznie w `.env.local` (`*.local` jest w `.gitignore`). Bez tej konfiguracji (i bez emulatora) serwis autoryzacji zgłasza błąd z listą brakujących zmiennych.

## 🧪 Testy

```bash
npm test               # Vitest (testy jednostkowe i komponentów)
npm run test:coverage  # Vitest z raportem pokrycia
npm run test:rules     # Security Rules i testy integracyjne na emulatorach Firestore i Storage
npm run test:e2e       # Playwright E2E na emulatorach Auth, Firestore i Storage
```

### Testy reguł i integracyjne (`npm run test:rules`)

**Wymagania:** JDK 11+ i działające emulatory (`npm run emulators` w osobnym terminalu).

- `tests/rules/` – Firestore i Storage Security Rules przez `@firebase/rules-unit-testing`. Każde uruchomienie używa osobnego projektu emulatora (`demo-now-marketplace-rules-…`), więc czyszczenie po testach nie dotyka danych aplikacji.
- `tests/integration/` – serwisy aplikacji (`listingsService`, `storageService`) na prawdziwych emulatorach: tworzenie z anulowaniem, edycja, status „sprzedane”, usuwanie ze zdjęciami i blokada dla innego użytkownika. Każdy test zakłada własne konta i usuwa tylko ich dane (`tests/integration/emulatorAdmin.ts`).

### Testy E2E (Playwright + emulatory Auth, Firestore i Storage)

**Wymagania:** Node.js, JDK 11+ (emulatory Firestore i Storage) i przeglądarka Playwright (`npx playwright install chromium`, jednorazowo).

`npm run test:e2e` sam uruchamia i zamyka dwa serwery (`playwright.config.ts` → `webServer`):

| Serwer | Adres | Uwagi |
|---|---|---|
| Firebase Emulators (`npm run emulators`) | Auth `:9099`, Firestore `:8080`, Storage `:9199` | projekt `demo-now-marketplace`; lokalnie użyje już działających emulatorów |
| Vite w trybie `e2e` | `http://127.0.0.1:5174` | czyta `.env.e2e`; zawsze osobny proces, nigdy Twój `npm run dev` z portu 5173 |

- **Brak produkcyjnego Firebase.** `.env.e2e` (w repozytorium, bez sekretów) włącza emulator; Vite stawia go wyżej niż `.env.local`, więc prawdziwe klucze z `.env.local` są w testach pomijane.
- **Izolacja danych.** Każdy test ma własne konto (`e2e/fixtures/auth.ts`): unikalny e-mail z numeru workera, skrótu id testu, powtórzenia, ponowienia i losowego sufiksu. Konta `registeredUser` są zakładane przez REST emulatora. Po teście fixture usuwa wyłącznie dane własnego konta (`deleteUserData` w `e2e/emulator.ts`): profil `/users/{uid}`, ogłoszenia z jego `userId`, pliki w `users/{uid}/` i samo konto. Testy nigdy nie czyszczą całej bazy ani całego bucketu, bo emulator może być współdzielony z innym przebiegiem; `e2e/global-setup.ts` tylko sprawdza połączenie. Każdy test ma osobny kontekst przeglądarki, więc sesja Firebase nie przechodzi między testami.
- **Zabezpieczenie.** Helpery z `e2e/emulator.ts` działają tylko dla adresów lokalnych (`127.0.0.1`/`localhost`), portów `9099`/`8080`/`9199`, projektu `demo-now-marketplace` i jego bucketu, a identyfikatory muszą być prostymi id (bez `/`, `..`, pustych wartości). Sprawdza to `e2e/emulator-guards.spec.ts`, także to, że sprzątanie jednego konta nie rusza danych innego konta o podobnym id.
- **Ogłoszenia (Sprint 4).** `e2e/listing-create.spec.ts` (dodawanie z 2 zdjęciami, walidacja, powrót po logowaniu), `listing-owner.spec.ts` (edycja i kolejność zdjęć, „sprzedane”, usuwanie, inny użytkownik) i `listing-mobile.spec.ts` (375 px). Zdjęcia testowe powstają w trakcie testu (canvas w przeglądarce, dopisany EXIF z GPS), bez plików binarnych w repozytorium. Testy sprawdzają pliki zapisane w emulatorze Storage: WebP, wymiary 1200×900 / 400×300 z zachowaniem proporcji i brak EXIF/GPS. `ownListing` (`e2e/fixtures/listings.ts`) zapisuje ogłoszenie przez SDK Firebase jako właściciel, więc działają prawdziwe Security Rules.
- **Sprint 5.** `realtime-listings.spec.ts` (listenery bez odświeżania, utrata połączenia), `search-filters*.spec.ts` (wyszukiwanie i filtry na danych Firestore), `profile.spec.ts` (profil, zdjęcie, „Moje ogłoszenia”), `favorites.spec.ts` (serce na kartach i w szczegółach, `/favorites`, gość), `sprint-5-flows.spec.ts` (edycja profilu → ulubione → `/favorites` → usunięcie; ogłoszenie dodane w drugim kontekście przeglądarki pojawia się na otwartym MARKETPLACE) i `sprint-5-a11y.spec.ts` (widoki Sprintu 5 przy 375, 768 i 1440 px, serce obsługiwane klawiaturą). Ulubione kont testowych usuwa to samo sprzątanie co ich ogłoszenia. Audyt: `docs/audits/sprint-5-audit.md`.
- **Projekty:** `desktop` (1440×900, wszystkie specy poza mobilnymi; `auth-a11y.spec.ts` i `sprint-5-a11y.spec.ts` sprawdzają dodatkowo 375, 768 i 1440 px) oraz `mobile` (375×812, pliki `*mobile.spec.ts`).

Przydatne warianty:

```bash
npx playwright test e2e/auth-flow.spec.ts         # jeden plik
npx playwright test --repeat-each=3               # z powtórzeniami (kontrola izolacji)
npx playwright show-report                        # raport HTML ostatniego przebiegu
```

**Problemy:**
- *Pojedyncze testy kończą się „Could not reach Cloud Firestore backend” albo przekroczeniem czasu* – na komputerze deweloperskim z Windows lokalne połączenia w trakcie przebiegu E2E co jakiś czas stoją przez ok. 10 s – dotyczy to emulatora Firestore, ale także serwera Vite (port 5174), więc nie da się tego przypisać samemu emulatorowi. Zapisy Firestore czekają wtedy na połączenie, a asercje kończą się przed nim. Przyczyna nie jest ustalona; zgłoszenie i pomiary: Issue #70, `docs/audits/sprint-4-audit.md` (sekcja 4) i `docs/audits/sprint-5-audit.md`. Nie zwiększamy w tym celu limitów czasu.
  - **Co wiadomo (Issue #70):**
    - problem występuje lokalnie na Windows, a w GitHub Actions (Linux) testy przechodzą;
    - przestój trwa ok. 10 s lub jego wielokrotność i dotyka wtedy każdego lokalnego połączenia, także między dwoma procesami Node niezwiązanymi z aplikacją;
    - połączenie zestawia się od razu, a stoją dopiero przesyłane dane; procesor i dysk są w tym czasie prawie bezczynne;
    - przestoje pojawiają się, gdy przeglądarka łączy się z emulatorem Firestore; po zablokowaniu tego ruchu nie występowały;
    - nasilenie zmienia się w czasie: ta sama konfiguracja dawała raz 0/10, a raz 10/10.
  - **Hipotezy (niepotwierdzone):** programy filtrujące ruch na tym komputerze (Avast, Npcap, ExpressVPN). Trzy serie 10/10 przeszły zarówno przy wyłączonej, jak i przy włączonej osłonie Avast Web Shield.
  - **Gdy problem wróci,** zanim uruchomisz kolejne serie E2E:
    1. Zatrzymaj E2E, `npm run dev` i `npm run dev:local`.
    2. Uruchom na ok. 60 s prosty pomiar: serwer i klient TCP w Node na `127.0.0.1`, który zapisuje każde połączenie dłuższe niż 1 s.
    3. Jeśli przestoje występują bez E2E, problem dotyczy systemu, a nie projektu. Wyłącz na chwilę jeden program filtrujący (np. Avast Web Shield) i sprawdź, czy przestoje ustały od razu. Potem włącz go z powrotem.
    4. Wynik dopisz do Issue #70.
- *Testy równoległe (`--workers` > 1) utykają na `page.goto`* – domyślnie suita działa na 1 workerze. Na komputerze deweloperskim z Windows pomiary pokazały, że przy kilku przeglądarkach naraz lokalne połączenia TCP (`127.0.0.1`) zatrzymują się w taktach ok. 10 s – także do serwera kontrolnego niezwiązanego z aplikacją – więc strony nie zdążają się załadować; dotyczy to również testów Sprintu 2. Pomiary nie wskazały błędu w aplikacji, Vite, emulatorze ani testach. Źródła opóźnień w systemie nie potwierdzono: na tym komputerze działają programy filtrujące ruch sieciowy (Avast, ExpressVPN), ale ich udziału nie zweryfikowano. Szczegóły: `docs/audits/sprint-3-audit.md`, sekcja 4. Izolację danych sprawdza wtedy `--repeat-each=3` na 1 workerze.
- *Port 5174 jest zajęty* – zostało poprzednie uruchomienie Vite w trybie `e2e`; zamknij je i uruchom testy ponownie.
- *Port 9099/8080/9199 jest zajęty przez inny proces niż emulator* – zwolnij port; działające emulatory `npm run emulators` są używane ponownie.
- TypeScript sprawdza testy E2E przez `tsconfig.e2e.json` (część `npm run build` / `tsc -b`).
