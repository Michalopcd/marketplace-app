# Audyt responsywności – Sprint 6

**Issue:** #77
**Data:** 2026-12-22
**Środowisko:** lokalne emulatory projektu `demo-now-marketplace` (Auth, Firestore, Storage) i Vite w trybie `e2e`; Playwright (Chromium). Żadnych operacji na produkcyjnym Firebase.

**Jak sprawdzano:** w prawdziwej przeglądarce (Chromium sterowany przez Playwright), automatycznie, przy szerokościach 375 × 812, 768 × 1024 i 1440 × 900 px. Dla każdej strony i szerokości test `e2e/responsive.spec.ts`:

- porównuje `scrollWidth` dokumentu z szerokością okna (poziome przewijanie),
- szuka widocznych elementów wystających poza prawą krawędź; pomija tylko treść w kontenerach przewijanych celowo (`overflow-x: auto/scroll`, np. pasek kategorii) oraz obrazy przycinane przez galerię i karty,
- szuka tekstu szerszego niż jego pole (`scrollWidth > clientWidth`), także ukrytego przez rodzica z `overflow: hidden/clip`; pomija celowe skracanie (`text-overflow: ellipsis`, `line-clamp`) i tekst ukryty wizualnie (`sr-only`),
- mierzy przyciski, pola i linki: cel dotykowy ≥ 44 × 44 px. Liczy się faktyczny obszar kliknięcia: cała etykieta checkboxa/radio, obramowane pole ceny, cała karta przy linku rozciągniętym przez `::after`. Pomija linki w środku zdania (wyjątek WCAG 2.5.8) i elementy ukryte (`aria-hidden`, `inert`, `tabindex="-1"`),
- przed pomiarem sprawdza konkretną treść strony (nagłówek i kluczowy element) oraz brak widoku błędu „Coś poszło nie tak” (#76), więc strona błędu nie przejdzie jako poprawna,
- zapisuje zrzut całej strony w raporcie Playwright.

Zrzuty po poprawkach obejrzano ręcznie (m.in. szczegóły ogłoszenia i MARKETPLACE na 375 px – `sprint-6-responsive/`). Audyt nie obejmuje czytnika ekranu ani ręcznego przeglądu wszystkich kryteriów WCAG (to zakres #78).

## 1. Sprawdzone widoki

| Widok | Adres / stan | 375 | 768 | 1440 |
|---|---|---|---|---|
| HOME | `/`, pusty i z ogłoszeniem o długim tytule | ✅ | ✅ | ✅ |
| MARKETPLACE | z ogłoszeniem, pusty wynik wyszukiwania, filtr Mody z podkategoriami | ✅ | ✅ | ✅ |
| Szuflada filtrów | otwarta, Moda zaznaczona; Escape | ✅ | ✅ | – (panel boczny) |
| Menu mobilne | otwarte; Escape | ✅ | – (pełna nawigacja od 768 px) | – |
| Szczegóły ogłoszenia | długi tytuł, 3 zdjęcia, galeria | ✅ | ✅ | ✅ |
| Ogłoszenie nie istnieje | `/product/nie-ma-takiego` | ✅ | ✅ | ✅ |
| LOGIN, REGISTER | formularze | ✅ | ✅ | ✅ |
| PROFILE, EDIT PROFILE | z ogłoszeniem o długim tytule | ✅ | ✅ | ✅ |
| Dodawanie ogłoszenia | pusty formularz | ✅ | ✅ | ✅ |
| Edycja ogłoszenia | 3 zdjęcia, długi tytuł | ✅ | ✅ | ✅ |
| FAVORITES | pusta lista i lista z kartą | ✅ | ✅ | ✅ |
| 404 | nieznany adres | ✅ | ✅ | ✅ |

Toasty i widok `RouteError` (#76) sprawdzono w przeglądarce przy 375, 768 i 1440 px podczas weryfikacji #76 (długi komunikat zawija się, brak poziomego przewijania). W tym audycie nie były mierzone ponownie.

## 2. Znalezione problemy i poprawki

| # | Problem (przed poprawką) | Przyczyna | Poprawka |
|---|---|---|---|
| 1 | Szczegóły ogłoszenia: poziome przewijanie na **375, 768 i 1440 px** przy tytule z długim słowem | nagłówek `h1` i ostatni element breadcrumbu nie łamały słów | `[overflow-wrap:anywhere]` w `h1` i w bieżącym elemencie breadcrumbu (`src/pages/ProductDetails.tsx`) |
| 2 | HOME i MARKETPLACE na 375 px: tytuł karty wystawał poza kartę i ekran | jak wyżej, w nagłówku karty | `[overflow-wrap:anywhere]` w nagłówku `ProductCard` (karta jest też w Ulubionych i na profilu) |
| 3 | Edycja ogłoszenia na 1440 px: przyciski „Usuń: zdjęcie N” miały 35 × 44 px | przy `lg:grid-cols-5` kafelek ma ok. 130 px, a trzy przyciski po 44 px się nie mieszczą, więc flex je ściskał | maks. 4 kafelki w rzędzie (`src/components/listing-form/ImageUpload.tsx`) |
| 4 | Podkategorie Mody w filtrach: wysokość 40 px | wariant `compact` miał `min-h-10` | `min-h-11` w obu wariantach; mniejszy pozostał tylko tekst (`src/components/marketplace/Filters.tsx`) |
| 5 | Szczegóły ogłoszenia: poziome przewijanie na 375, 768 i 1440 px przy opisie z długim ciągiem bez spacji (np. wklejony link) | akapit opisu nie łamał słów | `[overflow-wrap:anywhere]` w opisie (`ProductDetails.tsx`) |
| 6 | Breadcrumb (od 768 px): linki „Marketplace” i kategorii miały 16 px wysokości | linki tekstowe bez minimalnego obszaru | `inline-flex min-h-11 min-w-11`; ujemny margines listy (`-my-3.5`) zachowuje dotychczasowe odstępy (`ProductDetails.tsx`) |
| 7 | Profil: przełącznik „Aktywne / Sprzedane” 40 px wysokości, link „Edytuj” 39 px szerokości | `min-h-10`; krótki tekst bez minimalnej szerokości | `min-h-11` przycisków, `min-w-11` linku (`src/components/profile/MyListingsSection.tsx`) |
| 8 | Zdjęcia w formularzu: przy węższym formularzu (np. 1024 px, obok kart „Status” i „Usuwanie”) kafelek mógł być za wąski na trzy przyciski 44 px | liczba kolumn zależała od szerokości okna, a nie formularza | siatka `repeat(auto-fill, minmax(9.5rem, 1fr))` – tyle kafelków, ile mieści się po ≥ 152 px; przyciski z `shrink-0` (`ImageUpload.tsx`) |

Problemy 1–3 i 5–7 zostały wykryte testem przed poprawką (test był czerwony) i potwierdzone po niej. Problem 4 wynika z analizy kodu; test podkategorii dodano razem z poprawką. Problem 8 wynika z obliczeń szerokości (3 × 44 px + odstępy = 146 px); test z pięcioma zdjęciami (375, 768, 1024, 1440 px) dodano razem z poprawką, więc nie widziano go czerwonego.

**Fałszywe alarmy wcześniejszych wersji testu** (nie wymagały zmian): checkboxy filtrów 18 × 18 px (klikalna jest cała etykieta o wysokości 44 px), pola ceny 42 px (obramowane pole wokół nich ma 44 px) oraz etykiety „Szukaj” i „Sortuj” ukryte wizualnie na telefonie (`max-md:sr-only`, `max-sm:sr-only`). Pomiar w teście uwzględnia teraz te przypadki.

## 3. Wyniki ponownej kontroli

- `e2e/responsive.spec.ts`: 8 testów (strony publiczne; filtr Mody; szuflady na 375 i 768 px; ogłoszenie, MARKETPLACE i ulubione z długim tytułem; profil i formularze; szczegóły z długim tytułem i opisem; edycja z pięcioma zdjęciami) – wszystkie zielone.
- Zrzuty po poprawkach obejrzano: breadcrumb i opis na 768 px, siatka pięciu zdjęć na 1024 px (3 kafelki w rzędzie, przyciski w całości).
- Pozostałe wyniki (TypeScript, ESLint, Vitest, build, E2E przepływów) – w podsumowaniu Issue #77.

## 4. Ograniczenia

- Jedna przeglądarka (Chromium). Firefox i WebKit sprawdzono w #83, zob. [audyt Sprintu 6](sprint-6-audit.md).
- Stany ładowania (szkielety) widać tylko przez ułamek sekundy, więc nie zostały zmierzone; ich układ powtarza układ gotowych kart i stron.
- Vitest (jsdom) nie liczy układu, dlatego poprawki CSS są sprawdzane tylko w Playwright; istniejące testy komponentów potwierdzają brak regresji zachowania.
- Ostrzeżenia Firestore „Could not reach backend” w logach E2E to znany problem #70 – nie ukrywano ich i nie zmieniano timeoutów.
