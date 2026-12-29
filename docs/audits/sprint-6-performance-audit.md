# Sprint 6 – audyt wydajności

**Issue:** #79 · **Branch:** `feature/issue-79-performance` · **Data:** 22.12.2026
**Status:** zakres #79 zamknięty decyzją z 26.12.2026, ale **dwa kryteria pozostają niespełnione** i przechodzą do #84:

- ❌ początkowy JS: **307 KB gzip** przy limicie 200 KB;
- ❌ Lighthouse Performance na telefonie: **75–80** przy wymaganym > 90.

Kryteria Issue nie zostały zmienione. Prerender był tylko eksperymentem i został usunięty (sekcja 12). Odroczenie Firestore nie zostało zrealizowane. Aktualne wyniki: sekcja 13, zakres PR: sekcja 14. Wcześniejsze sekcje opisują stan historyczny.

## 1. Metodologia

- **Build produkcyjny:** `vite build --mode e2e` (minifikacja, podział kodu jak w produkcji). Tryb `e2e` wybrano tylko dlatego, że łączy się z lokalnymi emulatorami; zwykły `vite build` nie ma skonfigurowanego Firestore (D11), więc HOME nie pokazałby ogłoszeń.
- **Serwer:** `vite preview` (pliki statyczne z `dist`), nie serwer deweloperski.
- **Dane:** emulatory Firebase z ogłoszeniami utworzonymi przez testy E2E.
- **Lighthouse 12** (`npx lighthouse@12`), Chrome headless, kategorie Performance, Accessibility i Best Practices. Profil mobile: domyślny (Moto G Power, symulowane „Slow 4G”, CPU ×4). Profil desktop: `--preset=desktop`. Dwa przebiegi każdego wariantu.
- **Rozmiary:** wynik `vite build` (gzip) i lista plików ładowanych w `dist/index.html` (`<script type="module">` + `modulepreload`).
- **Limit 200 KB z Issue:** „Początkowy bundle JS < 200 KB gzip” – rozumiany jako suma gzip wszystkich plików JS ładowanych przed pierwszym renderem (skrypt wejściowy + `modulepreload`), a nie jeden chunk.

## 2. Wyniki przed zmianami

### Bundle (gzip)

| Plik | Rozmiar | Gzip | Na starcie |
|---|---|---|---|
| `index-*.js` (React DOM, komponenty, routing) | 360 KB | 115,3 KB | tak |
| `Button-*.js` (wspólny chunk: Firestore, Auth, Storage, React Router, zod, re2js, Redux) | 848 KB | 258,5 KB | tak (`modulepreload`) |
| `listingsSlice-*.js` | 6 KB | 2,5 KB | tak |
| `storageService-*.js` | 5 KB | 2,4 KB | tak |
| **Razem JS na starcie** | | **≈ 378,7 KB** | |
| Strony ładowane na żądanie (Login, Register, Favorites, EditProfile, CreateListing, EditListing) | | 1,2–6,5 KB każda | nie |

Skład wspólnego chunka (rozmiar źródeł z mapy kodu): `@firebase/firestore` 1311 KB, `@firebase/auth` 458 KB, `react-router` 368 KB, `zod` 361 KB, `re2js` 257 KB (zależność Firestore), `@firebase/storage` 129 KB.

### Lighthouse – HOME

| Profil | Performance | Accessibility | Best Practices | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| mobile (2 przebiegi) | 61 / 60 | 100 | 100 | 3,5 / 3,7 s | 6,9 / 6,8 s | 330 / 360 ms | 0 |
| desktop (2 przebiegi) | 86 / 91 | 100 | 100 | 0,9 s | 2,3 / 1,8 s | 50 / 0 ms | 0,005 / 0,002 |

Główne przyczyny (diagnostyka Lighthouse, mobile):
- ok. 379 KB gzip JS na starcie; „unused JavaScript” ≈ 240 KiB, z czego 182 KiB we wspólnym chunku;
- LCP to zdjęcie hero: 44 % czasu to opóźnienie startu pobierania (czeka na JS, który renderuje stronę);
- zdjęcie hero 1200 px pobierane także na telefonie;
- Firebase Auth ładował skrypt Google `gapi` (iframe do logowania przez popup), którego aplikacja nie używa;
- arkusz Google Fonts blokuje renderowanie (~150 ms).

## 3. Poprawki – etap 1

| # | Poprawka | Plik |
|---|---|---|
| 1 | Auth tworzony przez `initializeAuth` z tą samą trwałością co `getAuth`, ale bez `browserPopupRedirectResolver` – przestaje ładować `apis.google.com/js/api.js` i kod popupów | `src/services/firebase.ts` |
| 2 | Zdjęcie hero z `srcset` (480 / 800 / 1200 px) i `sizes`; nadal `fetchpriority="high"` i bez `loading="lazy"` | `src/components/home/homeContent.ts`, `HomeHero.tsx` |

Już było i nie wymagało zmian: trasy ładowane leniwie (`lazy` React Routera, błąd ładowania obsługuje `RouteError` z #76); `loading="lazy"` i `width`/`height` w kartach, miniaturach galerii i kategoriach; miniatury (`thumbUrl`) w listach.

## 4. Wyniki po etapie 1

| Profil | Performance | Accessibility | Best Practices | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| mobile (2 przebiegi) | 66 / 69 | 100 | 100 | 3,3 / 3,6 s | 7,5 / 6,5 s | 210 / 60 ms | 0 |
| desktop (2 przebiegi) | 83 / 94 | 100 | 100 | 1,2 / 0,7 s | 2,4 / 1,6 s | 20 / 0 ms | 0,002 / 0,004 |

JS na starcie: ≈ 373 KB gzip (−3 KB). Wyniki desktop mocno się wahają między przebiegami (83–94), więc pojedynczy pomiar > 90 nie jest wiarygodny.

## 5. Etap 2, grupa 1 – zod i Cloud Storage poza ścieżką startową

### Dlaczego były na starcie

Wkład zależności w JS startowy (gzip każdego fragmentu osobno na podstawie mapy kodu; suma jest wyższa niż gzip całych plików, ale proporcje są wiarygodne):

| Zależność | Gzip na starcie | Dlaczego na starcie |
|---|---|---|
| `@firebase/firestore` + `re2js` + `webchannel-wrapper` | ≈ 137 KB | subskrypcja ogłoszeń i ulubionych w `RootLayout`/HOME, `checkAndRepairProfile` po zalogowaniu |
| `react-dom` | ≈ 62 KB | niezbędny |
| komponenty i strony aplikacji | ≈ 40 KB | układ, HOME, MARKETPLACE |
| `react-router` | ≈ 30 KB | niezbędny |
| `zod` | ≈ 23 KB | **tylko stałe** `NAME_MIN_LENGTH` itp. z plików schematów (`usersService`, `useUserProfile`, `ProfileRepairNotice`, `profileContent`) |
| `@firebase/auth` | ≈ 20 KB | przywracanie sesji – musi być na starcie |
| `@firebase/storage` | ≈ 10 KB | `firebase.ts` importował `getStorage` statycznie; `listingsService` importował `storageService` |
| Redux Toolkit + immer + react-redux | ≈ 10 KB | magazyn stanu – niezbędny |

### Zmiany

| Plik | Zmiana |
|---|---|
| `src/utils/profileLimits.ts` (nowy) | limity długości imienia, opisu i lokalizacji bez zod; `authSchemas.ts` i `profileSchema.ts` je re-eksportują, więc formularze bez zmian |
| `usersService.ts`, `useUserProfile.ts`, `ProfileRepairNotice.tsx`, `profileContent.ts` | importują limity z `profileLimits`; `updateProfile` ładuje `profileSchema` dynamicznie (funkcja już była asynchroniczna, walidacja ta sama) |
| `src/services/firebaseStorage.ts` (nowy) | `getFirebaseStorage` przeniesiony z `firebase.ts`; używa tej samej aplikacji i konfiguracji (`getOrInitApp`, `getSetup`), więc Firebase inicjalizuje się raz |
| `storageService.ts`, `avatarService.ts` | import z `firebaseStorage` |
| `listingsService.ts` | `storageService` ładowany dynamicznie w miejscach wysyłania i usuwania zdjęć (wszystkie już asynchroniczne) |

Konfiguracja Firebase, Auth i Firestore nie są ładowane dynamicznie. API serwisów i hooków się nie zmieniło.

### Wyniki (3 przebiegi Lighthouse na wariant, HOME)

| | Etap 1 | Grupa 1 |
|---|---|---|
| JS do pierwszego renderu (`index.html`: skrypt + `modulepreload`, gzip) | 363,5 KB | **329,1 KB** |
| JS pobrany podczas ładowania HOME (Lighthouse, transfer) | 365 KB, 4 pliki | **332 KB**, 6 plików |
| Łączny JS aplikacji (wszystkie chunki, gzip) | 407,4 KB | 409,6 KB (+2 KB narzutu podziału) |
| Performance mobile | 70 / 71 / 70 | 70 / 68 / 70 |
| Performance desktop | 93 / 93 / 93 | 92 / 92 / 92 |
| Accessibility / Best Practices | 100 / 100 | 100 / 100 |
| FCP mobile | 3,2 s | 3,1–3,6 s |
| LCP mobile | 6,6–7,0 s | 6,7–6,8 s |
| TBT mobile | 60–110 ms | 40–60 ms |
| CLS | ≤ 0,008 | ≤ 0,005 |

zod i Storage nie są już pobierane na HOME; pobierają się dopiero przy zapisie profilu albo zdjęć. Całkowity rozmiar aplikacji się nie zmniejszył. Wynik Performance się nie zmienił (różnice w granicach szumu), spadł tylko TBT.

**Dlaczego LCP się nie poprawił:** LCP (zdjęcie hero) to 40 % opóźnienia startu pobierania – przeglądarka odkrywa zdjęcie dopiero po wykonaniu JS, który renderuje stronę – i 47 % czasu pobierania samego pliku (96 KB z Unsplash, równolegle z JS i fontami). Mniejszy JS skraca tylko pierwszą część.

## 6. Testy

- `firebase.test.ts`: `initializeAuth` bez resolvera popupów (czerwony przed zmianą); Storage używa tej samej aplikacji Firebase i inicjalizuje ją raz.
- `Home.test.tsx`: zdjęcie hero bez `loading="lazy"`, z `fetchpriority="high"`, `srcset` i `sizes` (czerwony przed zmianą).
- Istniejące testy serwisów (`storageService`, `avatarService`, `listingsService`, `usersService`) przechodzą bez zmian asercji; w dwóch zmieniono tylko ścieżkę mockowanego modułu.
- `tsc -b` 0, ESLint 0, Vitest 103 pliki / 1652 testy, `npm run build` OK.
- E2E (dodawanie, edycja i usuwanie ogłoszenia także na telefonie, profil, ulubione, logowanie, przeglądanie, deep link): 28/29. `listing-mobile` przeszedł cały przepływ (ogłoszenie usunięte), a padł na asercji pustej konsoli: „Could not reach Cloud Firestore backend. Backend didn't respond within 10 seconds” (#70). Dwa ponowne uruchomienia: zielone.

## 7. Plan dalszych kroków po grupie 1 (stan z 24.12.2026, kroki A i B zrealizowane w etapie 3)

| Krok | Pliki | Zmiana | Ryzyko | Oczekiwany efekt |
|---|---|---|---|---|
| A. Wczesne odkrycie zdjęcia hero | `index.html` | `<link rel="preload" as="image" imagesrcset … imagesizes … fetchpriority="high">` dla zdjęcia hero | niskie; zdjęcie pobierane także na innych stronach (≈ 50–100 KB) – można ograniczyć tylko do `/` skryptem inline | LCP mobile −2 do −3 s; największy pojedynczy zysk Lighthouse |
| B. Fonty | `index.html` | `preconnect` do `fonts.gstatic.com`, mniej wariantów | niskie | FCP −0,1–0,3 s |
| C. Odroczenie Firestore | `firebase.ts` (osobny `firebaseFirestore.ts` jak Storage), `listingsService`, `favoritesService`, `usersService`, `useListingsSubscription`, `useFavoritesSync`, `useAuthListener`, `useMyListings`, `useListing`, `useSeller`, `useOwnProfile`, slice'y | serwisy ładują SDK przez `await import()`; funkcje `subscribe*` stają się asynchroniczne (zwracają `unsubscribe` po załadowaniu) | **wysokie**: zmiana API serwisów, wyścigi „odsubskrybuj przed załadowaniem”, testy hooków z fałszywymi listenerami | JS do pierwszego renderu ≈ 220–230 KB; HOME i tak pobierze Firestore chwilę później (łączny JS bez zmian) |
| D. Kategorie na HOME | `public/images/categories`, `CategoryShowcase.tsx` | mniejsze warianty WebP i `srcset` | niskie | −500 KB obrazów (poza ekranem, mały wpływ na wynik) |

Nawet po kroku C JS do pierwszego renderu prawdopodobnie przekroczy 200 KB (React DOM + Router + Auth + Redux + aplikacja ≈ 200–230 KB), a JS pobrany przez HOME pozostanie ≈ 330 KB, bo HOME potrzebuje Firestore do listy ogłoszeń.

## 8. Etap 3 – zdjęcie hero i fonty

Każda zmiana zbudowana i mierzona osobno, w jednej serii naprzemiennych pomiarów (te same emulatory i dane, 3 przebiegi na wariant i profil):

- **v0** – punkt odniesienia (stan po grupie 1),
- **v1** – v0 + preload zdjęcia hero,
- **v2** – v1 + fonty.

### Zmiany

| Wariant | Zmiana | Plik |
|---|---|---|
| v1 | Na HOME skrypt w `<head>` dodaje `<link rel="preload" as="image">` z tym samym `imagesrcset` i `imagesizes` co `<img>` oraz `fetchPriority = 'high'`. Tylko dla `/`, bo inne strony nie pokazują zdjęcia. `<img>` nadal ma `fetchpriority="high"` i nie ma `loading="lazy"`. | `index.html` |
| v2 | DM Serif Display tylko w odmianie prostej (`ital@0;1` → bez kursywy). Żaden element z `font-display` nie jest kursywą (sprawdzone w kodzie), więc wygląd się nie zmienia. **Korekta (etap 4): to było błędne** – „drugie życie” w hero to `<em>`, czyli kursywa. Przywrócona w etapie 4. Pozostałe kroje bez zmian: Bodoni Moda 700 (logo), Manrope 400–700 (wszystkie grubości są używane). | `index.html` |

Już było: `preconnect` do `fonts.googleapis.com` i `fonts.gstatic.com` oraz `display=swap`. Arkusz fontów (2 KB) jest w `<head>`, ale Lighthouse po grupie 1 szacuje zysk z jego usunięcia na 0 ms. **Korekta (etap 4):** ten szacunek był błędny – patrz sekcja 13.

### Wyniki – HOME

| | v0 | v1 (preload) | v2 (preload + fonty) |
|---|---|---|---|
| Performance mobile | 67 / 71 / 71 | 70 / 72 / 68 | 68 / 68 / 72 |
| Performance desktop | 93 / 92 / 91 | **96 / 96 / 96** | **96 / 97 / 94** |
| Accessibility / Best Practices | 100 / 100 | 100 / 100 | 100 / 100 |
| LCP mobile | 6,2–6,8 s | 6,0–6,1 s | **5,9 s** |
| LCP desktop | 1,6–1,8 s | 1,1–1,3 s | 1,1–1,2 s |
| FCP mobile | 3,1–3,7 s | 3,1–4,2 s | 3,1–4,2 s |
| FCP desktop | 0,7–0,9 s | 0,9–1,1 s | 0,9–1,1 s |
| TBT mobile / desktop | 50–110 / 0 ms | 50–150 / 0 ms | 50–100 / 0 ms |
| CLS | ≤ 0,005 | ≤ 0,008 | 0,003 |
| Żądania sieciowe | 27 | 27 | **25** |
| Fonty | 7 plików, 102 KB | 7 plików, 103 KB | **5 plików, 78 KB** |
| Obrazy | 676 KB | 676 KB | 676 KB |
| Pobrania zdjęcia hero | 1 × `w=800` | 1 × `w=800` | 1 × `w=800` |
| JS pobrany przez HOME | 332 KB | 332 KB | 332 KB |

Lighthouse mobile emuluje ekran 412 px przy DPR 1,75, więc `w=800` to właściwy plik i w żadnym wariancie zdjęcie nie pobiera się dwa razy.

### Co pokazuje rozbicie LCP (mobile)

| Faza LCP | v0 | v2 |
|---|---|---|
| TTFB | 483 ms | 479 ms |
| Opóźnienie startu pobierania | **3105 ms** | **377 ms** |
| Pobieranie zdjęcia | 2464 ms | 2890 ms |
| Opóźnienie renderu | 517 ms | **2172 ms** |

Preload zadziałał: zdjęcie zaczyna się pobierać razem z JS, a nie po nim. Zdjęcie jest jednak gotowe wcześniej, niż strona może je pokazać. React renderuje HOME dopiero po pobraniu i wykonaniu ok. 330 KB JS (CPU ×4), więc LCP na telefonie jest teraz ograniczony czasem wykonania JS (FCP ≈ 3,1 s). Na desktopie preload podniósł wynik z 91–93 do 94–97.

## 9. Kolejne możliwości (nie zrealizowane)

| Opcja | Koszt | Ryzyko | Oczekiwany efekt |
|---|---|---|---|
| C. Odroczenie Firestore (asynchroniczne `subscribe*`, ok. 12 plików) | wysoki | wysokie: zmiana API, wyścigi przy odsubskrybowaniu, przebudowa testów hooków | JS do pierwszego renderu ≈ 220–230 KB, FCP/LCP mobile szacunkowo −0,5–1 s; HOME nadal pobiera ≈ 330 KB, bo lista ogłoszeń potrzebuje Firestore |
| E. Statyczny HTML hero w `index.html` (prerender sekcji hero, React przejmuje ją po starcie) | średni | średnie: dwa źródła treści hero, ryzyko migotania przy hydratacji (aplikacja nie używa SSR) | FCP i LCP mobile niezależne od JS – największa szansa na Performance mobile > 90 |
| F. Mniejsze zdjęcia kategorii (`srcset`, warianty 320 px) | niski | niskie | −400–500 KB obrazów; mały wpływ na wynik (poza ekranem) – **błędna ocena, patrz sekcja 13** |
| G. Zmiana metryki 200 KB (np. „JS do pierwszego renderu bez Firestore”) | – | wymaga zgody (zmiana kryterium) | – |

Bez C lub E kryteria #79 dla telefonu nie zostaną spełnione.

## 10. Testy etapu 3

- `src/components/home/heroPreload.test.ts` (nowy, czerwony przed zmianą): preload w `index.html` ma ten sam `srcset` i `sizes` co `<img>`, `fetchPriority = 'high'` i działa tylko na `/`.
- `e2e/hero-image.spec.ts` (nowy, 3 testy, zielone): na telefonie (375 px → `w=480`) i desktopie (1440 px → `w=800`) zdjęcie pobiera się **raz**, właściwy plik jest wyświetlony (`currentSrc`), ma `fetchpriority="high"` i nie ma `loading="lazy"`; MARKETPLACE i logowanie nie mają preloadu ani nie pobierają zdjęcia.
- `tsc -b` 0, ESLint 0, Vitest 104 pliki / 1654 testy, `npm run build` OK.
- E2E regresji (przeglądanie, deep link, telefon, 404, profil, dodawanie ogłoszenia, axe): 24/25.
  - Jedyna porażka to `accessibility.spec.ts` → profil: licznik „(0)” w nieaktywnej zakładce „Sprzedane” ma kontrast **3,41:1** (`text-muted` z `opacity-80`, `MyListingsSection.tsx`). Błąd powtarza się w każdym przebiegu. **Naprawione w #83**, zob. [audyt Sprintu 6](sprint-6-audit.md).
  - Nie wynika z #79: plik nie zmienił się od #77. Test z #78 przechodził wcześniej, bo axe mierzył profil, zanim zakładki się wyrenderowały (pokazują się dopiero po wczytaniu ogłoszeń).
  - To rzeczywisty problem dostępności spoza zakresu #79 – do osobnej poprawki.

## 11. Stan kryteriów po etapie 3 (historyczny)

| Kryterium | Stan |
|---|---|
| Początkowy bundle JS < 200 KB gzip | ❌ 329 KB do pierwszego renderu, 332 KB pobrane przez HOME, 409,6 KB łącznie |
| Lighthouse > 90 w trzech kategoriach | ❌ telefon: Performance 68–72; ✅ desktop: Performance 94–97 (9/9 przebiegów etapu 3 z preloadem); Accessibility i Best Practices 100 |
| Brak regresji | ✅ dla zmian #79 (Vitest, E2E); ⚠️ axe wykrył wcześniejszy problem kontrastu w profilu (sekcja 10) |

## 12. Eksperyment – HOME w HTML przed startem JS

### Rozwiązanie

- `src/prerender/renderHome.tsx` renderuje „/” (`renderToString`) z **tych samych** tras (`routes`), magazynu (`store`) i komponentów, przez `createStaticHandler` / `StaticRouterProvider` z React Routera. Drugiego źródła treści hero nie ma.
- `scripts/prerender-home.mjs` uruchamia po `vite build` serwer Vite w trybie middleware (`ssrLoadModule`) i wstawia wynik do `dist/index.html` w `<div data-prerender="home">` wewnątrz `#root`.
- Klient bez zmian: `createRoot` zastępuje ten HTML identycznym markupem. Nie ma hydratacji, więc nie ma też błędów hydratacji. Efekty (Firebase) na serwerze się nie wykonują, więc HTML pokazuje ten sam pierwszy stan co przeglądarka: niezalogowany nagłówek i szkielety ogłoszeń.
- W `<head>` skrypt dodaje klasę `prerender-off` na każdej ścieżce innej niż `%BASE_URL%`, a styl ją ukrywa przed pierwszym malowaniem. Ścieżka bazowa pochodzi z Vite, więc rozwiązanie działa też przy wdrożeniu w podkatalogu (GitHub Pages).
- Krok nie jest podłączony do `npm run build`. Był uruchamiany ręcznie na buildzie pomiarowym.

### Sprawdzenie w Chromium (375 px, build produkcyjny)

| | `/` | `/marketplace` | `/auth/login` |
|---|---|---|---|
| Bez JS | hero i `h1` widoczne | – | – |
| Pierwsza klatka | HOME | pusta (pierwsza wersja z usuwaniem HTML skryptem po `#root` pokazywała w niej HOME – poprawione stylem w `<head>`) | pusta |
| Po starcie | jeden `h1`, HTML zastąpiony | właściwa strona | właściwa strona |
| CLS | 0,001 | 0,079 – tyle samo bez prerenderu (skeleton → karty) | 0 |
| Błędy konsoli | brak | brak | brak |

### Lighthouse – HOME (3 przebiegi, naprzemiennie)

| | v2 (preload + fonty) | v3 (v2 + prerender) |
|---|---|---|
| Performance mobile | 68 / 68 / 73 | 73 / 69 / 70 |
| Performance desktop | 96 / 96 / 96 | 95 / 95 / 95 |
| Accessibility / Best Practices | 100 / 100 | 100 / 100 |
| FCP mobile | 3,2–4,2 s | 3,1–3,6 s |
| LCP mobile | 5,5–5,9 s | 5,4–6,0 s |
| FCP / LCP desktop | 0,9 / 1,2 s | 0,7–0,9 / 1,4–1,5 s |
| TBT mobile | 60 ms | 90–130 ms |
| CLS | ≤ 0,008 | ≤ 0,003 |
| JS pobrany | 332 KB | 332 KB |
| HTML dokumentu | 1,2 KB | 6,1 KB |

**Wniosek:** brak mierzalnej poprawy, a różnice mieszczą się w szumie. W niesymulowanym przebiegu Chrome maluje HOME po ok. 0,5 s w obu wariantach. Lighthouse w trybie symulacji („Slow 4G”, CPU ×4) wyznacza FCP z łańcucha zasobów blokujących renderowanie. Największy z nich to arkusz Google Fonts z innej domeny (szacunek ≈ 0,86–0,89 s) plus CSS aplikacji. Prerender tego łańcucha nie skraca. Na desktopie LCP jest nawet trochę gorszy (większy HTML).

**Decyzja:** eksperyment wycofany, kod usunięty (`src/prerender/`, `scripts/prerender-home.mjs`, styl i skrypt w `index.html`). Wymaga osobnego kroku builda i modułu do renderowania, a nie daje zysku. Kolejna mała opcja to fonty hostowane razem z aplikacją (`@font-face` w CSS, pliki `woff2` w `public/`). Usuwa ona blokujący arkusz z innej domeny i jedno nowe połączenie. Licencja: fonty Google są na OFL, więc można je hostować samodzielnie.

## 13. Etap 4 – weryfikacja diagnozy, fonty lokalne, zdjęcia kategorii, leniwe trasy

### Weryfikacja diagnozy

Ten sam build (stan po etapie 3), Lighthouse mobile, z zablokowanymi wybranymi zasobami (`--blocked-url-patterns`), 3 przebiegi na wariant:

| Zablokowane | Performance | FCP | LCP |
|---|---|---|---|
| nic | 69 / 72 / 68 | 3,2–4,2 s | 5,9–6,0 s |
| Google Fonts | 75 / 75 / 75 | 3,1–3,2 s | 5,0 s |
| zdjęcia kategorii | 70 / 72 / 72 | 3,9–4,2 s | 4,9–5,0 s |
| oba | 81 / 81 / 81 | 3,1 s | 3,9–4,0 s |

Dwie wcześniejsze oceny były błędne:

- **Google Fonts** kosztowały ok. 1 s LCP, a nie „0 ms”.
- **Zdjęcia kategorii** (580 KB) też kosztowały ok. 1 s LCP. Mimo `loading="lazy"` Chrome pobiera je od razu, bo sekcja jest blisko ekranu. Na telefonie zajmują łącze razem ze zdjęciem hero i JS. Pliki miały 640 px przy wyświetlanych 158 px.

Pozostała część (ok. 3 s FCP) to JavaScript.

### Zmiany

| Wariant | Zmiana | Pliki |
|---|---|---|
| f0 | punkt odniesienia: stan po etapie 3, prerender usunięty | – |
| f1 | f0 + fonty WOFF2 z aplikacją: te same pliki, które serwuje Google (Manrope zmienny 400–700, DM Serif Display 400 – kursywa dodana w f6, Bodoni Moda 700; latin i latin-ext, logo tylko latin), `font-display: swap`. Adresy względne, więc Vite dodaje ścieżkę bazową i hash. Licencje OFL obok plików. | `src/styles/fonts.css`, `src/assets/fonts/`, `globals.css`, `index.html` |
| f2 | f1 + wariant 360 px zdjęć kategorii (592 → 141 KB), `srcset` i `sizes` | `public/images/categories/*-360.webp`, `categories.ts`, `CategoryShowcase.tsx` |
| f4 | f2 + MARKETPLACE, PRODUCT DETAILS i PROFILE ładowane na żądanie, tym samym mechanizmem co LOGIN (`lazy` + `hydrateFallbackElement`, błędy łapie `RouteError`) | `src/routes.tsx` |

### Wyniki – HOME, 3 przebiegi, naprzemiennie

| Mobile | f0 | f1 | f2 | f4 |
|---|---|---|---|---|
| Performance | 68 / 68 / 72 | 74 / 74 / 71 | 79 / 77 / 77 | **77 / 82 / 80** |
| FCP | 3,6–4,2 s | 3,0–3,5 s | 3,0–3,6 s | **3,0 s** |
| LCP | 5,5–6,0 s | 5,4–5,9 s | 4,4–4,5 s | **4,0–4,8 s** |
| TBT | 41–70 ms | 42–73 ms | 58–60 ms | 44–77 ms |
| CLS | 0,000 | ≤ 0,003 | ≤ 0,003 | 0,003 |
| Żądania | 25 | 24 | 24 | **23** |
| Obrazy | 676 KB | 676 KB | 236 KB | **236 KB** |
| Fonty | 78 KB | 79 KB | 79 KB | 79 KB |
| JS pobrany | 332 KB | 332 KB | 332 KB | **309 KB** |

| Desktop | f0 | **f4** |
|---|---|---|
| Performance | 97 / 96 / 96 | **99 / 98 / 99** |
| FCP / LCP | 0,9–1,0 / 1,0–1,2 s | **0,7–0,8 / 0,9–1,0 s** |
| CLS | 0,003 | ≤ 0,008 |

Accessibility i Best Practices: 100 we wszystkich przebiegach. Seria używa `--max-wait-for-load=20000` dla każdego wariantu, bo stałe połączenie Firestore nie daje „ciszy w sieci”.

### Stan końcowy (f6 = f4 + prawdziwa kursywa nagłówka)

Zrzut ekranu pokazał, że po etapie 3 przeglądarka sztucznie pochylała „drugie życie”. Plik kursywy DM Serif Display (jak przed #79) wrócił, a `scripts/fonts.test.mjs` go pilnuje. Kosztuje 2 żądania i ok. 35 KB na HOME. Osobna seria, naprzemiennie:

| | f4 mobile | **f6 mobile (obecny kod)** | **f6 desktop (obecny kod)** |
|---|---|---|---|
| Performance | 79 / 78 / 80 | **77 / 75 / 80** | **99 / 97 / 98** |
| FCP | 3,0–3,4 s | 2,8–3,3 s | 0,7–0,8 s |
| LCP | 4,3 s | 4,5–4,9 s | 0,9–1,2 s |
| TBT / CLS | 46–99 ms / 0,003 | 44–66 ms / ≤ 0,003 | 0 ms / ≤ 0,006 |
| Żądania / fonty | 23 / 79 KB | 25 / 114 KB | 25 / 114 KB |

### JavaScript (gzip)

| | Etap 3 | Etap 4 |
|---|---|---|
| Do pierwszego renderowania | 329,0 KB | **306,9 KB** |
| Pobrany przez HOME (transfer) | 332 KB | **309 KB** |
| Cała aplikacja | 409 KB | 417 KB (więcej osobnych plików) |

### Kontrola: rzeczywiste spowolnienie i ponowny pomiar prerenderu

Domyślny Lighthouse *symuluje* wolną sieć. Z faktycznym spowolnieniem (`--throttling-method=devtools`, 2 przebiegi):

| | f0 | f4 | f5 = f4 + prerender (tylko katalog tymczasowy) |
|---|---|---|---|
| Performance | 71 / 73 | 74 / 73 | 80 / 72 |
| FCP | 4,4–4,7 s | 4,4–4,5 s | **2,1–2,2 s** |
| LCP | 4,4–4,7 s | 4,4–4,5 s | **3,8 s** |
| TBT | 13–52 ms | 0–31 ms | 285–565 ms |

- Zysk f0 → f4 widać w trybie symulowanym, a przy faktycznym spowolnieniu mieści się w szumie: tam o pierwszym widoku decyduje JS.
- Prerender skraca **rzeczywisty** czas do pierwszego widoku o połowę, choć w trybie symulowanym daje ten sam wynik (78 / 80 / 80). Kosztem jest wyższy TBT. Nie daje > 90.

### Stan kryteriów #79

| Kryterium | Stan |
|---|---|
| Początkowy JS < 200 KB gzip | ❌ 307 KB |
| Lighthouse > 90 w trzech kategoriach | ❌ telefon: Performance 75–80; ✅ desktop 97–99; ✅ Accessibility i Best Practices 100 |
| Leniwe trasy i zdjęcia | ✅ na starcie jest tylko HOME, strona 404 i widok błędu |
| Brak regresji | ✅ nie znaleziono regresji z #79 (testy niżej); ⚠️ E2E nie jest w całości zielone: wcześniejszy błąd kontrastu i niestabilność #70 |

### Testy etapu 4

- `tsc -b` 0, ESLint 0, Vitest 105 plików / 1665 testów, `npm run build` OK.
- Nowe testy, czerwone przed zmianą: `scripts/fonts.test.mjs`, `categoryImageSrcSet` w `categories.test.ts`, leniwe trasy w `routes.test.tsx`. Dwa istniejące testy MARKETPLACE w `routes.test.tsx` czekają teraz na załadowanie strony (`findByRole`), asercje bez zmian.
- Nowy `e2e/startup-assets.spec.ts`: trzy kroje ładują się z aplikacji, brak żądań do Google, telefon pobiera tylko zdjęcia 360 px. Atrapa Google Fonts w `e2e/fixtures/base.ts` jest już niepotrzebna i została usunięta, więc E2E działają na prawdziwych fontach.
- Po przywróceniu kursywy: `responsive`, `hero-image` i `startup-assets` 13/13.
- Pełne E2E (przed przywróceniem kursywy): **86/89**. Porażki: axe na profilu (kontrast, niżej) oraz `listing-mobile` i `mobile` → „header photo”.
- Dwie ostatnie sprawdzone na kopiach w katalogu tymczasowym, po 12 uruchomień: kod sprzed #79 (`HEAD`) – **7 porażek**, obecny – **3**, obecny ze starą atrapą fontów – 4. Ślad pokazał, że zawisają naraz wszystkie żądania przeglądarki (Unsplash, Firestore, Vite). To niestabilność środowiska (#70), nie regresja. Timeoutów nie zmieniano.
- Skutek uboczny leniwych tras: przejście do MARKETPLACE, ogłoszenia i profilu za pierwszym razem pobiera kod strony (5–10 KB gzip), z paskiem ładowania.

### Osobny problem dostępności (nie z #79)

Licznik „(0)” w nieaktywnej zakładce profilu (`MyListingsSection.tsx`, `text-muted` z `opacity-80`) ma kontrast 3,41:1 przy wymaganych 4,5:1. Istnieje od #57/#77. **Naprawione w #83**, zob. [audyt Sprintu 6](sprint-6-audit.md).

### Ścieżki zasobów pod GitHub Pages (dla #84)

Sprawdzone na buildzie z `--base /marketplace-app/` w Chromium. Wdrożenie nie jest częścią #79.

| Zasób | Stan |
|---|---|
| JS, CSS, fonty WOFF2, ikona | ✅ mają ścieżkę bazową, brak błędów 404 |
| Preload hero (`%BASE_URL%`) | ✅ działa na HOME w podkatalogu |
| Router (`createBrowserRouter` w `App.tsx`) | ❌ nie ma `basename`, więc w podkatalogu HOME pokazuje „Nie znaleziono strony” |
| Zdjęcia z `public/images` (`categories.ts`, `mockListings.ts`) | ❌ adresy `/images/…` dają 404 w podkatalogu; dotyczy też nowych plików `-360.webp` |
| Wejście wprost na np. `/marketplace` | ❌ GitHub Pages nie ma przekierowania SPA, potrzebne np. `404.html` |

Trzy ostatnie punkty istniały przed #79 i należą do #84.

## 14. Przegląd przed code review

### Poprawki z przeglądu

- **Błąd wprowadzony przez dynamiczne ładowanie Storage:** gdy kodu Storage nie dało się pobrać, zapis ogłoszenia pokazywał surowy komunikat przeglądarki („Failed to fetch dynamically imported module…”). Teraz jest to „Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.”. Test `listingsServiceStorageLoad.test.ts` był czerwony przed poprawką.
- Uporządkowane importy limitów w `authSchemas.ts` i `profileSchema.ts` oraz komentarz w `routes.tsx`.
- Nowy `e2e/lazy-routes.spec.ts`: MARKETPLACE, PRODUCT DETAILS i PROFILE otwarte wprost z adresu i po odświeżeniu; nieudane pobranie kodu strony pokazuje `RouteError` z nagłówkiem aplikacji, a „Spróbuj ponownie” przywraca stronę.

### Zakres PR

| Zmiana | Pliki |
|---|---|
| Auth bez kodu popupów | `firebase.ts`, `firebase.test.ts` |
| Storage na żądanie | `firebaseStorage.ts`, `storageService.ts`, `avatarService.ts`, `listingsService.ts` i testy |
| zod poza startem | `profileLimits.ts`, `authSchemas.ts`, `profileSchema.ts`, `usersService.ts`, `useUserProfile.ts`, `ProfileRepairNotice.tsx`, `profileContent.ts` |
| Zdjęcie hero | `index.html`, `homeContent.ts`, `HomeHero.tsx`, `heroPreload.test.ts`, `Home.test.tsx`, `hero-image.spec.ts` |
| Fonty lokalne | `src/assets/fonts/`, `fonts.css`, `globals.css`, `index.html`, `fonts.test.mjs`, `e2e/fixtures/base.ts` |
| Zdjęcia kategorii | 7 × `*-360.webp`, `categories.ts`, `CategoryShowcase.tsx`, `categories.test.ts`, `image-credits.md`, `startup-assets.spec.ts` |
| Leniwe trasy | `routes.tsx`, `routes.test.tsx`, `lazy-routes.spec.ts` |

### Tylko eksperymenty (nie ma ich w kodzie)

- Prerender HOME: `src/prerender/`, `scripts/prerender-home.mjs` oraz styl i skrypt w `index.html`. Wyszukiwanie nie znajduje żadnych pozostałości; `package.json`, lockfile i `vite.config.ts` są bez zmian.
- Usunięcie kursywy DM Serif Display (etap 3), cofnięte w etapie 4.
- Blokowanie zasobów w Lighthouse i ponowny pomiar prerenderu: tylko w katalogu tymczasowym.

### Końcowa weryfikacja (26.12.2026)

| Sprawdzenie | Wynik |
|---|---|
| `tsc -b` / ESLint | 0 / 0 |
| Vitest | 106 plików, 1666/1666 |
| `npm run build` | OK; JS na starcie **307,0 KB**, łącznie 416,8 KB gzip |
| E2E (pełny zestaw) | **96/97** |
| Lighthouse mobile (3 przebiegi) | Performance **78 / 75 / 79**, LCP 4,5–5,0 s |
| Lighthouse desktop (3 przebiegi) | Performance 97 / 98 / 98 |
| Accessibility / Best Practices | 100 / 100 |

Lighthouse zmierzono przed dodaniem wczesnego pobierania kodu profilu. Ta poprawka działa tylko na stronach logowania i rejestracji, a JS na starcie się nie zmienił.

**Jedyna porażka E2E to istniejący błąd aplikacji, nie z #79:** kontrast licznika „(0)” w nieaktywnej zakładce profilu (3,41:1, `MyListingsSection.tsx`). **Naprawione w #83**, zob. [audyt Sprintu 6](sprint-6-audit.md).

### Rejestracja i leniwy PROFILE

- **Poprawione:** przekierowanie po rejestracji czekało na pobranie kodu PROFILE. Strony logowania i rejestracji pobierają go teraz z wyprzedzeniem (`routes.tsx`, testy w `lazy-routes.spec.ts`, czerwone przed poprawką).
- **Niestabilność na serwerze deweloperskim:** test rejestracji powtarzany seriami padał na obu wersjach: 13/30 na obecnym kodzie, 7/30 na kodzie sprzed #79. W śladach żądania do lokalnych serwerów (emulatory, a na obecnym kodzie także Vite) zostają bez odpowiedzi, co pasuje do #70. Obecny kod może trafiać na to częściej, bo Vite podaje leniwą stronę jako wiele osobnych plików, pobieranych już po starcie aplikacji.
- **Build produkcyjny:** po 15 rejestracji z odświeżeniem na każdej wersji, na przemian. Zero porażek, mediana 283 i 319 ms (obecny kod) oraz 370 i 300 ms (sprzed #79), maksimum 452 ms. Nie widać regresji dla użytkownika.

### Przeniesione do #84

- ❌ JS na starcie < 200 KB gzip (jest 307 KB).
- ❌ Lighthouse Performance > 90 na telefonie (jest 75–80).
- Ścieżki zasobów, `basename` i wejście wprost na podstronę, jeśli hostingiem będzie GitHub Pages.

## Aktualizacja z #84: Firestore po pierwszym renderze (29.12.2026)

Kod Firestore jest pobierany dopiero po pierwszym renderze. Kryterium „JS na starcie < 200 KB gzip” jest spełnione.

| Pomiar | Przed | Po |
|---|---|---|
| JS na starcie: `index.html`, `modulepreload` i wszystkie importy statyczne (gzip) | 314,5 kB (307,2 KiB) | **170,8 kB (166,8 KiB)** |
| JS pobrany przed pierwszym renderem w Chromium | 314,5 kB | **170,8 kB** |
| Cały JS pobrany przez HOME | 314,5 kB | 316,2 kB |
| First Contentful Paint | 2320 ms | **1576 ms** |

- Pomiar w przeglądarce: mediana z 5 wejść na HOME, ekran telefonu, sieć 1,6 Mb/s z opóźnieniem 150 ms, procesor spowolniony 4 razy, bez zdjęć z zewnątrz. To nie jest wynik Lighthouse.
- Sam odroczony import nie wystarczył: grupa `firestore` w `vite.config.ts` (#83) zabierała wspólny kod Firebase, z którego korzysta Auth, więc start nadal pobierał 311,5 kB. Grupa została usunięta, a `npm run check:start-js` wykrywa taki powrót.
- Lighthouse na telefonie nie był ponownie mierzony. To kryterium (> 90) pozostaje otwarte.

## Aktualizacja z #84: zdjęcie główne, fonty i kontrola w CI (29.12.2026)

**Pomiary lokalne:** build z emulatorami Firebase w WSL, Lighthouse 12, HOME, 60 ogłoszeń. To nie są wyniki produkcyjne. Ostateczny pomiar należy zrobić na publicznym adresie po wdrożeniu.

### Zmiany

- **Zdjęcie główne** jest w aplikacji (`public/images/home/`): AVIF, 480–1440 px. Bez zapasu WebP: każda przeglądarka obsługiwana przez Tailwind 4 pokazuje AVIF, a `<picture>` powodował w WebKit pobranie obu plików. `sizes` podaje rzeczywistą szerokość zdjęcia. Na telefonie z pomiaru plik ma 36,7 kB zamiast 98,5 kB, a obce połączenie zniknęło.
- **Przeskok układu po wczytaniu fontów** (CLS 0,138), wcześniej nieopisany. Przy ok. 412 px font decydował, czy przyciski mieszczą się w jednym rzędzie, i zdjęcie zmieniało położenie o 62 px. Teraz łamanie jest ustalone wprost, a do czasu wczytania Manrope tekst pokazuje font urządzenia o dopasowanej szerokości.
- **CI:** zadanie `build` uruchamia `npm run check:start-js`.

### Wyniki

Wersje mierzono na przemian w tej samej serii. „Po” to kod końcowy.

| | Przed | Po |
|---|---|---|
| Telefon, sieć symulowana (domyślny tryb Lighthouse), 3 przebiegi | 69 / 54 / 60 | 53 / 57 / 58 |
| LCP w tej serii | 3,7–4,8 s | 4,8 s |
| Telefon, rzeczywiste spowolnienie, 2 przebiegi | 80 / 85 | **89 / 90** |
| LCP w tej serii | 3,0–3,2 s | 2,9 s |
| CLS na telefonie | do 0,138 | **≤ 0,001** |
| Komputer, 2 przebiegi | 99 / 99 | 99 / 99 |
| JS na starcie | 170,9 kB | 171,7 kB (nowsze Firebase i Vite) |
| Cały JS na HOME (transfer) | 318,4 kB | 322,0 kB |

Kryterium > 90 na telefonie **nadal nie jest spełnione**. W trybie symulowanym nie widać poprawy. We wcześniejszej serii, przed zamianą `<picture>` na `<img>`, było 68 / 70 / 72 przed zmianą i 73 / 67 / 74 po niej, czyli różnice mieszczą się w wahaniach pomiaru (TBT 117–920 ms). Zdjęcie jest gotowe wcześniej, ale na ekran trafia dopiero po wykonaniu JavaScriptu.

### Sprawdzone i odrzucone

| Próba | Wynik |
|---|---|
| Firestore dopiero po zdarzeniu `load` | 71–72, bez poprawy |
| Preload fontu Manrope | 69–76 w sieci symulowanej, 84–87 przy rzeczywistym spowolnieniu; bez poprawy |
| HOME w HTML przed startem JS | 72–84 i 84–86; FCP krótszy o ok. 0,8–1 s, TBT wyższy przy rzeczywistym spowolnieniu. Wymaga osobnego kroku builda. Wracamy do tego tylko, jeśli potwierdzą to pomiary na publicznym adresie. W tej serii wersja bez zmiany miała 56–80 i 85–88 |
