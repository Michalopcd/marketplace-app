# Audyt Sprintu 3 – przepływy uwierzytelniania, dostępność i responsywność

**Issue:** #26 · [Sprint 3] E2E auth flows with Firebase Auth Emulator
**Zakres:** logowanie (`/auth/login`), rejestracja (`/auth/register`), chroniona strona `/profile`, menu konta w nagłówku i szuflada mobilna
**Narzędzia:** Playwright na Firebase Auth Emulator (`e2e/auth-a11y.spec.ts`, `auth-flow.spec.ts`, `protected-route.spec.ts`, `mobile.spec.ts`), obliczenia kontrastu WCAG 2.2 z tokenów kolorów w `src/styles/globals.css`

**Zakres audytu:** sprawdzenia automatyczne i obliczenia kontrastu opisane poniżej. Nie jest to pełny audyt zgodności z WCAG 2.2 (np. bez testów z czytnikiem ekranu i bez ręcznego przeglądu wszystkich kryteriów), więc wyniki nie potwierdzają pełnej zgodności. Jedno kryterium (1.4.11, ramka pól) nie jest spełnione – zob. sekcja 5.

## 1. Responsywność (375 / 768 / 1440 px)

Sprawdzane automatycznie w `auth-a11y.spec.ts` dla każdej szerokości.

| Kryterium | Wynik |
|---|---|
| Poziomy scroll na `/auth/login`, `/auth/register`, `/profile` | brak |
| Poziomy scroll przy otwartym menu konta | brak |
| Panel menu konta na 375 px | mieści się w ekranie (`mobile.spec.ts`, pomiar `boundingBox`) |
| Błędy w konsoli i nieobsłużone wyjątki | brak |

## 2. Klawiatura, fokus i ARIA

| Kryterium | Wynik |
|---|---|
| Formularz logowania wyłącznie z klawiatury (Tab, Enter) | działa na wszystkich szerokościach |
| Błąd Firebase: komunikat w `role="alert"`, fokus wraca do pierwszego pola | tak (błędne hasło, zajęty e-mail) |
| Błędy walidacji powiązane z polami (`aria-invalid`, `aria-describedby`) | tak, sprawdzane przez nazwę opisu pola |
| Przycisk menu konta: `aria-expanded`, `aria-controls`, nazwa „Menu konta: …” | tak |
| Otwieranie Enter / Spacja, Tab po liście, wyjście Tabem zamyka menu | tak |
| Escape zamyka menu i oddaje fokus przyciskowi | tak (desktop i 375 px) |
| Szuflada: region „Twoje konto” zamiast „Zaloguj się” dla zalogowanego | tak |

## 3. Kontrast (WCAG 2.2, 1.4.3 i 1.4.11)

Kontrast obliczony z wartości tokenów kolorów dla par użytych w widokach Sprintu 3; tła półprzezroczyste policzone jako mieszanka z kolorem pod spodem.

| Para kolorów | Gdzie | Kontrast | Wymóg | Wynik |
|---|---|---|---|---|
| `ink` na `white` / `cream` | tekst formularzy i profilu | 15,89 / 14,82 | 4,5 | ✅ |
| `muted` na `white` / `cream` | podpowiedzi, „Nie podano imienia”, e-mail w menu | 5,08 / 4,74 | 4,5 | ✅ |
| `moss` na `white` / `cream` | eyebrow „Twoje konto” (11 px) | 5,03 / 4,69 | 4,5 | ✅ |
| `forest` na `mint` | otwarty przycisk konta, aktywna pozycja szuflady | 8,89 | 4,5 | ✅ |
| `white` na `forest` | przyciski główne | 9,92 | 4,5 | ✅ |
| `cream` / `sage` / `mist` na `forest-dark` | panel boczny logowania | 11,74 / 10,00 / 6,15 | 4,5 | ✅ |
| `danger` na `white` | komunikaty walidacji | 6,16 | 4,5 | ✅ |
| `ink` na `danger/8` | alert błędu Firebase i wylogowania | 14,16 | 4,5 | ✅ |
| `ink` na `sun/20` (na `cream`) | ostrzeżenie na profilu | 13,85 | 4,5 | ✅ |
| `focus` na `white` / `cream` | obrys fokusu | 4,40 / 4,10 | 3 | ✅ |
| **`field` na `white`** | **ramka pola formularza** | **1,38** | **3** | ⚠️ |

## 4. Izolacja i równoległość testów E2E

| Przebieg | Wynik |
|---|---|
| `npx playwright test` (1 worker) | 29/29 (także po ostatniej zmianie) |
| `--repeat-each=3` (1 worker) | 87/87 – przebieg wykonany przed ostatnią zmianą (zaślepka Google Fonts w `e2e/fixtures/base.ts`, adres zasobu w `consoleErrors`); po tej zmianie powtórzono tylko przebieg z 1 workerem (29/29) |
| `--workers=2` / `--workers=4` | przerywane przekroczenia czasu `page.goto`, także w niezmienionych testach Sprintu 2 |

**Diagnoza przy kilku workerach** (pomiary 9.12.2026, trace'y Playwright, logi Vite i emulatora):

1. **Błędy w konsoli** (`ERR_TIMED_OUT`, `ERR_SOCKET_NOT_CONNECTED`, `ERR_CONNECTION_CLOSED`) dotyczyły wyłącznie Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`), nie Vite ani emulatora. Arkusz fontów blokuje renderowanie, więc jego zawieszenie wstrzymywało też `domcontentloaded`. **Poprawka:** `e2e/fixtures/base.ts` odpowiada w testach pustym arkuszem zamiast Google Fonts, a `consoleErrors` zapisuje adres zasobu.
2. **Przestoje połączeń z Vite** zostały i po tej poprawce. W trace'ach odpowiedzi przychodziły w wielokrotnościach 10 s w każdej fazie (`connect`, `wait`, `receive`), np. gotowy plik zależności: oczekiwanie 47 ms, odbiór 10 032 ms. Po stronie Vite najdłuższa obsługa żądania trwała 3,6 s, a pętla zdarzeń nie blokowała się (maks. 678 ms przy starcie).
3. **Test kontrolny:** w tych samych chwilach przestoje 20–30 s miał też zwykły serwer Node na porcie 5175 (niezwiązany z Vite i aplikacją) oraz zwykły klient Node pobierający plik z Vite. Problem dotyczy więc całego ruchu TCP przez loopback na tym komputerze, gdy kilka przeglądarek otwiera dużo połączeń.
4. Na komputerze działają sterowniki Avast przechwytujące ruch sieciowy (m.in. `aswStm`, `aswRdr`) oraz ExpressVPN. Takt 10 s może pasować do filtra ruchu, ale ich udziału nie potwierdzono – wymagałoby to przebiegu z wyłączonymi tymi programami.

Wniosek: pomiary wskazują na opóźnienia lokalnych połączeń TCP w systemie Windows tego komputera, a nie na błąd aplikacji, Vite, emulatora czy testów; konkretne źródło opóźnień nie zostało ustalone. Domyślnie zostaje `workers: 1`. Testy są projektowane jako niezależne (osobne konto i kontekst przeglądarki na test), ale przebiegu równoległego w innym środowisku, np. w CI na Linuksie, jeszcze nie zweryfikowano.

## 5. Wnioski

1. **Ramka pól formularza ma za niski kontrast (1,38 : 1, wymóg 3 : 1 z WCAG 1.4.11).** Pole jest rozpoznawalne dzięki etykiecie nad nim i wysokości 48 px, ale sama ramka jest słabo widoczna dla osób słabowidzących. Problem istnieje od Issue #24 i dotyczy wyglądu zaakceptowanego w Makietach A, dlatego **nie zmieniono go w ramach #26**. Propozycja: ramka w kolorze `muted` (`#667169`, 5,08 : 1) lub nowy token o kontraście co najmniej 3 : 1 – do decyzji i osobnego zadania.
2. **Link „Zaloguj się” w stopce** jest widoczny także dla zalogowanego użytkownika (znane z #25, decyzja: stopki nie zmieniamy). Nie jest to błąd dostępności, ale może mylić – do rozważenia w przyszłym sprincie.
3. Pozostałe kryteria sprawdzone w sekcjach 1–3: bez uwag (w zakresie opisanym na początku dokumentu).
