# Sprint 6 – końcowy audyt QA MVP

**Issue:** #83 · **Branch:** `feature/issue-83-final-qa` · **Data:** 28.12.2026

**Wynik:** build, lint, TypeScript, Vitest, testy reguł i E2E w trzech silnikach przechodzą, a axe nie zgłasza naruszeń. Z 12 kryteriów Sprintu 6 spełnionych jest 10. Dwa kryteria wydajności **nie są spełnione** i przechodzą do #84:

- ❌ Lighthouse Performance na telefonie: 75–80 przy wymaganym > 90;
- ❌ JavaScript na starcie: ok. 307 KB gzip przy limicie 200 KB. **Spełnione później w #84** (170,8 kB), zob. [audyt wydajności](sprint-6-performance-audit.md).

Pierwszy przebieg GitHub Actions wykrył błąd w hooku `useFocusBelowHeader` (sekcja 6, nr 14). Po poprawce pełny zestaw E2E przeszedł lokalnie w trzech silnikach; CI jeszcze jej nie sprawdziło.

## 1. Zakres audytu

- Statyczne: `npm run build`, `npm run lint`, `npx tsc -b`.
- Testy: `npm run test:coverage`, `npm run test:rules`, pełny zestaw Playwright.
- Silniki: Chromium 159, Firefox 159, WebKit 27.2 (Playwright 1.65.2), ekrany 1440×900 i 375×812.
- Konsola na wszystkich stronach, dostępność (axe-core, WCAG 2.1 A i AA) przy 375, 768 i 1440 px.
- Znane problemy: kontrast w profilu, #70, #71 i poprawka `filechooser` z #81.
- Wyniki CI dla #80–#82.

**Środowiska.** Kontrole statyczne, Vitest i testy reguł wykonano na Windows 11. E2E wykonano na Linuksie (Ubuntu 24.04 w WSL2, Node.js 24, Java 21, jeden worker), na kopii projektu. Powód: przestoje połączeń na Windows (sekcja 7). Wszystko działało na lokalnych emulatorach projektu `demo-now-marketplace`; prawdziwego Firebase nie dotykano, a reguł bezpieczeństwa nie zmieniano.

## 2. Kryteria Sprintu 6

| # | Kryterium z Implementation Plan | Stan | Dowód |
|---|---|---|---|
| 1 | Strony responsywne (375, 768, 1440 px) | ✅ | `responsive.spec.ts` w trzech silnikach; [audyt responsywności](sprint-6-responsive-audit.md) |
| 2 | WCAG 2.1 AA (HTML, ARIA, klawiatura, kontrast) | ✅ w zakresie testów | `accessibility.spec.ts` i `keyboard.spec.ts` w trzech silnikach; bez czytnika ekranu; [audyt dostępności](sprint-6-accessibility-audit.md) |
| 3 | Error Boundary przechwytuje błędy React | ✅ | `RouteError` (#76), testy Vitest |
| 4 | Stany ładowania, puste i błędu | ✅ | testy stron w Vitest; `realtime-listings` i `not-found` w E2E |
| 5 | Lighthouse > 90 | ❌ częściowo | Accessibility i Best Practices 100, Performance desktop 97–99, **telefon 75–80**; pomiary z #79, w #83 nie powtarzano |
| 6 | Bundle < 200 KB gzip | ❌ | ok. 307 KB; [audyt wydajności](sprint-6-performance-audit.md) |
| 7 | Testy jednostkowe > 80 % pokrycia | ✅ | sekcja 3 |
| 8 | E2E: 4 główne przepływy | ✅ | w trzech silnikach; sekcja 4 |
| 9 | Reguły Firestore i Storage zweryfikowane | ✅ | 293 testy; [audyt bezpieczeństwa](sprint-6-security-audit.md) |
| 10 | Brak błędów i ostrzeżeń w konsoli | ✅ | sekcja 5 |
| 11 | `npm run build` pomyślny | ✅ | sekcja 3 |
| 12 | Dokumentacja kompletna | ✅ | README, SETUP, ARCHITECTURE, SECURITY (#82), zaktualizowane w #83 |

## 3. Build, lint, TypeScript, Vitest i reguły

| Polecenie | Wynik |
|---|---|
| `npm run build` | ✅ bez błędów i ostrzeżeń |
| `npm run lint` | ✅ bez błędów i ostrzeżeń (ESLint pomija `e2e/`; typy tych plików sprawdza `tsc`) |
| `npx tsc -b --force` | ✅ bez błędów |
| `npm run test:coverage` | ✅ 1690/1690 w 107 plikach, wszystkie progi spełnione |
| `npm run test:rules` | ✅ 293/293 w 10 plikach (reguły i testy integracyjne) |

Pokrycie:

| Zakres | Instrukcje | Gałęzie | Funkcje | Linie |
|---|---|---|---|---|
| Całość | 94,33 % | 88,93 % | 98,25 % | 98,20 % |
| `src/redux/slices` | 98,19 % | 93,91 % | 100 % | 98,76 % |
| `src/utils` (z walidacją) | 100 % | 98,82 % | 100 % | 100 % |
| `src/hooks` | 98,40 % | 95,14 % | 97,12 % | 98,87 % |
| `src/services` | 94,85 % | 89,74 % | 97,29 % | 94,60 % |

Build wypisuje komunikat informacyjny `[PLUGIN_TIMINGS]`: większość czasu budowania zajmuje React Compiler. Nie jest to ostrzeżenie o aplikacji, więc go nie wyciszono.

## 4. E2E w trzech silnikach

| Silnik | Wynik | Czas |
|---|---|---|
| Chromium, komputer (każdy test 3 razy) | ✅ 288/288 | 16,7 min |
| Chromium, telefon (każdy test 3 razy) | ✅ 33/33 | 1,7 min |
| Firefox | ✅ 107/107 | 8,6 min |
| WebKit | ✅ 107/107 | 6,8 min |
| Test klawiatury, 375 i 1440 px, po 15 razy w każdym silniku | ✅ 90/90 | 9,7 min |

Wyniki Firefoksa i WebKit obejmują oba ekrany. Żadnego testu nie wyłączono i nie podniesiono żadnego limitu czasu.

**Pełna i pusta baza.** Każdy test usuwa swoje dane, więc zwykle zestaw działa na prawie pustej bazie. Dlatego cały zestaw Chromium uruchomiono też na bazie z 60 ogłoszeniami: 106/106 w trzech częściach, każda ze świeżym emulatorem. Pierwsza próba w jednym przebiegu wyczerpała pamięć emulatora po 88 udanych testach. Po dwóch częściach, w których to sprawdzono, w bazie nadal było 60 ogłoszeń: testy nie usuwają cudzych danych.

**Pierwszy przebieg GitHub Actions dla #83.** Chromium na komputerze 287/288, WebKit 105/106, Firefox 106/106, Chromium na telefonie 30/30. Obie porażki to ten sam test klawiatury przy 375 px i **prawdziwy błąd aplikacji** wprowadzony w #83: sekcja 6, nr 14.

**Porażki w przebiegach lokalnych i ich przyczyny.** Nie znaleziono wśród nich błędu aplikacji:

- **Firefox, 105/106.** Jeden test przekroczył limit 5 s, bo przeglądarka na kilka sekund stanęła: samo otwarcie karty trwało 2,5 s, a odczyt IndexedDB 4,2 s (zwykle 42 ms, najdłużej 108 ms w 60 próbach). Źródła zastoju nie ustalono. Ten sam test przeszedł potem 15/15, a cały zestaw 106/106.

- **Pełny Chromium × 3, 299/309.** Od 298. testu emulatorowi Firestore brakowało pamięci (`OutOfMemoryError: Java heap space`). Wszystkie 10 porażek było po tym momencie. Z limitem 4 GB zamiast ok. 2 GB błąd nie wystąpił.
- **Powtórka z 4 GB, 308/309.** Jeden błąd `auth/user-token-expired`. W trakcie tego testu system WSL przestawił zegar, a emulator Auth odrzuca token starszy niż konto. Dziennik systemu potwierdza, że zegar bywał cofany.
- **Osobny telefon × 3, dwa razy 19/21.** Trzy różne miejsca przekroczyły limit 5 s: wczytanie strony, zapis ogłoszenia i zmiana filtra. W tym czasie inny program zajmował większość procesora. Po zwolnieniu procesora ten sam kod dał 21/21 w 1,5 minuty zamiast ok. 5.

Wyniki w tabeli pochodzą z przebiegów po poprawce nr 14, na wolnym procesorze. Porażki opisane wyżej wystąpiły wcześniej.

Przepływy wymagane w #83 są sprawdzone w każdym silniku:

| Przepływ | Testy |
|---|---|
| Przeglądanie | `browsing-flow`, `search-filters`, `deep-link` |
| Rejestracja i logowanie | `auth-flow`, `protected-route` |
| Tworzenie, edycja i usuwanie ogłoszenia | `listing-create`, `listing-owner`, `listing-mobile` |
| Ulubione | `favorites`, `sprint-5-flows` |
| Profil | `profile` |

**CI przed #83** (tylko Chromium, każdy test 3 razy):

| Issue | Wynik | Porażki |
|---|---|---|
| #80 | 287 przeszło, 4 nie | 3 × kontrast, 1 × `filechooser` |
| #81 | 288 przeszło, 3 nie | 3 × kontrast |
| #82 | 288 przeszło, 3 nie | 3 × kontrast |

## 5. Konsola i dostępność

**Konsola.** Nowy test `e2e/console.spec.ts` otwiera 7 stron publicznych i 5 stron po zalogowaniu. Błąd, ostrzeżenie lub nieobsłużony wyjątek kończy go porażką. Wynik: brak komunikatów w trzech silnikach.

Firefox i WebKit zgłaszają przerwane połączenia Firestore i pobieranie czcionki, gdy użytkownik **opuszcza** stronę. To zachowanie silnika, nie błąd aplikacji. Test pomija wyłącznie te komunikaty i tylko między opuszczeniem strony a wczytaniem następnej. Osobny test potwierdza, że utrata połączenia na używanej stronie jest nadal zgłaszana.

**Dostępność.** axe nie zgłasza naruszeń na żadnej stronie w żadnym silniku. Sprawdzono też otwarte menu, filtry, okno usuwania, błędy formularzy i toast. Kontrast licznika w zakładkach „Moich ogłoszeń”:

| Zakładka | Przed | Po | Minimum |
|---|---|---|---|
| Nieaktywna | **3,41:1** | 5,08:1 | 4,5:1 |
| Aktywna | 7,02:1 | 9,92:1 | 4,5:1 |

Obie zakładki są sprawdzane w obu stanach przy 375, 768 i 1440 px.

**Miejsca, których axe nie umie ocenić.** Na sześciu głównych stronach przy 375 i 1440 px axe odłożył kilka elementów do ręcznej oceny. Tekst na gradiencie na stronie głównej ma co najmniej 4,93:1, a licznik zdjęć w galerii 5,90:1 nawet na białym zdjęciu. Tytuły w karuzeli mają te same kolory co ocenione karty. Link ze zdjęciem profilowym ma nazwę „Mój profil: …”, a jego inicjały są tylko ozdobą.

**Fokus pod nagłówkiem telefonu.** Nowy test cofa się klawiszem Shift+Tab przez MARKETPLACE, edycję profilu i formularz ogłoszenia. W żadnym silniku nagłówek nie zasłania góry elementu z fokusem. Bez hooka zasłaniał 12–14 px w WebKit i 30 px jednego elementu w Firefoksie; Chromium nie miał tego problemu.

## 6. Wykryte problemy i poprawki

### Błędy aplikacji

| # | Problem | Przyczyna | Poprawka | Test regresyjny |
|---|---|---|---|---|
| 1 | Za mały kontrast licznika w nieaktywnej zakładce profilu | `opacity-80` na tekście | usunięta przezroczystość; licznik wyróżnia lżejszy krój (`MyListingsSection.tsx`) | `accessibility.spec.ts`: „PROFILE listing tabs, active and inactive” |
| 2 | Telefon, WebKit i częściowo Firefox: element z fokusem chował się pod przyklejonym nagłówkiem, np. pole z błędem po nieudanym zapisie profilu | WebKit nie uwzględnia `scroll-padding` przy `focus()`; w Firefoksie dotyczyło to jednego elementu | hook `useFocusBelowHeader` w `RootLayout` przewija pole pod nagłówek; nie działa w trakcie kliknięcia, aby strona nie przesunęła się pod kursorem | `useFocusBelowHeader.test.tsx`, `focus-mobile.spec.ts`, `profile.spec.ts` |
| 3 | Ostrzeżenie builda o pliku większym niż 500 KB | cały Firebase w jednym pliku (572,8 KB) | osobne pliki dla Firestore i `re2js` (`vite.config.ts`); największy ma 349,8 KB. Łączny rozmiar na starcie **się nie zmienił** | `npm run build` |
| 14 | Telefon: przy szybkim Tab z karty do stopki strona cofała się i element z fokusem znikał z ekranu. Błąd wprowadzony w #83, wykryty przez CI | hook planował przewinięcie na następną klatkę, ale nie anulował go, gdy fokus przeszedł poza `<main>` albo do okna dialogowego | każda zmiana fokusu i naciśnięcie przycisku myszy anulują zaplanowane przewinięcie | `useFocusBelowHeader.test.tsx` (3 nowe przypadki), `focus-mobile.spec.ts`: „quick Tabs from the last card to the footer do not pull the page back” |

### Błędy testów i środowiska testowego

| # | Problem | Poprawka |
|---|---|---|
| 4 | Playwright nie czekał na emulator Storage, który startuje ok. 1 s po Auth | `global-setup.ts` czeka, aż każdy emulator odpowie |
| 5 | Po testach zostawał proces emulatora Firestore i zajmował port 8080 | `playwright.config.ts` zamyka emulatory sygnałem SIGINT; sprawdzono kolejne przebiegi i przerwanie Ctrl+C na Linuksie |
| 6 | Firefox kończył pracę błędem, gdy axe odczytywał `ariaLabelledByElements` | test ponownie ustawia te same atrybuty ARIA; żadnej reguły axe nie wyłączono. W Chromium i WebKit wynik axe z obejściem i bez niego jest identyczny, a Firefox sprawdza tyle samo reguł i elementów. Aplikacja nie używa tej właściwości |
| 7 | Test klawiatury uznawał koniec strony w Firefoksie za pułapkę fokusu | dodatkowy Tab musi opuścić element; jeśli nie opuści, test nadal nie przechodzi |
| 8 | Test uciętego tekstu źle mierzył elementy liniowe w Firefoksie | pomiar bloku nadrzędnego |
| 9 | Test responsywności szukał „Brak wyników” na złym poziomie nagłówka | poziom 3, zgodny z aplikacją |
| 10 | Dwa testy dostępności zbliżały się do limitu 60 s (najwolniejszy: 58,5 s w WebKit) | podzielone na krótsze, z tymi samymi sprawdzeniami |
| 11 | Trzy silniki po kolei nie zmieściłyby się w 45-minutowym limicie CI | Firefox i WebKit działają jako osobne, równoległe zadania (`e2e.yml`) |
| 12 | Emulatorowi Firestore brakowało pamięci po ok. 300 testach w jednym przebiegu | w CI komputer i telefon w Chromium to dwa przebiegi, każdy ze świeżym emulatorem |
| 13 | axe mógł sprawdzić HOME, profil, edycję profilu, puste ulubione i pusty wynik wyszukiwania przed wczytaniem treści, bo test czekał tylko na nagłówek | test czeka na właściwą treść; nowych naruszeń nie ma |

## 7. Znane problemy ze stabilnością

**#70 – przestoje połączeń na Windows.** Osobny program w Node.js, bez aplikacji i przeglądarki, łączył się w pętli z lokalnym portem:

| Warunki | Połączenia | Przestoje |
|---|---|---|
| Windows, bez E2E | 2 484 | 0 |
| Windows, w czasie E2E | 31 803 | **46**, wielokrotności 10 s, najdłuższy 20 s |
| WSL na tym samym komputerze, w czasie E2E | 40 012 | 0 |

Przestoje nie zależą od kodu projektu. Ich przyczyny w systemie Windows nie ustalono. Issue #70 jest zamknięte, ale na tym komputerze problem nadal występuje. Wynik E2E z Windows nie jest wiarygodny; należy używać CI albo WSL (opis w [SETUP](../SETUP.md)).

**#71 – pusta karta profilu (zamknięte).** Nieaktualny odczyt naprawiono w #81. W przebiegach na Linuksie problem nie wystąpił.

**`filechooser` (#81).** Poprawka działa: ten błąd nie wrócił w CI dla #81 i #82 ani w przebiegach na Linuksie w trzech silnikach.

## 8. Pozostałe ograniczenia MVP

- Dwa niespełnione kryteria wydajności (sekcja 2). **Po #84** zostało jedno: Lighthouse na telefonie.
- Firestore i Storage działają tylko na emulatorach. Reguły przyjmują wyłącznie adresy zdjęć z emulatora. **Zmienione w #84:** kod i osobne reguły obsługują produkcyjny bucket, ale projekt nie jest jeszcze wdrożony.
- Aplikacja pobiera wszystkie ogłoszenia naraz, co przy dużej bazie będzie wolne i kosztowne.
- Zdjęcie na górze strony głównej pochodzi z serwera Unsplash. **Naprawione w #84.**
- Otwarte pozycje bezpieczeństwa, w tym `npm audit`: lista w [SECURITY](../SECURITY.md).

Czego nie sprawdzono:

- Prawdziwego Safari ani iPhone'a. WebKit na Linuksie używa tego samego silnika, ale to nie ta sama przeglądarka.
- Czytnika ekranu (NVDA, VoiceOver).
- Lighthouse po zmianach z #83.
- Nowego workflow w GitHub Actions; sprawdzono tylko jego składnię.
- Pełnego zestawu E2E w Firefoksie na Windows: zainstalowany tam Firefox nie startuje z domyślnego folderu (obejście w [SETUP](../SETUP.md)).

## 9. Gotowość do #84

**Można rozpocząć #84 po zielonym CI dla tego brancha.** Audyt nie znalazł błędu funkcjonalnego, który by to blokował.

**MVP nie jest jeszcze gotowe do publikacji.** W #84 trzeba:

1. Dodać produkcyjny adres i bucket Storage do `firestore.rules`; bez tego ogłoszenia ze zdjęciami zostaną odrzucone. **Gotowe w kodzie**, niesprawdzone na prawdziwym projekcie.
2. Wykonać listę kontrolną wdrożenia z [SECURITY](../SECURITY.md), w tym aktualizację podatnych zależności. **Częściowo:** zależności aplikacji są zaktualizowane; kroki w chmurze opisuje [DEPLOYMENT](../DEPLOYMENT.md).
3. Zmniejszyć JavaScript na starcie i podnieść Performance na telefonie, albo świadomie zmienić te kryteria. **JavaScript spełniony** (ok. 172 kB); Performance czeka na pomiar po wdrożeniu.
4. Powtórzyć Lighthouse na wdrożonej stronie.
5. Sprawdzić główne przepływy w prawdziwym Safari.

## 10. Aktualizacja z #84: weryfikacja przed konfiguracją Firebase (29.12.2026)

Wyniki lokalne, na emulatorach; prawdziwego Firebase nie dotykano. E2E wykonano w WSL.

| Kontrola | Wynik |
|---|---|
| TypeScript, ESLint, build | ✅ |
| Vitest z pokryciem | ✅ 1866/1866, progi spełnione |
| Testy reguł i integracyjne | ✅ 353/353 |
| JavaScript na starcie | ✅ 171,8 kB gzip (limit 200 kB) |
| E2E na serwerze deweloperskim | ✅ Chromium, Firefox i WebKit po 120/120 |
| E2E na zbudowanej aplikacji (`test:e2e:build`) | ✅ Chromium, Firefox i WebKit po 120/120 |

Poprawiono zasadę hasła: formularz uznawał za specjalne znaki, których nie uznaje polityka haseł Firebase (np. `+`, `=`, `€`), a jej odmowa dawała ogólny błąd.

Do sprawdzenia dopiero na wdrożonej stronie: lista w [DEPLOYMENT](../DEPLOYMENT.md).
