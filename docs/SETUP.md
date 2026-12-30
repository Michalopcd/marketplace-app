# Uruchomienie projektu

Instalacja, konfiguracja środowiska, emulatory, testy i typowe problemy. Opis projektu: [README](../README.md).

## Wymagania

| Narzędzie | Wersja | Do czego |
|---|---|---|
| Node.js | 24.15 lub nowszy z linii 24 (tej linii używa CI) | aplikacja, skrypty, testy |
| npm | instalowany z Node.js | zależności |
| JDK | 21 lub nowszy | emulatory Firestore i Storage |
| Chromium dla Playwright | instalowany poleceniem z sekcji [Testy E2E](#testy-e2e) | tylko testy E2E |

Sprawdzenie wersji:

```bash
node -v
java -version
```

JDK na Windows zainstalujesz poleceniem:

```powershell
winget install EclipseAdoptium.Temurin.21.JDK
```

Po instalacji otwórz nowy terminal, aby `java` było widoczne w `PATH`. Firebase CLI jest zależnością projektu, więc nie instaluj go globalnie.

## Instalacja

```bash
git clone https://github.com/Michalopcd/marketplace-app.git
cd marketplace-app
npm ci
```

`npm ci` instaluje dokładnie wersje z `package-lock.json`.

## Uruchomienie: `npm run dev:local`

```bash
npm run dev:local
```

Polecenie uruchamia emulatory Authentication, Firestore i Storage, a gdy są gotowe – aplikację pod adresem **http://127.0.0.1:5173/**. Nie wymaga `.env.local` ani konta Firebase. Pierwsze uruchomienie pobiera pliki emulatorów, więc potrzebuje internetu i trwa dłużej.

### Zatrzymanie i zapis danych

Naciśnij **Ctrl+C raz** i poczekaj na komunikat:

```text
[dev:local] Stopped. It is now safe to close this window.
```

PowerShell może pokazać znak zachęty wcześniej. Nie zamykaj wtedy okna: skrypt nadal zapisuje dane.

Zmiany z bieżącej sesji **przepadną**, jeśli naciśniesz Ctrl+C drugi raz, zamkniesz okno przed komunikatem albo emulator ulegnie awarii.

### Gdzie są dane

| Folder | Zawartość |
|---|---|
| `.emulator-data/` | Konta, profile, ogłoszenia i zdjęcia; powstaje przy pierwszym zatrzymaniu |
| `.emulator-backup/` | Kopia `.emulator-data/` zrobiona przed ostatnim startem |
| `.emulator-tmp/` | Pliki robocze emulatorów |

Wszystkie są w `.gitignore`. Poniższe czynności wykonuj tylko przy zatrzymanym środowisku:

- **Przywrócenie kopii:** zastąp zawartość `.emulator-data/` zawartością `.emulator-backup/`.
- **Pełny reset:** usuń `.emulator-data/`. Lokalne konta i ogłoszenia znikną.

### Przykładowe ogłoszenia: `npm run seed:local`

Przy działającym `dev:local` uruchom w drugim terminalu:

```bash
npm run seed:local
```

Skrypt dodaje 20 ogłoszeń ze zdjęciami i profile sprzedających. Można go uruchamiać wielokrotnie: pomija istniejące dokumenty, niczego nie nadpisuje i nie usuwa. Działa tylko z emulatorami `dev:local`.

Sprzedający z tych danych nie mają kont logowania. Aby dodawać i edytować ogłoszenia, zarejestruj własne konto w aplikacji; w emulatorze może to być dowolny adres e-mail o poprawnym formacie.

## Środowiska i porty

| | `npm run dev:local` | `npm run emulators` i testy | `npm run dev` |
|---|---|---|---|
| Konfiguracja aplikacji | `.env.emulators` | `.env.e2e` (tylko E2E) | `.env.local` |
| Konfiguracja emulatorów | `firebase.local.json` | `firebase.json` | – |
| Projekt Firebase | `demo-now-marketplace-local` | `demo-now-marketplace` | żaden albo `demo-now-marketplace` ([opis](#npm-run-dev-z-emulatorami-testowymi)) |
| Aplikacja | 127.0.0.1:5173 | 127.0.0.1:5174 (tylko E2E) | localhost:5173 |
| Auth | 9098 | 9099 | – |
| Firestore | 8081 | 8080 | – |
| Storage | 9198 | 9199 | – |
| Hub / logi emulatorów | 4401 / 4501 | domyślnie 4400 / 4500 | – |
| Dane | trwałe | w pamięci | – |

`dev:local` i emulatory testowe mogą działać jednocześnie. Testy nie widzą danych deweloperskich. Panel Emulator UI jest wyłączony w obu konfiguracjach.

## Zmienne środowiskowe

Do `dev:local` i testów **nie trzeba niczego konfigurować**. Szablon [`.env.example`](../.env.example) dotyczy produkcji.

Projekt ma trzy rozdzielone środowiska:

| Środowisko | Firebase | Skąd konfiguracja |
|---|---|---|
| Deweloperskie (`dev:local`, `dev`) | tylko emulatory | `.env.emulators` albo własny `.env.local` |
| Testowe (Vitest, reguły, Playwright) | tylko emulatory; testy jednostkowe nie łączą się z niczym | `vitest.env.ts`, `.env.e2e` |
| Produkcyjne (`build:production`) | prawdziwy projekt | własny `.env.production` |

Aplikacja otworzy prawdziwy projekt **tylko w buildzie produkcyjnym** z `VITE_FIREBASE_TARGET=production`. W każdym innym trybie i na każdym serwerze deweloperskim, także `vite --mode production`, zgłosi błąd, nawet gdy `.env.local` zawiera pełną konfigurację prawdziwego projektu.

| Zmienna | Znaczenie |
|---|---|
| `VITE_FIREBASE_TARGET` | `production` pozwala buildowi produkcyjnemu użyć prawdziwego projektu; w innych trybach nie działa |
| `VITE_USE_AUTH_EMULATOR` | `true` włącza **wszystkie trzy** emulatory i pomija wartości `VITE_FIREBASE_*` |
| `VITE_AUTH_EMULATOR_URL`, `VITE_FIRESTORE_EMULATOR_URL`, `VITE_STORAGE_EMULATOR_URL` | Opcjonalne adresy emulatorów, wyłącznie `http://localhost:<port>` lub `http://127.0.0.1:<port>`; domyślnie porty 9099, 8080 i 9199 |
| `VITE_EMULATOR_PROJECT_ID` | Opcjonalny projekt emulatora; musi zaczynać się od `demo-` |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_APP_ID` | Konfiguracja prawdziwego projektu; wszystkie wymagane na produkcji |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Opcjonalne pole tej konfiguracji |

Po zmianie pliku `.env*` uruchom Vite ponownie. Zasady przechowywania tych wartości: [SECURITY](SECURITY.md#sekrety-i-zmienne-środowiskowe).

### `npm run dev` z emulatorami testowymi

Samo `npm run dev` nie połączy się z żadnym Firebase: ogłoszenia się nie wczytają, a logowanie będzie niedostępne. Aby użyć emulatorów testowych, ustaw `VITE_USE_AUTH_EMULATOR=true` w `.env.local`, a potem uruchom w dwóch terminalach:

```bash
npm run emulators
```

```bash
npm run dev
```

Dane znikają po zatrzymaniu emulatorów. Do codziennej pracy wygodniejsze jest `dev:local`.

### Build i podgląd

`npm run build` nie wymaga konfiguracji i sprawdza, czy aplikacja się buduje. Bez `.env.production` wynik nie połączy się z prawdziwym projektem, więc `npm run preview` nie pokaże ogłoszeń.

Gdy `.env.production` istnieje, `npm run preview` otwiera **prawdziwą bazę**. Nie testuj na niej zapisu ani usuwania.

### Build produkcyjny

> Projekt produkcyjny nie został jeszcze wybrany ani wdrożony. Konfiguracja jest gotowa, a wdrożenie to dalszy etap [Issue #84](https://github.com/Michalopcd/marketplace-app/issues/84). Pełna instrukcja, od Firebase Console po smoke test: [DEPLOYMENT](DEPLOYMENT.md).

1. Utwórz plik i wpisz dane z Firebase Console:

   ```powershell
   Copy-Item .env.example .env.production
   ```

2. Zbuduj aplikację:

   ```bash
   npm run build:production
   ```

Polecenie najpierw sprawdza, czy Vite użyje dokładnie wartości z `.env.production`. Odmawia, gdy coś zmienia je lub uzupełnia: `.env.local`, inny plik `.env*`, zmienna powłoki albo znak `$` w wartości. Potem buduje `dist/`, a w `.firebase-production/` zapisuje reguły Firestore dla produkcyjnego bucketa i znacznik buildu. Niczego nie wdraża.

Pliki konfiguracji Firebase:

| Plik | Do czego |
|---|---|
| `firebase.json`, `firebase.local.json` | tylko emulatory; próba wdrożenia kończy się odmową |
| `firebase.production.json` | wdrożenie: Hosting, reguły i indeksy |
| `.firebaserc` | domyślny projekt `demo-now-marketplace`; produkcję zawsze podaje się jawnie w `--project` |

Przed każdym wdrożeniem `scripts/check-deploy.mjs` sprawdza, czy projekt zgadza się z `.env.production`, a reguły są aktualne. Znacznik buildu potwierdza, że `dist/` pochodzi z `build:production` i nic się od tego czasu nie zmieniło: ani `dist/`, ani kod, ani konfiguracja.

Hosting można sprawdzić lokalnie, bez chmury, pod adresem http://127.0.0.1:5175/:

```bash
npx firebase emulators:start --only hosting --project demo-now-marketplace --config firebase.production.json
```

Adresy aplikacji prowadzą do `index.html`, a brakujące pliki w `/assets/` i `/images/` dają błąd 404.

## Testy

| Polecenie | Zakres | Co musi działać |
|---|---|---|
| `npm run lint` | ESLint (bez katalogu `e2e/`) | nic |
| `npx tsc -b` | typy w aplikacji, konfiguracji i testach | nic |
| `npm test` | logika, hooki i komponenty (`src/`, `scripts/`) | nic |
| `npm run test:coverage` | jak wyżej, z progami pokrycia z `vite.config.ts`; raport w `coverage/` | nic |
| `npm run test:rules` | reguły (`tests/rules/`) i serwisy na emulatorach (`tests/integration/`) | `npm run emulators` |
| `npm run test:e2e` | scenariusze w przeglądarce (`e2e/`) | przeglądarki Playwright i JDK |
| `npm run test:e2e:build` | te same scenariusze na gotowym buildzie | jak wyżej |

### Testy reguł i integracyjne

W pierwszym terminalu:

```bash
npm run emulators
```

Gdy emulatory są gotowe, w drugim:

```bash
npm run test:rules
```

Możesz też użyć jednego polecenia, które uruchomi i zatrzyma emulatory; tak samo robi CI:

```bash
npx firebase emulators:exec --only auth,firestore,storage --project demo-now-marketplace "npm run test:rules"
```

### Testy E2E

Jednorazowo zainstaluj przeglądarki (na Linuksie dodaj `--with-deps`):

```bash
npx playwright install chromium firefox webkit
```

Potem uruchom testy:

```bash
npm run test:e2e
```

Playwright sam uruchamia emulatory i Vite na porcie 5174. Lokalnie korzysta z emulatorów testowych, jeśli już działają. Każdy test używa własnego konta i usuwa tylko jego dane.

Testy działają w trzech silnikach, każdy na dwóch ekranach (1440×900 i 375×812):

| Silnik | Projekty Playwright |
|---|---|
| Chromium | `desktop`, `mobile` |
| Firefox | `firefox-desktop`, `firefox-mobile` |
| WebKit (Safari) | `webkit-desktop`, `webkit-mobile` |

Na co dzień wystarczy Chromium. Pełne sprawdzenie uruchamiaj osobno dla każdego silnika, a przy `--repeat-each=3` także osobno dla każdego projektu. Po około 300 testach w jednym przebiegu emulatorowi Firestore może zabraknąć pamięci Javy, a przy bazie z 60 ogłoszeniami już po około 90; wtedy kolejne testy kończą się komunikatem `the client is offline`.

Podczas testów zamknij programy mocno obciążające procesor. Na zajętym komputerze testy przekraczają limit 5 s na reakcję strony.

Przydatne warianty:

```bash
npx playwright test --project=desktop --project=mobile
npx playwright test --project=firefox-desktop --project=firefox-mobile
npx playwright test --project=webkit-desktop --project=webkit-mobile
npx playwright test e2e/auth-flow.spec.ts --project=desktop --repeat-each=3
npx playwright show-report
```

#### Testy na zbudowanej aplikacji

Serwer deweloperski nie pokazuje błędów, które powoduje łączenie i podział plików albo konfiguracja Hostingu. Dlatego te same testy można uruchomić na gotowym buildzie:

```bash
npm run test:e2e:build -- --project=desktop --project=mobile
```

- Aplikacja jest budowana w trybie `e2e`, czyli dla emulatorów, do `.e2e-build/`. Folder `dist/` pozostaje bez zmian.
- Podaje ją lokalny emulator Hostingu z regułami adresów i nagłówkami z `firebase.production.json`, na porcie 5174. Używa też portów 4411 i 4511.
- Wybór silnika i pozostałe opcje są takie same jak w `test:e2e`.
- Testy, które wstrzymują, psują lub śledzą pobieranie kodu, biorą adresy plików z `e2e/appCode.ts`: na serwerze deweloperskim to pliki źródłowe, w buildzie pliki z `/assets/`. Oczekiwania są w obu wariantach takie same.

GitHub Actions uruchamia obecnie tylko wariant deweloperski. Wariant z buildem uruchom przed wdrożeniem.

### GitHub Actions

Workflow [`e2e.yml`](../.github/workflows/e2e.yml) działa dla pull requestów do `main` i po ręcznym uruchomieniu. Na Node.js 24 i JDK 21 uruchamia cztery równoległe zadania: `build` (`npm run build` i `check:start-js`: najwyżej 200 kB JavaScriptu gzip na starcie, bez Firestore), `rules-and-e2e` (`test:rules`, a potem E2E w Chromium, każdy test 3 razy), `e2e-firefox` i `e2e-webkit` (każdy test raz). Raporty Playwright są dostępne jako artefakty przez 14 dni.

Workflow **nie uruchamia** ESLint ani `npm test`. Przed oddaniem zmian uruchom je lokalnie.

## Typowe problemy

| Objaw | Rozwiązanie |
|---|---|
| `Process java is not found` albo komunikat o Javie starszej niż 21 | Zainstaluj JDK 21, otwórz nowy terminal i sprawdź `java -version` |
| `Port 5173 is in use` | Zamknij inne `npm run dev` lub `dev:local`; port jest stały |
| Zajęty port 9098, 8081, 9198, 4401, 4501 lub 9151 | Działa poprzednie `dev:local`. Znajdź proces poleceniem poniżej i zakończ go |
| Zajęty port 9099, 8080 lub 9199 | Port zajmuje inny program albo pozostałe emulatory testowe |
| Zajęty port 5174, 4411 lub 4511 | Pozostał Vite albo emulator Hostingu po przerwanych testach E2E; zamknij go |
| `Emulatory dev:local nie działają` przy `seed:local` | Uruchom najpierw `npm run dev:local` i poczekaj na adres aplikacji |
| Marketplace jest pusty | Nowa baza nie ma ogłoszeń; uruchom `npm run seed:local` |
| Po restarcie `dev:local` trzeba się zalogować | Sesja wygasa razem z emulatorem. Konto zostaje, zaloguj się ponownie |
| Przy `npm run dev` ogłoszenia się nie wczytują | Emulatory są wyłączone lub nie działają; użyj `npm run dev:local` |
| `The real Firebase project is available only in a production build` w konsoli | Celowa blokada w `npm run dev`; użyj `npm run dev:local` |
| `This build has no Firebase target` w konsoli | Zwykły build bez `.env.production`; to nie błąd aplikacji |
| `Odmowa: …` przy `build:production` lub wdrożeniu | Komunikat podaje, co poprawić w `.env.production` albo że trzeba zbudować ponownie |
| `EPERM … rename` przy zatrzymaniu na Windows | Skrypt sam kopiuje dane na miejsce. Jeśli zgłosi błąd, poda folder, w którym zostały |
| `WARNING: the export did not finish` | Przywróć dane z `.emulator-backup/` |

Proces zajmujący port na Windows, na przykład 8081:

```powershell
Get-NetTCPConnection -LocalPort 8081 -State Listen | Select-Object OwningProcess
```

### Niestabilne testy E2E na Windows

Pojedyncze testy mogą kończyć się komunikatem `Could not reach Cloud Firestore backend` lub przekroczeniem czasu. Na komputerze deweloperskim z Windows lokalne połączenia zatrzymywały się na około 10 sekund. Przyczyny nie ustalono, ale dotyczy ona systemu, a nie projektu: w czasie testów zatrzymują się także połączenia, w których nie bierze udziału ani aplikacja, ani przeglądarka. W GitHub Actions i w WSL na tym samym komputerze problem nie występuje.

- Nie zwiększaj liczby workerów; konfiguracja celowo używa jednego.
- Nie wydłużaj limitów czasu, aby ukryć problem.
- Zatrzymaj inne serwery projektu i uruchom ponownie sam nieudany test.
- Wiarygodny wynik całego zestawu da GitHub Actions albo kopia projektu w WSL (Node.js 24, Java 21), w systemie plików Linuksa.

Jeśli Firefox nie startuje (`browserType.launch: spawn UNKNOWN`), a w dzienniku zdarzeń Windows jest błąd `SideBySide` dotyczący `mozglue`, zainstaluj przeglądarki w innym folderze: ustaw zmienną `PLAYWRIGHT_BROWSERS_PATH` przed `npx playwright install` i przed testami.

Pomiary i diagnostyka: [Issue #70](https://github.com/Michalopcd/marketplace-app/issues/70), [audyt Sprintu 4](audits/sprint-4-audit.md), [audyt Sprintu 5](audits/sprint-5-audit.md) i [audyt Sprintu 6](audits/sprint-6-audit.md).
