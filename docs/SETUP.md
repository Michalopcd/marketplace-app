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
| Projekt Firebase | `demo-now-marketplace-local` | `demo-now-marketplace` | według `.env.local` |
| Aplikacja | 127.0.0.1:5173 | 127.0.0.1:5174 (tylko E2E) | localhost:5173 |
| Auth | 9098 | 9099 | – |
| Firestore | 8081 | 8080 | – |
| Storage | 9198 | 9199 | – |
| Hub / logi emulatorów | 4401 / 4501 | domyślnie 4400 / 4500 | – |
| Dane | trwałe | w pamięci | – |

`dev:local` i emulatory testowe mogą działać jednocześnie. Testy nie widzą danych deweloperskich. Panel Emulator UI jest wyłączony w obu konfiguracjach.

## Zmienne środowiskowe

Do `dev:local` i testów **nie trzeba niczego konfigurować**. Własny plik `.env.local` jest potrzebny tylko dla `npm run dev`. Utwórz go z szablonu:

```powershell
Copy-Item .env.example .env.local
```

| Zmienna | Znaczenie |
|---|---|
| `VITE_USE_AUTH_EMULATOR` | `true` włącza **wszystkie trzy** emulatory i pomija wartości `VITE_FIREBASE_*` |
| `VITE_AUTH_EMULATOR_URL`, `VITE_FIRESTORE_EMULATOR_URL`, `VITE_STORAGE_EMULATOR_URL` | Opcjonalne adresy emulatorów, wyłącznie `http://localhost:<port>` lub `http://127.0.0.1:<port>`; domyślnie porty 9099, 8080 i 9199 |
| `VITE_EMULATOR_PROJECT_ID` | Opcjonalny projekt emulatora; musi zaczynać się od `demo-` |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Konfiguracja prawdziwego projektu; wymagane, gdy emulatory są wyłączone |
| `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID` | Opcjonalne pola tej konfiguracji |

Po zmianie pliku `.env*` uruchom Vite ponownie. Zasady przechowywania tych wartości: [SECURITY](SECURITY.md#sekrety-i-zmienne-środowiskowe).

### `npm run dev` z emulatorami testowymi

Ustaw `VITE_USE_AUTH_EMULATOR=true` w `.env.local`, a potem uruchom w dwóch terminalach:

```bash
npm run emulators
```

```bash
npm run dev
```

Dane znikają po zatrzymaniu emulatorów. Do codziennej pracy wygodniejsze jest `dev:local`.

### Build i podgląd

`npm run build` nie wymaga konfiguracji, ale wbudowuje do plików wartości z `.env.local`. Dlatego `npm run preview` działa tak jak `npm run dev`: bez emulatorów nie pokaże ogłoszeń. Po zmianie zmiennych zbuduj aplikację ponownie.

### Prawdziwy projekt Firebase

Przy `VITE_USE_AUTH_EMULATOR=false` działa obecnie **tylko Firebase Authentication**. Firestore i Storage są w kodzie dostępne wyłącznie w trybie emulatora, więc ogłoszenia się nie wczytają, a zapisywanie ogłoszeń, profilu i ulubionych nie będzie możliwe.

Pełne połączenie z chmurą i Firebase Hosting to przyszły etap: [Issue #84](https://github.com/Michalopcd/marketplace-app/issues/84).

## Testy

| Polecenie | Zakres | Co musi działać |
|---|---|---|
| `npm run lint` | ESLint (bez katalogu `e2e/`) | nic |
| `npx tsc -b` | typy w aplikacji, konfiguracji i testach | nic |
| `npm test` | logika, hooki i komponenty (`src/`, `scripts/`) | nic |
| `npm run test:coverage` | jak wyżej, z progami pokrycia z `vite.config.ts`; raport w `coverage/` | nic |
| `npm run test:rules` | reguły (`tests/rules/`) i serwisy na emulatorach (`tests/integration/`) | `npm run emulators` |
| `npm run test:e2e` | scenariusze w przeglądarce (`e2e/`) | Chromium dla Playwright i JDK |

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

### GitHub Actions

Workflow [`e2e.yml`](../.github/workflows/e2e.yml) działa dla pull requestów do `main` i po ręcznym uruchomieniu. Na Node.js 24 i JDK 21 uruchamia trzy równoległe zadania: `rules-and-e2e` (`test:rules`, a potem E2E w Chromium, każdy test 3 razy), `e2e-firefox` i `e2e-webkit` (każdy test raz). Raporty Playwright są dostępne jako artefakty przez 14 dni.

Workflow **nie uruchamia** ESLint, `npm test` ani `npm run build`. Przed oddaniem zmian uruchom je lokalnie.

## Typowe problemy

| Objaw | Rozwiązanie |
|---|---|
| `Process java is not found` albo komunikat o Javie starszej niż 21 | Zainstaluj JDK 21, otwórz nowy terminal i sprawdź `java -version` |
| `Port 5173 is in use` | Zamknij inne `npm run dev` lub `dev:local`; port jest stały |
| Zajęty port 9098, 8081, 9198, 4401, 4501 lub 9151 | Działa poprzednie `dev:local`. Znajdź proces poleceniem poniżej i zakończ go |
| Zajęty port 9099, 8080 lub 9199 | Port zajmuje inny program albo pozostałe emulatory testowe |
| Zajęty port 5174 | Pozostał Vite po przerwanych testach E2E; zamknij go |
| `Emulatory dev:local nie działają` przy `seed:local` | Uruchom najpierw `npm run dev:local` i poczekaj na adres aplikacji |
| Marketplace jest pusty | Nowa baza nie ma ogłoszeń; uruchom `npm run seed:local` |
| Po restarcie `dev:local` trzeba się zalogować | Sesja wygasa razem z emulatorem. Konto zostaje, zaloguj się ponownie |
| Przy `npm run dev` ogłoszenia się nie wczytują | Emulatory są wyłączone lub nie działają; użyj `npm run dev:local` |
| `Missing Firebase configuration` w konsoli | Uzupełnij `.env.local` albo użyj `npm run dev:local` |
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
