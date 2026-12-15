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
npm run dev
```

See [Project Roadmap](docs/roadmap.md) for detailed setup instructions (coming soon).

## 🔐 Firebase: konfiguracja lokalna i emulator

Logowanie i rejestracja korzystają z **Firebase Authentication** (e-mail + hasło). Cały kontakt z Firebase odbywa się w `src/services/` (`firebase.ts`, `authService.ts`); reszta aplikacji dostaje tylko obiekt `AuthUser`.

### Wariant A: lokalne emulatory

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

Emulatory uruchamiają Auth, Firestore i Storage (`--only auth,firestore,storage`, Emulator UI wyłączone). Używają projektu `demo-now-marketplace`: prefiks `demo-` gwarantuje, że nic nie trafia do prawdziwego projektu Firebase. Dane z emulatorów znikają po ich zatrzymaniu.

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
- **Projekty:** `desktop` (1440×900, wszystkie specy poza mobilnymi; `auth-a11y.spec.ts` sprawdza dodatkowo 375, 768 i 1440 px) oraz `mobile` (375×812, pliki `*mobile.spec.ts`).

Przydatne warianty:

```bash
npx playwright test e2e/auth-flow.spec.ts         # jeden plik
npx playwright test --repeat-each=3               # z powtórzeniami (kontrola izolacji)
npx playwright show-report                        # raport HTML ostatniego przebiegu
```

**Problemy:**
- *Pojedyncze testy kończą się „Could not reach Cloud Firestore backend” albo przekroczeniem czasu* – na komputerze deweloperskim z Windows emulatory w trakcie przebiegu E2E co jakiś czas nie odpowiadają przez ok. 10 s, także zwykłemu klientowi Node niezwiązanemu z aplikacją (szczegóły i pomiary: `docs/audits/sprint-4-audit.md`, sekcja 4). Uruchom testy ponownie albo zrestartuj emulatory; zapisy Firestore z przeglądarki czekają wtedy na połączenie.
- *Testy równoległe (`--workers` > 1) utykają na `page.goto`* – domyślnie suita działa na 1 workerze. Na komputerze deweloperskim z Windows pomiary pokazały, że przy kilku przeglądarkach naraz lokalne połączenia TCP (`127.0.0.1`) zatrzymują się w taktach ok. 10 s – także do serwera kontrolnego niezwiązanego z aplikacją – więc strony nie zdążają się załadować; dotyczy to również testów Sprintu 2. Pomiary nie wskazały błędu w aplikacji, Vite, emulatorze ani testach. Źródła opóźnień w systemie nie potwierdzono: na tym komputerze działają programy filtrujące ruch sieciowy (Avast, ExpressVPN), ale ich udziału nie zweryfikowano. Szczegóły: `docs/audits/sprint-3-audit.md`, sekcja 4. Izolację danych sprawdza wtedy `--repeat-each=3` na 1 workerze.
- *Port 5174 jest zajęty* – zostało poprzednie uruchomienie Vite w trybie `e2e`; zamknij je i uruchom testy ponownie.
- *Port 9099/8080/9199 jest zajęty przez inny proces niż emulator* – zwolnij port; działające emulatory `npm run emulators` są używane ponownie.
- TypeScript sprawdza testy E2E przez `tsconfig.e2e.json` (część `npm run build` / `tsc -b`).
