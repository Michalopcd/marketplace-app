# Sprint 6 – audyt bezpieczeństwa

**Issue:** #80 · **Branch:** `feature/issue-80-security-verification` · **Data:** 26.12.2026

Zakres: `firestore.rules`, `storage.rules`, konfiguracja Firebase i zmienne środowiskowe, sekrety w repozytorium i historii Gita. Wszystko sprawdzone na lokalnych emulatorach; prawdziwego projektu Firebase nie dotykano.

## 1. Znalezione problemy i poprawki

Problemy 1–4 potwierdzono testami, które przed poprawką były czerwone (21 testów).

| # | Problem | Waga | Poprawka |
|---|---|---|---|
| 1 | Zmodyfikowany klient mógł zapisać w swoim ogłoszeniu adres zdjęcia z dowolnej strony (`url`, `thumbUrl`), np. obraz śledzący odwiedzających albo podmieniany po publikacji. Reguły sprawdzały tylko `path` i `thumbPath` | średnia | Adresy muszą prowadzić do skonfigurowanego Storage i folderu tego ogłoszenia |
| 2 | Ogłoszenie mogło mieć obce pola, np. `verified: true`: dwa poza Modą, jedno w Modzie bez rozmiaru | niska | Liczba pól musi się dokładnie zgadzać (`hasOnlyListingFields`) |
| 3 | `path`, `thumbPath` i `id` zdjęcia były sprawdzane częściowo: `…/../../x.webp`, plik `.html` albo `id` będące liczbą przechodziły | niska | Pełny wzorzec nazwy pliku i `id` |
| 4 | Każdy, także gość, mógł pobrać listę wszystkich profili jednym zapytaniem | niska | `read` zmienione na `get`: profil można otworzyć po identyfikatorze, listy nie. Aplikacja nie pobiera listy profili |
| 5 | Testy „nie może listować plików” nie mogły nie przejść: `listAll()` w SDK testowym zwraca na emulatorze błąd każdemu | luka w testach | Listowanie sprawdzane przez HTTP: właściciel awatara 200, inny użytkownik i gość 403 |
| 6 | `.env`, `.env.production`, klucze prywatne (`*.pem`, `*.key`, `*.p12`, `*.pfx`) i klucze kont serwisowych nie były ignorowane przez Git | niska (zapobiegawczo) | Reguły w `.gitignore`; w repozytorium zostają tylko `.env.example`, `.env.e2e` i `.env.emulators` |

**Limit wyrażeń:** Firestore przerywa ocenę reguł po 1000 wyrażeń, a ogłoszenie z 10 zdjęciami było blisko tej granicy. Dlatego dane zdjęcia i rozmiary ubrań sprawdza jeden wzorzec zamiast wielu warunków. Dozwolone rozmiary są te same; test sprawdza całą listę dla każdej podkategorii. Poprawne ogłoszenie z 10 zdjęciami nadal się zapisuje i edytuje. Zapas jest niewielki, więc nowe warunki dla ogłoszeń trzeba sprawdzać z 10 zdjęciami.

## 2. Uprawnienia po przeglądzie

| Zasób | Właściciel | Inny użytkownik | Niezalogowany |
|---|---|---|---|
| Profil | odczyt, tworzenie, edycja | odczyt | odczyt |
| Ulubione | odczyt, dodanie, usunięcie | brak dostępu | brak dostępu |
| Ogłoszenie | wszystko | odczyt | odczyt |
| Zdjęcie ogłoszenia | odczyt, dodanie, usunięcie | odczyt | odczyt |
| Awatar | odczyt, lista, dodanie, usunięcie | odczyt | odczyt |
| Pozostałe kolekcje i foldery | brak dostępu | brak dostępu | brak dostępu |

Profilu nie można usunąć, a plików w Storage nie można nadpisać. Operacje z tabeli sprawdzają testy w `tests/rules/`.

**Listowanie zdjęć ogłoszenia:** reguła `allow list` dla właściciela nie działa na emulatorze (403 także dla właściciela), bo nie obejmuje ścieżki z ukośnikiem na końcu. To nie jest luka, a aplikacja z listowania nie korzysta, więc reguły nie zmieniono.

**Reguły Storage nie wymagały zmian:** tylko WebP i JPEG ze zgodnym rozszerzeniem, zdjęcie poniżej 2 MB, awatar poniżej 1 MB.

## 3. Sekrety

- Brak kluczy prywatnych, tokenów (Google, GitHub, AWS, Slack, npm, OpenAI, JWT) i kluczy API w plikach i w całej historii Gita. Skan wzorcami, bez dedykowanego narzędzia typu gitleaks.
- Wartości z lokalnego `.env.local` nie występują ani w plikach, ani w historii.
- `.env.e2e` i `.env.emulators` zawierają tylko dane projektów `demo-`, które nie łączą się z chmurą.
- Hasła w testach należą do kont tworzonych na emulatorach.
- Workflow CI nie używa sekretów i ma uprawnienie `contents: read`.

## 4. Pozostałe ryzyka (bez zmian w #80)

- **Zależności:** 30 zgłoszeń `npm audit`, opis w sekcji 5. Zaktualizowane w #84, zostało 15.
- **Produkcja (#84):** reguły dopuszczają adresy zdjęć i awatarów tylko z emulatorów. Przed wdrożeniem trzeba dopisać produkcyjny host i bucket w `imagePattern` i `validAvatarUrl`. **Zrobione w #84:** `npm run build:production` tworzy reguły dla jednego produkcyjnego bucketa; na prawdziwym projekcie jeszcze ich nie sprawdzono.
- Reguły sprawdzają typ i rozszerzenie pliku podane przez klienta, nie jego treść.
- Nie ma limitu liczby ogłoszeń i plików na użytkownika ani wymogu potwierdzenia e-maila. Reguły tego nie zliczą; możliwe środki to App Check i Cloud Functions.
- Usunięte zdjęcie może chwilowo zostać w pamięci podręcznej przeglądarek.

## 5. `npm audit` (26.12.2026)

W #80 nie aktualizowano żadnych pakietów. Liczby obejmują też pakiety zgłoszone tylko dlatego, że zależą od podatnego.

| Grupa | Krytyczne | Wysokie | Średnie | Niskie | Razem |
|---|---|---|---|---|---|
| Produkcyjne (`npm audit --omit=dev`) | 0 | 4 | 0 | 0 | **4** |
| Tylko deweloperskie | 2 | 1 | 22 | 1 | **26** |
| Razem | 2 | 5 | 22 | 1 | **30** |

### Produkcyjne

Wszystkie 4 zgłoszenia mają jedno źródło: `@grpc/grpc-js` 1.9.16 (podatne do 1.13.5), używane przez `firebase` → `@firebase/firestore`. Ten pakiet działa tylko w Node.js. W buildzie aplikacji go nie znaleziono, więc użytkownicy przeglądarki nie są narażeni.

### Deweloperskie

| Pakiet | Waga | Problem | Skąd | Kiedy zagraża |
|---|---|---|---|---|
| `vite` 8.3.6 | krytyczna | Zdalne wykonanie kodu przez serwer deweloperski wystawiony do sieci; poprawione w 8.3.7 | bezpośrednio | Po wystawieniu do sieci, np. `--host` bez adresu. `dev:local` działa tylko na 127.0.0.1 |
| `cross-spawn` 7.0.6 | krytyczna | Wstrzyknięcie poleceń na Windows; poprawione w 7.1.0 | `eslint`, `firebase-tools` | Gdy narzędzie dostanie niezaufane argumenty |
| `tar` 7.5.24 | wysoka | Wyjście poza folder przy rozpakowywaniu | `firebase-tools` | Przy niezaufanym archiwum |
| `minimatch`, `glob`, `uuid`, `@opentelemetry/core` i 18 pakietów zależnych | średnia | Głównie odmowa usługi | `eslint`, `typescript-eslint`, `firebase-tools` | Tylko na komputerze dewelopera i w CI |
| `hono` 4.13.23 | niska | Błędna ścieżka za load balancerem AWS | zależność pośrednia | Projekt tego nie używa |

Według npm dla wszystkich zgłoszeń jest dostępna poprawka.

### Aktualizacja z #84 (29.12.2026)

`npm audit fix` bez `--force`: zmienił się tylko `package-lock.json`, a wersje bezpośrednich zależności mieszczą się w dotychczasowych zakresach.

| Grupa | Przed | Po |
|---|---|---|
| Produkcyjne | 4 wysokie | **0** |
| Deweloperskie | 2 krytyczne, 1 wysokie, 22 średnie, 1 niskie | **1 wysokie, 14 średnich** |

- Najważniejsze wersje: `vite` 8.4.6, `firebase` 13.5.1, `cross-spawn` 7.1.2, `eslint` 10.17.0, `firebase-tools` 15.40.0.
- Pozostałe 15 zgłoszeń (w tym `tar`) pochodzi z `firebase-tools`. To narzędzie nie trafia do aplikacji. Wersję 16.0.1 sprawdzono w osobnym folderze: usuwa zgłoszenie wysokie, ale zostawia 7 średnich, a emulatory wymagają Javy 25 (projekt i CI używają 21) i na Javie 21 się nie uruchamiają. Aktualizacja to osobne zadanie.

## 6. Czy testy naprawdę pilnują reguł

W kopii reguł poza projektem osłabiono po jednym warunku i uruchomiono testy: 53 wersje (41 dla Firestore, 12 dla Storage). Pierwsza próba wykazała 3 warunki, których żaden test nie pilnował: zmiana właściciela ogłoszenia razem ze zdjęciami, ścieżka zdjęcia w folderze innego ogłoszenia i cena zaokrąglana w dół (12,554). Same reguły były w tych miejscach poprawne. Po dopisaniu testów wykrywane są wszystkie 53 wersje.

Sprawdzono główne warunki uprawnień, zdjęć, liczby pól, ceny i rozmiarów, a nie każdy limit długości tekstu z osobna.

Poprawne ogłoszenia z każdą liczbą zdjęć od 1 do 10 zapisują się i edytują, w Modzie i poza nią (w Modzie edycję sprawdzono z 10 zdjęciami).

**Token w testach HTTP Storage:** emulator odpowiada 403 także na uszkodzony token, więc sama odmowa nie dowodzi działania reguł. Test sprawdza teraz, że token każdego z dwóch użytkowników otwiera jego własny folder awatara (200), a cudzy nie (403). Na kopii z zepsutym tokenem ten test pada.

## 7. Wyniki testów

| Sprawdzenie | Wynik |
|---|---|
| `npm run test:rules` (reguły i testy integracyjne) | 291/291 (wcześniej 195) |
| `tsc -b`, `tsconfig.rules.json`, ESLint | 0 błędów |
| Vitest | 1666/1666 |
| `npm run build` | OK |
| E2E (pełny zestaw, dwa przebiegi) | 95/97 i 92/97 |

Porażki E2E nie wynikają z #80:

1. Znany kontrast licznika „(0)” w profilu (`MyListingsSection.tsx`). **Naprawione w #83**, zob. [audyt Sprintu 6](sprint-6-audit.md).
2. `listing-mobile`: formularz nie pojawia się w 5 s po wejściu na stronę, przed jakimkolwiek zapisem. W logu nie ma odmowy uprawnień, są za to komunikaty „Could not reach Cloud Firestore backend” (#70). Test powtórzony 6 razy na starych regułach padł 4 razy, na nowych 3 razy.
3. W drugim przebiegu dodatkowo `accessibility` (FAVORITES), `auth-a11y` (profil) i `mobile` (filtry): strona nie doczekała się danych w limicie czasu. `mobile` przeszedł potem we wszystkich 12 powtórzeniach. Dwa pierwsze powtórzono po 60 razy na każdej wersji reguł: 13 porażek na starych, 3 na nowych. W logach nie ma odmowy uprawnień, więc to niestabilność środowiska (#70), a nie skutek #80.

## 8. Kryteria akceptacji #80

- ✅ Testy reguł Firestore i Storage pokrywają odczyt, zapis i usuwanie dla właściciela, innego użytkownika i niezalogowanego.
- ✅ Brak sekretów w kodzie (skan plików i historii).
- ✅ Wnioski w tym dokumencie.
