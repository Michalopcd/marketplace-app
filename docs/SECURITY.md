# Bezpieczeństwo

Uprawnienia, walidacja, sekrety i wyniki audytu z Issue #80. Konfiguracja środowiska: [SETUP](SETUP.md). Budowa aplikacji: [ARCHITECTURE](ARCHITECTURE.md).

> **Stan:** reguły i uprawnienia sprawdzono na lokalnych emulatorach. Prawdziwy projekt Firebase nie został jeszcze wdrożony ani sprawdzony; to zakres [Issue #84](https://github.com/Michalopcd/marketplace-app/issues/84).

## Podstawowa zasada

Kod w przeglądarce można zmienić lub ominąć. Dlatego ukryty przycisk, chroniona trasa i walidacja formularza **nie są zabezpieczeniem danych**. O dostępie decydują `firestore.rules` i `storage.rules`.

| Warstwa | Rola |
|---|---|
| Formularze i trasy | szybka informacja dla użytkownika i wygodna nawigacja |
| Serwisy | dodatkowa kontrola danych przed wysłaniem |
| Reguły Firebase | właściwa kontrola uprawnień i danych |

## Uwierzytelnianie

- Logowanie odbywa się przez Firebase Authentication, wyłącznie e-mailem i hasłem.
- Hasło trafia tylko do Firebase; aplikacja nie zapisuje go w Firestore ani Redux.
- Sesją i tokenami zarządza SDK Firebase, które przechowuje je w przeglądarce (IndexedDB, a w razie braku `localStorage` lub `sessionStorage`).
- Formularz rejestracji wymaga hasła z co najmniej 8 znakami, wielką literą A–Z i znakiem specjalnym z [listy Firebase](https://firebase.google.com/docs/auth/web/password-auth). Inne znaki, np. `+`, `=` i `€`, są dozwolone, ale nie spełniają tego wymogu, bo Firebase ich nie uznaje.
- To zasada **formularza**: osoba omijająca aplikację podlega tylko polityce haseł ustawionej w Firebase. Polityka ma być taka sama ([ustawienia](DEPLOYMENT.md#a-konfiguracja-firebase-console)), ale nie jest jeszcze włączona. Gdy Firebase odrzuci hasło, użytkownik zobaczy te zasady, a nie ogólny błąd.
- Błąd logowania nie zdradza, czy konto istnieje. Rejestracja informuje natomiast, że adres jest już zajęty.
- Adres powrotu po logowaniu jest sprawdzany, aby nie prowadził poza aplikację.

Aplikacja nie ma obecnie potwierdzania e-maila, resetowania hasła, usuwania konta ani logowania dwuskładnikowego.

## Autoryzacja

| Zasób | Właściciel | Inny użytkownik | Gość |
|---|---|---|---|
| Profil `/users/{uid}` | odczyt, tworzenie, edycja | odczyt | odczyt |
| Ulubione | odczyt, dodanie, usunięcie | brak | brak |
| Ogłoszenie | odczyt, tworzenie, edycja, usunięcie | odczyt | odczyt |
| Zdjęcie ogłoszenia | odczyt, dodanie, usunięcie | odczyt | odczyt |
| Zdjęcie profilowe `/users/{uid}/avatar/photo` | odczyt, zapis, usunięcie | odczyt | odczyt |
| Pozostałe ścieżki | brak | brak | brak |

- Profil można pobrać tylko po identyfikatorze; pobranie listy użytkowników jest zablokowane.
- **Listy mają limit (Issue #84):** zapytanie o ogłoszenia może prosić najwyżej o 60 dokumentów, a o własne ulubione o 101. Lista bez limitu, z większym limitem lub z `offset` jest odrzucana, także w nasłuchu, zliczaniu i przez REST. Pojedynczy dokument można odczytać zawsze. To ogranicza koszt jednego zapytania, a nie ich liczbę: ktoś może nadal pobierać ogłoszenia stronami i zużyć dzienny limit odczytów.
- Profilu nie można usunąć, a właściciela i daty utworzenia ogłoszenia nie można zmienić.
- Aby dodać ogłoszenie, użytkownik musi mieć profil.
- Plików w Storage nie można nadpisać; zmiana zdjęcia tworzy nowy plik.
- Nie ma roli administratora.

### Dane publiczne

Każdy może odczytać ogłoszenia, profile (imię, opis, lokalizacja, zdjęcie, daty) oraz identyfikator użytkownika. E-mail nie jest zapisywany w profilu. Typ `PublicUser` go nie zawiera, a `toPublicUser()` usuwa pola prywatne z obiektów `User`.

Ulubione widzi tylko ich właściciel.

## Walidacja danych

### Firestore

Reguły sprawdzają między innymi:

- **Pola:** dozwolony zestaw, bez dodatkowych pól.
- **`searchTokens`:** lista 1–4000 fragmentów, razem do 40 000 znaków, wymagana w nowym ogłoszeniu. Reguły nie mogą porównać jej z tytułem, ale aplikacja sprawdza każdy wynik, więc fałszywa lista nie podstawi ogłoszenia pod obce hasło. Może najwyżej ukryć własne ogłoszenie albo dodać kilka odczytów.
- **Ogłoszenie:** długość tytułu i opisu, cenę z najwyżej dwoma miejscami po przecinku, kategorię, podkategorię, rozmiar i stan.
- **Zdjęcia:** od 1 do 10, w folderze tego ogłoszenia i z adresem skonfigurowanego Storage.
- **Profil:** długość pól i adres zdjęcia z własnego folderu użytkownika.
- **Daty:** `createdAt` i `updatedAt` muszą pochodzić z serwera.

Te same limity mają schematy Zod w `src/utils/`. Wartości: [wymagania](requirements.md#43-ogłoszenia).

React domyślnie zabezpiecza wyświetlany tekst przed wstrzyknięciem HTML, a aplikacja nie używa `dangerouslySetInnerHTML`.

### Pliki

| Etap | Kontrola |
|---|---|
| Przed przetworzeniem | JPG, PNG lub WebP do 5 MB; sygnatura pliku, typ i rozszerzenie muszą się zgadzać |
| Przetwarzanie | zmniejszenie i ponowny zapis jako WebP lub JPEG, co usuwa metadane, w tym EXIF i GPS |
| Reguły Storage | WebP lub JPEG ze zgodnym rozszerzeniem; zdjęcie ogłoszenia poniżej 2 MB |
| Reguły Firestore | zdjęcie profilowe: tylko pole `data`, najwyżej 60 000 bajtów, sygnatura WebP lub JPEG |
| Przed wyświetleniem | zdjęcie profilowe: format z bajtów pliku, bok najwyżej 1200 px; mały plik mógłby się rozpakować do gigabajtów pamięci |

Dwa pierwsze etapy działają w przeglądarce. Reguły Storage widzą typ podany przez klienta, ale **nie sprawdzają treści pliku** ani nie usuwają metadanych. Reguły Firestore sprawdzają tylko rozmiar i sygnaturę (pierwsze bajty), a **nie cały plik**: zmodyfikowany klient może zapisać uszkodzone zdjęcie albo dopisać dane za sygnaturą. Zdjęcie trafia wyłącznie do `<img>` jako `image/webp` lub `image/jpeg`, więc taka treść nie jest wykonywana, a uszkodzony plik zastępuje inicjał.

### Adresy zdjęć

Profil może wskazywać tylko własne zdjęcie w Firestore: `firestore:users/{uid}/avatar/photo?v={wersja}`. Inny adres jest odrzucany; wyjątkiem jest niezmieniony adres sprzed Issue #84, żeby stary lokalny profil dało się edytować.

Ogłoszenie może zawierać tylko adres pliku w dozwolonym Storage: pełny początek adresu (protokół, host i bucket), folder właściciela i tego ogłoszenia. Nazwy obu plików i oba adresy muszą odpowiadać `id` zdjęcia i mieć to samo rozszerzenie: `webp` albo `jpg`.

Dozwolony Storage zwraca jedna funkcja, `storageOrigin()` w `firestore.rules`:

| Wariant reguł | Dozwolony początek adresu |
|---|---|
| `firestore.rules` w repozytorium | dwa lokalne emulatory, każdy ze swoim bucketem |
| `.firebase-production/firestore.rules` | `https://firebasestorage.googleapis.com/v0/b/<bucket>/o/` |

Wariant produkcyjny tworzy `npm run build:production`: podmienia tylko ten jeden wiersz i odmawia, gdy reguły zawierają adres Storage w innym miejscu. Nazwę bucketa bierze z `.env.production`. Nie korzysta z tokenu użytkownika ani identyfikatora projektu, bo odczyt jest publiczny, a bucket może mieć inną nazwę niż projekt. Emulatory nie przyjmują adresów z chmury, a produkcja adresów emulatorów. Oba warianty mają testy w `tests/rules/`.

### Zmiana reguł

1. Zmień reguły razem z odpowiednimi schematami i stałymi.
2. Dodaj testy dla właściciela, innego użytkownika i gościa w `tests/rules/`.
3. Sprawdź ogłoszenie z **10 zdjęciami**. Firestore ma limit 1000 wyrażeń na ocenę reguł, a zapas jest niewielki.
4. Uruchom `npm run test:rules`, jak opisano w [SETUP](SETUP.md#testy-reguł-i-integracyjne).

## Sekrety i zmienne środowiskowe

| Plik | W repozytorium | Zawartość |
|---|---|---|
| `.env.example` | tak | szablon bez wartości projektu |
| `.env.emulators`, `.env.e2e` | tak | dane projektów `demo-`, bez sekretów |
| `.env.production` | nie | konfiguracja prawdziwego projektu |
| `.env.local` i pozostałe `.env*` | nie | konfiguracja lokalna |

- Zmienne z prefiksem `VITE_` trafiają do kodu w przeglądarce i **każdy może je odczytać**. Nie zapisuj w nich haseł, tokenów ani kluczy prywatnych.
- Konfiguracja webowa Firebase, w tym `apiKey`, nie jest sekretem. Dane chronią reguły, a nie ukrycie tego klucza.
- Klucz konta serwisowego Firebase **jest sekretem** i omija reguły. Aplikacja go nie potrzebuje.
- `.gitignore` obejmuje typowe nazwy kluczy prywatnych i kont serwisowych, ale nie wykryje sekretu wklejonego do kodu.
- Workflow GitHub Actions nie używa sekretów i ma tylko prawo odczytu repozytorium.

Jeśli sekret trafi do repozytorium, najpierw **unieważnij go u dostawcy**. Samo usunięcie pliku nie wystarcza, bo wartość zostaje w historii Gita.

## Bezpieczne korzystanie z emulatorów

- Aplikacja otwiera prawdziwy projekt tylko w buildzie produkcyjnym z `VITE_FIREBASE_TARGET=production`. Na serwerze deweloperskim, także `vite --mode production`, oraz w trybach `test` i `e2e` zgłasza błąd, niezależnie od zawartości plików `.env*`.
- Testy jednostkowe mają pustą konfigurację Firebase (`vitest.env.ts`), a test E2E nie przechodzi, jeśli strona wyśle żądanie do chmury Firebase (`e2e/fixtures/base.ts`).
- Projekty mają prefiks `demo-`, dzięki któremu emulatory nie łączą się z prawdziwymi zasobami Firebase.
- Aplikacja przyjmuje tylko adresy emulatorów na `localhost` lub `127.0.0.1`.
- Pomocnicze funkcje E2E i `seed:local` odmawiają działania poza swoimi lokalnymi projektami i portami.
- Emulatory nie są zabezpieczonym serwerem: token `owner` omija w nich reguły. Nie wystawiaj ich portów do sieci.
- Nie uruchamiaj Vite z opcją `--host` bez adresu. Skrypty projektu używają `127.0.0.1`.
- Nie używaj prawdziwych haseł ani danych osobowych. Dane `dev:local` zostają na dysku w `.emulator-data/` i `.emulator-backup/`.

## Audyt z Issue #80

Audyt z 26.12.2026 objął reguły, konfigurację, pliki repozytorium i historię Gita. Pełny raport: [sprint-6-security-audit.md](audits/sprint-6-security-audit.md).

**Poprawiono:**

- zapisywanie w ogłoszeniu adresów zdjęć z dowolnych stron;
- dodatkowe pola i niepełne sprawdzanie ścieżek zdjęć w ogłoszeniach;
- możliwość pobrania listy wszystkich profili;
- luki w testach reguł i brakujące wpisy w `.gitignore`.

**Wyniki z dnia audytu:** `npm run test:rules` 291/291. W plikach i historii Gita nie znaleziono sekretów; skan wykonano wzorcami, bez dedykowanego narzędzia.

**Pozostałe ryzyka:**

| Ryzyko | Stan |
|---|---|
| 15 zgłoszeń `npm audit` (29.12.2026), wszystkie w `firebase-tools`, czyli w narzędziu deweloperskim; w zależnościach aplikacji: 0 | `firebase-tools` 16 zmniejsza liczbę do 7 średnich, ale wymaga Javy 25; do osobnej decyzji |
| Brak limitu ogłoszeń i plików na użytkownika | Reguły tego nie zliczają; do rozważenia App Check i Cloud Functions |
| Brak wymogu potwierdzenia e-maila | Otwarte |
| Reguły Storage nie sprawdzają treści pliku | Otwarte |
| Usunięte zdjęcie może pozostać w pamięci podręcznej przeglądarki | Pliki mają roczny czas przechowywania |

Audyt nie był testem penetracyjnym i nie obejmował działającego środowiska produkcyjnego. Liczby `npm audit` zmieniają się w czasie, więc przed wdrożeniem trzeba sprawdzić je ponownie.

## Przed wdrożeniem produkcyjnym (#84)

Zaznaczone punkty są gotowe w kodzie, ale nie zostały jeszcze sprawdzone na prawdziwym projekcie. Kolejne kroki opisuje [DEPLOYMENT](DEPLOYMENT.md):

- [x] Reguły dla produkcyjnego adresu i bucketa Storage ([opis](#adresy-zdjęć)).
- [x] Rozdzielenie konfiguracji produkcyjnej i testowej.
- [x] Zasady hasła i komunikaty zgodne z polityką haseł Firebase.
- [x] Zależności aplikacji bez znanych podatności (0 zgłoszeń, 29.12.2026). Zostało 15 zgłoszeń w narzędziu `firebase-tools`, opis wyżej.
- [ ] Wdrożyć reguły i sprawdzić je w docelowym projekcie.
- [ ] Sprawdzić na wdrożonej stronie nagłówki i to, czy odpowiedź 404 dla `/assets/` nie jest przechowywana przez rok. Emulator Hostingu dodaje do niej ten sam nagłówek cache co do istniejących plików.
- [ ] Ustawić autoryzowane domeny i politykę haseł w Firebase Authentication.
- [ ] Rozważyć ograniczenie klucza API do domeny aplikacji i App Check.
- [ ] Powtórzyć `npm audit` tuż przed wdrożeniem.
- [ ] Po wdrożeniu zaktualizować ten dokument, [SETUP](SETUP.md) i [DEPLOYMENT](DEPLOYMENT.md).

## Zgłaszanie problemów

Nie publikuj szczegółów podatności ani sekretów w publicznym Issue. Przekaż je bezpośrednio właścicielowi repozytorium.
