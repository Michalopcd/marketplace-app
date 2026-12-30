# NÓW Marketplace

Aplikacja internetowa do wystawiania i przeglądania ogłoszeń z używanymi i nowymi przedmiotami. Inspirowana Vinted, z własną identyfikacją wizualną. Zbudowana w React i TypeScript, z Firebase jako backendem.

> **Stan projektu:** MVP w Sprincie 6. Aplikacja działa lokalnie na **emulatorach Firebase**. Nie jest jeszcze wdrożona: połączenie z prawdziwym Firebase i publikację na Firebase Hosting obejmuje [instrukcja wdrożenia](docs/DEPLOYMENT.md) i [Issue #84](https://github.com/Michalopcd/marketplace-app/issues/84).

## Funkcje

**Dla wszystkich**

- Strona główna z najnowszymi ogłoszeniami i kategoriami.
- Marketplace: wyszukiwanie w tytule i opisie, filtry (kategoria, podkategoria Mody, cena, stan), sortowanie i przycisk „Załaduj więcej”. Filtry są zapisane w adresie strony.
- Szczegóły ogłoszenia z galerią zdjęć i publicznym profilem sprzedającego.
- Rejestracja i logowanie e-mailem i hasłem.

**Dla zalogowanych**

- Dodawanie ogłoszeń z 1–10 zdjęciami; zdjęcia są zmniejszane i kompresowane w przeglądarce.
- Edycja, usuwanie i oznaczanie własnych ogłoszeń jako sprzedane.
- Profil z edycją danych i zdjęcia oraz listą własnych ogłoszeń.
- Ulubione zapisywane na koncie.

Lista ogłoszeń i ulubione odświeżają się na żywo, bez przeładowania strony.

**Poza MVP:** zakupy, wiadomości, dostawy, opinie i panel administratora. Przyciski „Kup teraz” i „Napisz do sprzedającego” pokazują tylko informację, że funkcja będzie dostępna później.

## Technologie

| Obszar | Narzędzia |
|---|---|
| Interfejs | React 19, TypeScript 6, Vite 8, React Compiler, Tailwind CSS 4 |
| Stan i routing | Redux Toolkit, React Router 7 |
| Formularze | React Hook Form, Zod |
| Backend | Firebase Authentication, Cloud Firestore, Cloud Storage (obecnie emulatory) |
| Testy | Vitest, React Testing Library, Playwright, axe, Firebase Rules Unit Testing |
| CI | GitHub Actions |

## Szybki start

Potrzebujesz **Node.js 24** (24.15 lub nowszy) i **JDK 21** lub nowszego. Konto Firebase nie jest potrzebne.

```bash
git clone https://github.com/Michalopcd/marketplace-app.git
cd marketplace-app
npm ci
npm run dev:local
```

Aplikacja działa pod adresem **http://127.0.0.1:5173/**. Baza jest na początku pusta. Przykładowe ogłoszenia dodasz w drugim terminalu:

```bash
npm run seed:local
```

Aby zakończyć, naciśnij **Ctrl+C raz** i poczekaj na komunikat `Stopped. It is now safe to close this window.`; wtedy dane są zapisane. Szczegóły i rozwiązywanie problemów: [docs/SETUP.md](docs/SETUP.md).

## Skrypty

| Polecenie | Działanie |
|---|---|
| `npm run dev:local` | Aplikacja i emulatory z trwałymi danymi (zalecane) |
| `npm run seed:local` | Przykładowe ogłoszenia dla działającego `dev:local` |
| `npm run dev` | Sama aplikacja, bez Firebase lub z emulatorami testowymi; nigdy z prawdziwym projektem |
| `npm run build:production` | Build z `.env.production` i reguły dla produkcji; niczego nie wdraża |
| `npm run emulators` | Same emulatory do testów, dane tylko w pamięci |
| `npm run build` | Sprawdzenie typów i build do `dist/` |
| `npm run preview` | Podgląd gotowego buildu |
| `npm run lint` | ESLint |
| `npm test` | Testy jednostkowe i komponentów |
| `npm run test:watch` | To samo w trybie ciągłym |
| `npm run test:coverage` | Testy z raportem pokrycia |
| `npm run check:start-js` | Po buildzie: JavaScript ładowany na starcie i limit 200 KB |
| `npm run test:rules` | Testy reguł bezpieczeństwa i integracyjne (wymagają `npm run emulators`) |
| `npm run test:e2e` | Testy E2E w Chromium, Firefoksie i WebKit; same uruchamiają emulatory i aplikację |
| `npm run test:e2e:build` | Te same testy na zbudowanej aplikacji za lokalnym Hostingiem |

Testy nie łączą się z prawdziwym projektem Firebase. Pull requesty do `main` uruchamiają w GitHub Actions build z kontrolą rozmiaru JavaScriptu oraz testy reguł, integracyjne i E2E. Przygotowanie środowiska testowego: [docs/SETUP.md](docs/SETUP.md#testy).

## Wdrożenie i aktualizacja

Aplikacja nie została jeszcze wdrożona. Przygotowanie Firebase Console, pierwsze wdrożenie, cofanie zmian i lista ręcznych testów: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). W skrócie, po skonfigurowaniu projektu i `.env.production`:

```powershell
npm run build:production
npx firebase deploy --only "firestore,storage" --project PROJECT_ID --config firebase.production.json
npx firebase deploy --only hosting --project PROJECT_ID --config firebase.production.json
```

Aktualizacja używa tych samych poleceń. Przed wdrożeniem uruchom testy, a po nim smoke test z instrukcji.

## Dokumentacja

| Dokument | Zawartość |
|---|---|
| [SETUP](docs/SETUP.md) | Instalacja, zmienne środowiskowe, emulatory, testy, typowe problemy |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | Firebase Console, wdrożenie, aktualizacja, cofanie, smoke test |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Struktura kodu, stan, integracja z Firebase, model danych, routing |
| [SECURITY](docs/SECURITY.md) | Uprawnienia, reguły, walidacja, sekrety, wyniki audytu |
| [Wymagania](docs/requirements.md) | Zakres MVP i zasady biznesowe |
| [Roadmapa](docs/roadmap.md) i [plan implementacji](docs/implementation-plan.md) | Pierwotny plan sprintów; stan kodu opisuje ARCHITECTURE |
| [Audyty](docs/audits/) | Raporty z kolejnych sprintów |
| [Źródła zdjęć](docs/image-credits.md) | Autorzy i licencje |
| [CLAUDE.md](CLAUDE.md) | Zasady pracy w repozytorium |
