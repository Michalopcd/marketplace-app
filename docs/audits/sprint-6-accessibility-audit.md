# Sprint 6 – audyt dostępności (WCAG 2.1 AA)

**Issue:** #78 · **Branch:** `feature/issue-78-accessibility-audit` · **Data:** 22.12.2026

## 1. Zakres

Widoki sprawdzone w Chromium (Playwright, emulatory Firebase) przy 375, 768 i 1440 px:

| Obszar | Widoki / stany |
|---|---|
| Publiczne | HOME, MARKETPLACE (z ogłoszeniami i bez wyników), szczegóły ogłoszenia z galerią, brak ogłoszenia, 404 |
| Konto | logowanie, rejestracja (także z błędami formularza), profil, edycja profilu, ulubione (puste i z kartą) |
| Ogłoszenia | dodawanie (także z błędami), edycja, Toast po zapisie, dialog usuwania |
| Nawigacja | menu mobilne, szuflada filtrów, filtry i sortowanie w panelu bocznym |

## 2. Narzędzia i metoda

1. **axe-core** (`@axe-core/playwright`, nowa zależność deweloperska – patrz niżej) z regułami `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, w tym kontrast tekstu. Test: `e2e/accessibility.spec.ts`. Wyniki każdego widoku są dołączone do raportu Playwright jako JSON.
2. **Testy klawiatury i fokusu**, których axe nie sprawdza: `e2e/keyboard.spec.ts`:
   - link „Przejdź do treści” jako pierwszy przystanek i przeniesienie fokusu do `<main>`;
   - 30 kolejnych przystanków Tab na HOME, MARKETPLACE i logowaniu (375 i 1440 px): każdy musi pasować do `:focus-visible`, wyglądać inaczej niż bez fokusu, być na ekranie i nie zatrzymywać nawigacji (brak pułapki). Wygląd bez fokusu (obrys, cień i ramka elementu, jego `::before`/`::after`, dwóch rodziców i pierwszych dzieci) jest zapisywany przed przejściem klawiszem Tab; pomiar nie wywołuje `blur()` ani `focus()`, więc nie uruchamia obsługi utraty fokusu (np. zamykania menu). Elementy wyrenderowane później muszą mieć własny obrys (element lub pseudoelement);
   - logowanie wyłącznie klawiaturą, z błędami powiązanymi przez `aria-describedby`;
   - filtr kategorii (Spacja) i sortowanie (strzałka) klawiaturą;
   - galeria: przycisk „Następne zdjęcie” i strzałki na miniaturach;
   - dialog usuwania: fokus nie wychodzi poza dialog (Tab / Shift+Tab), Escape zamyka i oddaje fokus przyciskowi;
   - **symulacja reflow**: okno 320 × 256 CSS px (tyle, ile zostaje z 1280 × 1024 przy 400 %) – bez poziomego przewijania. To nie jest test rzeczywistego powiększenia przeglądarki do 400 %;
   - nazwa przycisku konta na 375 / 768 / 1440 px oraz dodanie zdjęcia samą klawiaturą (Enter na strefie otwiera wybór pliku);
   - `prefers-reduced-motion: reduce` – szuflada menu otwiera się bez animacji.
3. **Istniejące testy**: `e2e/auth-a11y.spec.ts`, `e2e/sprint-5-a11y.spec.ts`, `e2e/responsive.spec.ts` (cele dotykowe 44 px) oraz testy RTL komponentów (role, nazwy, Escape, fokus w szufladach i menu konta).
4. **Kontrast elementów nietekstowych** (1.4.11) policzony ręcznie z tokenów w `src/styles/globals.css`.

**Uzasadnienie zależności:** `@axe-core/playwright` (devDependency, nie trafia do bundla) to oficjalna integracja silnika axe, którego używa też Lighthouse. Własna implementacja reguł WCAG byłaby niepełna i trudna w utrzymaniu.

## 3. Znalezione problemy i poprawki

| # | Problem (kryterium WCAG) | Gdzie | Przyczyna | Poprawka |
|---|---|---|---|---|
| 1 | Zagnieżdżone elementy interaktywne – axe `nested-interactive` (4.1.2), poważny | strefa zdjęć w dodawaniu i edycji ogłoszenia | ukryte `<input type="file">` w środku elementu `role="button"` | pole pliku przeniesione obok strefy; etykieta „Zdjęcia” nadal wskazuje to pole (`ImageUpload.tsx`) |
| 2 | Nazwa dostępna nie zawiera widocznego tekstu – axe `label-content-name-mismatch` (2.5.3), poważny | ta sama strefa | `aria-label` z samym zdaniem, a widoczny był też licznik „n/10” | usunięty `aria-label`; nazwą jest widoczny tekst strefy |
| 3 | jw. (2.5.3), poważny | przycisk menu konta (od 1024 px widać inicjał i imię) | `aria-label="Menu konta: Anna"`, a w środku widoczny inicjał awatara | nazwa z treści: ukryty wizualnie przedrostek „Menu konta” + widoczne imię (`AccountMenu.tsx`) |

Po poprawkach axe nie zgłasza żadnych naruszeń – ani `critical`/`serious`, ani `moderate`/`minor` – w żadnym ze sprawdzanych stanów. Żadna reguła axe nie jest wyłączona. Test oczekuje pustej listy wszystkich naruszeń z tagów WCAG 2.0/2.1 A/AA; reguły „best practice” spoza tych tagów nie są sprawdzane.

**Stany sprawdzone przez axe** (`e2e/accessibility.spec.ts`):
- na 375, 768 i 1440 px: HOME, MARKETPLACE z ogłoszeniami, MARKETPLACE bez wyników, szczegóły ogłoszenia, brak ogłoszenia, 404, logowanie, rejestracja, profil, edycja profilu, dodawanie i edycja ogłoszenia, ulubione puste i z kartą;
- na 1440 px: błędy formularzy logowania, rejestracji i dodawania ogłoszenia, Toast po zapisie, otwarty dialog usuwania;
- na 375 px: otwarta szuflada filtrów i otwarte menu.

Nie sprawdzone przez axe: otwarte menu konta, stany ładowania (szkielety), błędy sieci i widok `RouteError`.

**Fałszywe alarmy pierwszych wersji testów** (bez zmian w aplikacji):
- karty kategorii na HOME rysują ramkę fokusu na zdjęciu (`group-focus-visible`), a pola wyszukiwania i ceny na obramowanym rodzicu (`focus-within`) – pomiar uwzględnia teraz rodziców i dzieci;
- parametr sortowania w adresie to `sortBy`, nie `sort`.

## 4. Stan wymagań WCAG 2.1 AA istotnych dla aplikacji

| Kryterium | Stan | Dowód |
|---|---|---|
| 1.1.1 Tekst alternatywny | ✅ | axe `image-alt`; zdjęcia ogłoszeń mają `alt`, ikony `aria-hidden` |
| 1.3.1 Struktura, landmarki, etykiety | ✅ | axe (`landmark-*`, `heading-order`, `label`); `header`/`main`/`footer`, jeden `h1` na stronę |
| 1.4.3 Kontrast tekstu ≥ 4.5:1 | ✅ | axe `color-contrast`; np. `muted` na bieli 5.08:1, na kremie 4.74:1 |
| 1.4.10 Reflow | ✅ (symulacja) | brak przewijania w poziomie w oknie 320 CSS px; nie testowano rzeczywistego powiększenia 400 % |
| 1.4.4 Zmiana rozmiaru tekstu | ⚠️ częściowo | tylko przez symulację reflow; patrz ograniczenia |
| 1.4.11 Kontrast elementów nietekstowych ≥ 3:1 | ✅ | obramowanie pól `#7d877f`: 3.72:1 na bieli, 3.47:1 na kremie; fokus `#5f8068` |
| 2.1.1 / 2.1.2 Klawiatura, brak pułapki | ✅ | `keyboard.spec.ts`, przepływy logowania, filtrów, galerii, dialogu |
| 2.3.3 / animacje | ⚠️ częściowo zweryfikowane | globalna reguła `prefers-reduced-motion` w `globals.css`; testem sprawdzono tylko animację szuflady menu, pozostałych animacji nie |
| 2.4.1 Pominięcie bloków | ✅ | link „Przejdź do treści” |
| 2.4.3 Kolejność fokusu, fokus w dialogach | ✅ | Tab/Shift+Tab w dialogu, powrót fokusu po Escape (dialog, szuflady, menu konta, Toasty z #76) |
| 2.4.7 Widoczny fokus | ✅ | `:focus-visible` 2 px + test każdego przystanku |
| 2.5.3 Etykieta w nazwie | ✅ po poprawkach 2–3 | axe |
| 2.5.5 / 2.5.8 Cele dotykowe | ✅ | `responsive.spec.ts` (44 px, Issue #77) |
| 3.3.1 / 3.3.2 Błędy i etykiety formularzy | ✅ | `aria-invalid` + `aria-describedby`, komunikaty przy polach |
| 4.1.3 Komunikaty stanu | ✅ | regiony `aria-live` Toastów (#76), `role="status"` galerii i ulubionych |

## 5. Wyniki testów

| Sprawdzenie | Wynik |
|---|---|
| `tsc -b` | 0 błędów |
| ESLint | 0 problemów |
| Vitest | 103 pliki, 1644/1644 |
| `vite build` | OK |
| `accessibility.spec.ts` (axe) | 5/5, 0 naruszeń |
| `keyboard.spec.ts` | 8/8 |
| Regresja E2E (a11y Sprintów 2 i 5, responsywność, telefon, ogłoszenia, profil, filtry, przeglądanie, 404) | wszystkie zielone |

W pełnym przebiegu 3 testy axe padły, zanim axe cokolwiek zmierzył: strony profilu i ulubionych zostały na „Ładowanie strony…”, a w logu było 31 ostrzeżeń „Could not reach Cloud Firestore backend” (#70). Jeden z nich przekroczył też 60 s, bo sprawdzał 8 stron × 3 szerokości – podzieliłem go na dwa testy zamiast zwiększać limit. Ponowne uruchomienie: 5/5.

## 6. Niesprawdzone obszary i ograniczenia

- **Brak testów z czytnikiem ekranu** (NVDA, VoiceOver). Nazwy, role i regiony `aria-live` sprawdzono w drzewie dostępności, ale nie to, jak faktycznie są odczytywane.
- **Lighthouse nie był uruchamiany, więc wynik „Lighthouse Accessibility > 90” pozostaje niezweryfikowany.** Brak naruszeń w axe go nie zastępuje: Lighthouse liczy wynik ze swojego zestawu audytów i wag. Wymaga osobnego pomiaru, np. w #79 (wydajność) albo #83.
- **Tylko Chromium.** Firefox i WebKit sprawdzono w #83, zob. [audyt Sprintu 6](sprint-6-audit.md).
- **Reflow (1.4.10) to symulacja** wąskim oknem 320 CSS px, a nie rzeczywiste powiększenie przeglądarki do 400 % (Ctrl +).
- **Powiększenie tekstu (1.4.4)** sprawdzono tylko tą symulacją, a nie przez samo powiększenie czcionki w przeglądarce. Część rozmiarów tekstu jest w px (`text-[13px]`), które skalują się przy powiększeniu strony, ale nie przy zmianie samego domyślnego rozmiaru czcionki.
- **Odstępy w tekście (1.4.12)**, **orientacja (1.3.4)** i **wiele dróg (2.4.5)** – oceniane tylko przeglądem kodu.
- axe sprawdza tylko stan widoczny w chwili pomiaru: stany ładowania (szkielety) i błędy sieci nie były audytowane automatycznie.
- Automatyczne testy nie dowodzą pełnej zgodności z WCAG 2.1 AA.

## 7. Status kryteriów akceptacji #78

| Kryterium | Stan |
|---|---|
| Brak naruszeń krytycznych/poważnych w automatycznym audycie | ✅ axe: 0 naruszeń, w tym 0 `critical` i 0 `serious` |
| Lighthouse Accessibility > 90 | ⚠️ niezweryfikowane – Lighthouse nie był uruchamiany; wymaga osobnego pomiaru |
| Pełna obsługa klawiaturą głównych przepływów | ✅ nawigacja, filtry, sortowanie, logowanie, galeria, dialog usuwania |
| Kontrast zgodny z AA | ✅ tekst (axe) i elementy nietekstowe (obliczenia) |
