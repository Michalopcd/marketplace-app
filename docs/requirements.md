# Marketplace – Wymagania projektu

## 1. Opis projektu

Marketplace to aplikacja internetowa umożliwiająca użytkownikom kupowanie i sprzedawanie przedmiotów, podobna funkcjonalnie do Vinted.

Użytkownicy będą mogli tworzyć konta, publikować ogłoszenia, przeglądać produkty innych użytkowników i dodawać je do ulubionych.

Aplikacja będzie rozwijana etapami. W pierwszej kolejności powstanie MVP (Minimum Viable Product), czyli podstawowa działająca wersja aplikacji.

## 2. Technologie

Aktualnie wykorzystywane:

- React
- TypeScript
- Vite
- React Compiler 

Do ustalenia:

- Biblioteka stylowania
- Routing
- Backend
- Baza danych
- Uwierzytelnianie
- Przechowywanie zdjęć
- System testowania
- Hosting

Nie należy wybierać dodatkowych technologii bez wcześniejszego przeanalizowania wymagań.

## 3. Role użytkowników

### Gość

- Przeglądanie ogłoszeń
- Wyszukiwanie produktów
- Filtrowanie ogłoszeń
- Przeglądanie szczegółów produktu
- Rejestracja i logowanie

### Zalogowany użytkownik

- Wszystkie możliwości gościa
- Zarządzanie własnym profilem
- Dodawanie ogłoszeń
- Edytowanie własnych ogłoszeń
- Usuwanie własnych ogłoszeń
- Dodawanie produktów do ulubionych
- Przeglądanie własnych ogłoszeń

### Administrator (przyszły etap)

- Zarządzanie zgłoszonymi ogłoszeniami
- Moderowanie niedozwolonych treści
- Zarządzanie użytkownikami

## 4. MVP – podstawowe funkcjonalności

### 4.1 Rejestracja i logowanie

- Rejestracja za pomocą adresu e-mail i hasła
- Logowanie użytkownika
- Wylogowanie
- Walidacja formularzy
- Komunikaty o błędach
- Ochrona stron wymagających logowania

### 4.2 Profil użytkownika

- Wyświetlanie nazwy użytkownika
- Edytowanie danych profilu
- Dodawanie zdjęcia profilowego
- Wyświetlanie własnych ogłoszeń

**Dane profilu i ich limity (Issue #56)** – takie same w formularzu (Zod, `src/utils/profileSchema.ts`) i w Firestore Security Rules:

| Pole | Zasada |
|---|---|
| Imię | wymagane, 2–50 znaków po przycięciu spacji |
| Biografia | opcjonalna, najwyżej 500 znaków |
| Lokalizacja | opcjonalna, najwyżej 60 znaków; puste pole usuwa lokalizację z profilu |
| Zdjęcie profilowe (awatar) | WebP lub JPEG, najwyżej 400 px (miniatura z `imageService`, bez metadanych EXIF), plik poniżej 1 MB, bez przycinania do kwadratu |

- Profil w `/users/{uid}` jest publiczny i nie zawiera adresu e-mail; dane innych osób przechodzą przez `toPublicUser()`.
- Profil i awatar zmienia wyłącznie jego właściciel; data utworzenia konta jest niezmienna.
- Awatar jest zapisywany w Storage jako `users/{uid}/avatar/{id}.webp|jpg`. Każda zmiana tworzy nowy plik, a poprzedni jest usuwany po zapisaniu profilu.
- `avatarUrl` w profilu może wskazywać tylko na plik we własnym folderze awatara, w dozwolonym Storage: lokalnie w emulatorach (testowy 9199 i `dev:local` 9198), a na produkcji w jednym produkcyjnym buckecie. To samo dotyczy zdjęć ogłoszeń, których nazwy plików muszą też odpowiadać `id` zdjęcia i mieć jedno rozszerzenie.

### 4.3 Ogłoszenia

Użytkownik może:

- Dodać nowe ogłoszenie
- Ustawić tytuł ogłoszenia
- Dodać opis produktu
- Określić cenę
- Wybrać kategorię (a dla kategorii Moda – także podkategorię)
- Określić stan produktu
- Dodać zdjęcia produktu
- Edytować własne ogłoszenie
- Usunąć własne ogłoszenie
- Oznaczyć ogłoszenie jako sprzedane

#### Kategorie i podkategorie (ustalone w Sprincie 1, Issue #1)

| Kategoria | Identyfikator | Podkategorie |
|-----------|---------------|--------------|
| Moda | `fashion` | Kobiety (`women`), Mężczyźni (`men`), Dzieci (`kids`) |
| Elektronika | `electronics` | – |
| Dom | `home` | – |
| Sport | `sports` | – |
| Inne | `other` | – |

Zasady:

- Ogłoszenie z kategorii Moda musi mieć jedną podkategorię.
- Ogłoszenia z pozostałych kategorii nie mają podkategorii.
- Lista kategorii i podkategorii jest jedynym źródłem prawdy dla danych mock, formularzy, filtrów i reguł bazy danych. Zmiana listy wymaga aktualizacji tego dokumentu.

#### Limity walidacji (D4, Sprint 4, Issue #34)

| Pole | Min | Max | Uwagi |
|------|-----|-----|-------|
| Tytuł | 3 znaków | 100 znaków | |
| Opis | 10 znaków | 5000 znaków | |
| Cena | 0,01 zł | 999 999,99 zł | Maks. 2 miejsca po przecinku |
| Zdjęcia | 1 | 10 | Typ: `ListingImage[]` z metadanymi |
| Imię użytkownika | 2 znaków | 50 znaków | |
| Lokalizacja | – | 60 znaków | Opcjonalna, miasto/region |

Źródło: `LISTING_LIMITS` w `src/utils/constants.ts`. Te same wartości obowiązują w schematach Zod (#38) i Firestore Security Rules (#34).

#### Rozmiary dla kategorii Moda (D8, P1, Sprint 4, Issue #34)

| Podkategoria | Odzież | Obuwie (EU) |
|---|---|---|
| Kobiety (`women`) | XS, S, M, L, XL, XXL | 35, 36, 37, 38, 39, 40, 41, 42 |
| Mężczyźni (`men`) | S, M, L, XL, XXL, 3XL | 39, 40, 41, 42, 43, 44, 45, 46, 47 |
| Dzieci (`kids`) – wzrost w cm | 56–164 (co 6 cm) | 19–38 (co 1) |

Źródło: `FASHION_SIZES` w `src/utils/constants.ts`. Rozmiar jest opcjonalny, z listy przypisanej do podkategorii. U Dzieci zakresy wzrostu (56–164) i obuwia (19–38) nie pokrywają się.

### 4.4 Strona główna

- Wyświetlanie czterech najnowszych dostępnych produktów
- Kategorie bez liczby ofert, bo liczenie wymagałoby odczytu całej kolekcji (Issue #84)
- Karty produktów ze zdjęciem, ceną i nazwą
- Przejście do szczegółów produktu
- Responsywny układ siatki produktów
- Obsługa stanu ładowania i pustej listy

### 4.5 Wyszukiwanie i filtrowanie

- Wyszukiwanie po nazwie i opisie produktu – bez rozróżniania wielkości liter i polskich znaków (np. „zolw” znajduje „żółw”); Issue #55
  - Każde słowo zapytania musi wystąpić w nazwie lub opisie, w dowolnej kolejności (Issue #84)
  - Słowo pasuje jako fragment („urtka” → „kurtka”) albo jako odmiana z inną końcówką („kurtki”, „kurtek” → „kurtka”)
  - Ograniczenia: odmiany ze zmianą wewnątrz słowa („ręka” – „ręce”) i literówki nie są rozpoznawane. Dla jednego ogłoszenia zapisujemy najwyżej 4000 fragmentów; naturalny opis o długości 5000 znaków się mieści, a w nienaturalnie zróżnicowanym tekście końcówka opisu może nie być wyszukiwana
- Filtrowanie według kategorii
- Filtrowanie według podkategorii Mody (Kobiety, Mężczyźni, Dzieci)
- Filtrowanie według przedziału cenowego
- Filtrowanie według stanu produktu
- Sortowanie produktów według ceny i daty dodania
- Wyniki po 20 ogłoszeń z przyciskiem „Załaduj więcej”; aplikacja nie pobiera całej kolekcji (Issue #84)
  - Dokładna liczba ofert jest podawana dopiero po wczytaniu wszystkich wyników; wcześniej widać neutralny opis, np. „Pokazujemy najnowsze oferty”
  - Jedno wyszukiwanie sprawdza najwyżej 100 ogłoszeń. Jeśli to nie wystarczy, przycisk „Szukaj dalej” sprawdza następne; „Brak wyników” oznacza, że sprawdzono wszystkie

### 4.6 Szczegóły produktu

- Galeria zdjęć
- Nazwa i opis produktu
- Cena
- Stan i kategoria (z podkategorią dla Mody)
- Informacje o sprzedającym (wyłącznie dane publiczne – bez e-maila)
- Przycisk dodania do ulubionych

### 4.7 Ulubione

- Dodawanie ogłoszeń do ulubionych
- Usuwanie ogłoszeń z ulubionych
- Osobna lista ulubionych produktów
- Zapisywanie ulubionych dla zalogowanego użytkownika

Stan po Sprincie 5 (#58, #59, audyt #60):

- Ulubione są zapisywane w Firestore w `/users/{uid}/favorites/{listingId}` (samo pole `createdAt`, bez kopii danych ogłoszenia); odczyt i zapis ma wyłącznie właściciel.
- Serce jest na kartach HOME i MARKETPLACE oraz na stronie szczegółów; wszystkie widoki korzystają z jednego stanu Redux, a zmiana jest widoczna od razu i wycofywana przy błędzie zapisu.
- Gość po kliknięciu serca trafia na logowanie i wraca na stronę, z której przyszedł.
- Strona `/favorites` jest chroniona logowaniem, pokazuje ulubione od najnowszych, pomija usunięte ogłoszenia i oznacza sprzedane; komunikat o usunięciu z ulubionych pojawia się po potwierdzeniu zapisu.
- Lista wczytuje się po 20 ogłoszeń z przyciskiem „Załaduj więcej”; liczba ulubionych nie ma limitu, a starsze niż 100 najnowszych są doczytywane w razie potrzeby (Issue #84).

## 5. Funkcjonalności przyszłych wersji

Nie implementować w pierwszym etapie bez dodatkowej decyzji.

### Wiadomości

- Prywatne rozmowy kupującego ze sprzedającym
- Historia konwersacji
- Powiadomienia o nowych wiadomościach

### Transakcje

- Kupowanie przedmiotów
- Integracja z operatorem płatności
- Historia zakupów i sprzedaży
- Statusy zamówień

### Dostawa

- Wybór metody dostawy
- Integracja z firmami kurierskimi
- Śledzenie przesyłek

### Opinie i oceny

- Ocenianie sprzedających
- Dodawanie opinii po transakcji
- Wyświetlanie średniej oceny

### Panel administratora

- Moderowanie ogłoszeń
- Obsługa zgłoszeń użytkowników
- Blokowanie nieodpowiednich treści

## 6. Wymagania wizualne

- Nowoczesny, czytelny interfejs
- Responsywność na telefonach, tabletach i komputerach
- Spójna kolorystyka
- Czytelna typografia
- Intuicyjna nawigacja
- Karty produktów z dużymi zdjęciami
- Komunikaty błędów i sukcesu
- Stany loading, empty i error
- Podstawowa dostępność zgodna z WCAG

Projekt może inspirować się funkcjonalnością aplikacji marketplace, ale powinien mieć własną identyfikację wizualną.

## 7. Wymagania bezpieczeństwa

- Użytkownik może edytować tylko własne ogłoszenia
- Użytkownik nie może uzyskać dostępu do prywatnych danych innych użytkowników
- Uprawnienia muszą być weryfikowane po stronie backendu lub przez reguły bezpieczeństwa bazy danych
- Dane formularzy wymagają walidacji
- Przesyłane pliki muszą być sprawdzane
- Sekrety nie mogą być przechowywane w repozytorium
- Należy zabezpieczyć operacje tworzenia, edycji i usuwania danych

## 8. Wymagania jakościowe

- Kod napisany w TypeScript
- Komponenty React wielokrotnego użytku
- Rozdzielenie UI od logiki biznesowej
- Czytelna struktura folderów
- Obsługa błędów
- Brak bezpośredniej mutacji stanu
- Podstawowe testy najważniejszych funkcjonalności
- Poprawne działanie na urządzeniach mobilnych

## 9. Kolejność implementacji

1. Przygotowanie architektury i konfiguracji projektu
2. Layout aplikacji i podstawowe komponenty UI
3. Routing i nawigacja
4. Rejestracja i logowanie
5. Profil użytkownika
6. Dodawanie i zarządzanie ogłoszeniami
7. Lista produktów i szczegóły ogłoszenia
8. Wyszukiwanie, filtry i sortowanie
9. Ulubione
10. Testowanie i przygotowanie MVP do wdrożenia

## 10. Zasady realizacji

- Implementuj funkcjonalności etapami.
- Nie implementuj całej aplikacji jednocześnie.
- Przed większą zmianą przygotuj plan.
- Nie dodawaj funkcjonalności spoza dokumentu bez uzgodnienia.
- W przypadku niejasnych wymagań przedstaw możliwe rozwiązania.
- Po zakończeniu etapu sprawdź poprawność implementacji.
- Nie traktuj przyszłych funkcjonalności jako części MVP.

## 11. Otwarte decyzje

Przed rozpoczęciem implementacji należy ustalić:

- Ostateczny zakres MVP
- Technologię backendu
- Bazę danych
- Sposób przechowywania zdjęć
- Bibliotekę stylowania
- Sposób obsługi formularzy
- System testowania
- Docelową architekturę projektu