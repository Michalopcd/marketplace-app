# Wdrożenie produkcyjne

Konfiguracja Firebase, wdrożenie, aktualizacja i ręczne testy produkcji. Praca lokalna: [SETUP](SETUP.md). Uprawnienia i sekrety: [SECURITY](SECURITY.md).

> **Stan na 29.12.2026:** projekt produkcyjny nie został jeszcze wybrany ani wdrożony. Poniższych kroków w chmurze nikt jeszcze nie wykonał. Zakres: [Issue #84](https://github.com/Michalopcd/marketplace-app/issues/84).

| Gotowe w repozytorium, sprawdzone lokalnie | Do zrobienia |
|---|---|
| Rozdzielenie środowisk i blokady przed użyciem produkcji w testach | [A. Konfiguracja Firebase Console](#a-konfiguracja-firebase-console) |
| Generator reguł z produkcyjnym bucketem, indeksy | [B. Pierwsze wdrożenie](#b-pierwsze-wdrożenie) |
| Hosting: adresy podstron, nagłówki, cache | [D. Ręczny smoke test](#d-ręczny-smoke-test) |
| Kontrola projektu i buildu przed wdrożeniem | [E. Lighthouse na publicznym adresie](#e-lighthouse-na-publicznym-adresie) |
| Zasady hasła zgodne z polityką Firebase | Włączenie tej polityki w konsoli (krok A4) |

W poleceniach zastąp `PROJECT_ID` identyfikatorem projektu produkcyjnego.

## A. Konfiguracja Firebase Console

Te kroki wykonuje właściciel konta. **Kroki 6 i 7 mogą generować koszty.**

1. **Projekt.** Utwórz nowy projekt, przeznaczony tylko na produkcję. Google Analytics nie jest potrzebne.
2. **Aplikacja webowa.** Project settings → General → Your apps → Web. Dane konfiguracji przydadzą się w kroku 8.
3. **Authentication.** Włącz tylko **Email/Password**, bez logowania linkiem.
4. **Polityka haseł.** Authentication → Settings → Password policy:

   | Ustawienie | Wartość |
   |---|---|
   | Tryb | Require |
   | Minimalna długość | 8 |
   | Wielka litera | wymagana |
   | Znak specjalny | wymagany |
   | Mała litera, cyfra | niewymagane |
   | Wymuszanie zmiany hasła przy logowaniu | wyłączone |

   Wartości muszą odpowiadać formularzowi rejestracji (`src/utils/authSchemas.ts`). Ochronę przed sprawdzaniem adresów (Email enumeration protection) zostaw włączoną.
5. **Firestore.** Edycja Standard, baza `(default)`, tryb **production**, zalecany region `europe-central2` (Warszawa). **Regionu nie da się później zmienić.**
6. **Plan Blaze.** [Storage go wymaga](https://firebase.google.com/docs/storage/web/start). Od razu ustaw alert budżetowy. Alert tylko powiadamia, nie zatrzymuje opłat.
7. **Storage.** Utwórz domyślny bucket w trybie **production**. Darmowy limit obejmuje tylko wybrane regiony w USA; Warszawa jest bliżej użytkowników, ale płatna od początku.
8. **`.env.production`.** Utwórz plik i wpisz dane z kroku 2. Plik jest ignorowany przez Git; nie wysyłaj go nikomu.

   ```powershell
   Copy-Item .env.example .env.production
   ```
9. **Autoryzowane domeny.** Authentication → Settings → Authorized domains: zostaw `PROJECT_ID.web.app` i `PROJECT_ID.firebaseapp.com`, usuń `localhost`. Lokalnie używamy emulatorów.
10. **Klucz API**, dopiero po udanym smoke teście. Google Cloud Console → APIs & Services → Credentials: ogranicz klucz do obu domen (HTTP referrers) i powtórz logowanie.

Nie wklejaj reguł ani indeksów ręcznie: trafią z repozytorium. Nie twórz klucza konta serwisowego, projekt go nie potrzebuje.

## B. Pierwsze wdrożenie

Wdrażaj z aktualnego `main`, bez niezatwierdzonych zmian i z zielonym GitHub Actions.

1. Sprawdź projekt lokalnie:

   ```powershell
   npx tsc -b
   ```
   ```powershell
   npm run lint
   ```
   ```powershell
   npm run test:coverage
   ```
   ```powershell
   npx firebase emulators:exec --only "auth,firestore,storage" --project demo-now-marketplace "npm run test:rules"
   ```
2. Zbuduj aplikację i sprawdź rozmiar kodu startowego:

   ```powershell
   npm run build:production
   ```
   ```powershell
   npm run check:start-js
   ```
3. Zaloguj się w Firebase CLI (otworzy się przeglądarka):

   ```powershell
   npx firebase login
   ```
4. Wdróż **najpierw reguły i indeksy**, żeby aplikacja nigdy nie działała bez nich:

   ```powershell
   npx firebase deploy --only "firestore,storage" --project PROJECT_ID --config firebase.production.json
   ```
5. Wdróż aplikację:

   ```powershell
   npx firebase deploy --only hosting --project PROJECT_ID --config firebase.production.json
   ```
6. Wykonaj [smoke test](#d-ręczny-smoke-test).

Zawsze podawaj `--project` i `--config`. Bez nich CLI użyje konfiguracji emulatorów i odmówi. Odmowa pojawi się też, gdy projekt nie zgadza się z `.env.production` albo po buildzie zmienił się kod, konfiguracja lub `dist/`. Popraw wtedy przyczynę i powtórz krok 2.

## C. Aktualizacja i cofanie

**Aktualizacja:** powtórz kroki B1–B5 bez logowania, a potem sprawdź na stronie to, co się zmieniło. Jeśli zmieniły się reguły, wykonaj cały smoke test.

- Nowe reguły działają od razu także dla osób z otwartą starszą wersją strony. Zmiana, która zaostrza reguły, musi przyjmować dane wysyłane przez obie wersje.
- Po wdrożeniu znikają pliki poprzedniej wersji. Osoba z otwartą starą stroną może zobaczyć błąd ładowania podstrony; pomaga odświeżenie.

**Cofnięcie aplikacji:** Firebase Console → Hosting → historia wydań → Rollback przy poprzedniej wersji.

**Cofnięcie reguł:** cofnięcie Hostingu ich nie zmienia. Przywróć poprzednią wersję plików reguł w repozytorium, powtórz `build:production` i krok B4.

## D. Ręczny smoke test

Automatycznych testów E2E **nie uruchamiamy na produkcji**. Użyj dwóch własnych kont testowych. Zmieniaj i usuwaj wyłącznie dane utworzone w tym teście, nigdy dane innych osób.

**Strona i Hosting**

- [ ] `https://PROJECT_ID.web.app` otwiera się przez HTTPS; zdjęcie główne i fonty się wczytują.
- [ ] Wejście wprost na `/marketplace` i odświeżenie strony działają.
- [ ] Nieznany adres pokazuje stronę błędu 404 aplikacji.
- [ ] Konsola przeglądarki nie pokazuje błędów, a żądania nie trafiają na `127.0.0.1`.
- [ ] Brakujący plik daje 404 i **nie** ma rocznego `cache-control`. Emulator dodaje ten nagłówek także do 404, więc wynik zapisz w [SECURITY](SECURITY.md):

  ```powershell
  curl.exe -I https://PROJECT_ID.web.app/assets/nie-ma.js
  ```

**Konto A**

- [ ] Formularz odrzuca hasło `Secret123+` i wyjaśnia to przy polu.
- [ ] Rejestracja z poprawnym hasłem prowadzi do profilu; sesja zostaje po odświeżeniu.
- [ ] Wylogowanie i ponowne logowanie działają; błędne hasło daje jeden ogólny komunikat.
- [ ] Edycja profilu i zdjęcia profilowego zapisuje się i zostaje po odświeżeniu, także w nagłówku; po ponownym zalogowaniu zdjęcie nadal tam jest.
- [ ] Zdjęcie profilowe da się zapisać w Chrome (WebP) i w Safari (JPEG); na koncie B widać je na karcie sprzedającego.
- [ ] Dodanie ogłoszenia z dwoma zdjęciami działa; zdjęcia mają adres `firebasestorage.googleapis.com`.
- [ ] Edycja i oznaczenie jako sprzedane działają.

**Konto B, w oknie prywatnym**

- [ ] Widzi ogłoszenie i publiczny profil konta A, bez adresu e-mail.
- [ ] Nie ma przycisków edycji ani usuwania; wejście na adres edycji ogłoszenia A nie pozwala go zmienić.
- [ ] Dodanie do ulubionych zostaje po odświeżeniu; usunięcie też.
- [ ] HOME, MARKETPLACE, Ulubione i „Moje ogłoszenia” pokazują dane bez błędu uprawnień ani brakującego indeksu (limity list sprawdzono dotąd tylko w emulatorze).

**Reguły w konsoli**

- [ ] Rules Playground w Firestore: konto B nie może zmienić ogłoszenia A ani odczytać ulubionych A, a gość nie może niczego zapisać.
- [ ] Opublikowane reguły zawierają produkcyjny bucket i nie zawierają `127.0.0.1`.

**Sprzątanie**

- [ ] Konto A usuwa swoje ogłoszenie, a jego zdjęcia znikają z folderu w Storage.
- [ ] Konta testowe usuń w konsoli dopiero po sprawdzeniu identyfikatora (UID). Usuń też ich dokumenty w `users/{uid}`.

Jeśli punkt nie przejdzie, zapisz krok i komunikat z konsoli przeglądarki, bez haseł i tokenów.

## E. Lighthouse na publicznym adresie

Wykonaj co najmniej 3 pomiary na telefonie i 3 na komputerze, w oknie prywatnym bez rozszerzeń, i zapisz wszystkie wyniki w [audycie wydajności](audits/sprint-6-performance-audit.md). Cel: Performance ponad 90 na telefonie. Wyniki z emulatorów nie są wynikami produkcyjnymi.
