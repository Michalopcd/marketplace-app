# Zdjęcia w aplikacji – źródła i licencje

Wszystkie zdjęcia w `public/images/` pochodzą z serwisu [Unsplash](https://unsplash.com) i są udostępnione na **[Licencji Unsplash](https://unsplash.com/license)** (darmowe użycie komercyjne i niekomercyjne, bez obowiązku podawania autora; nie wolno sprzedawać zdjęć bez znaczącej modyfikacji ani budować z nich konkurencyjnego serwisu ze zdjęciami). Żadne nie pochodzi z płatnej kolekcji Unsplash+.

Pliki zostały przycięte do proporcji 4:5 (640×800 px) i zapisane w formacie WebP. Zdjęcia kategorii mają też mniejszy wariant `<kategoria>-360.webp` (360×450 px, Issue #79) z tego samego pliku. Dodatkowe zdjęcia galerii (`listing-N-2.webp`, `listing-N-3.webp`, Issue #14) to kadry wycięte z tego samego zdjęcia źródłowego (Canvas API, bez zniekształcania proporcji), więc dotyczy ich ta sama licencja i ten sam autor. Podanie autorów jest dobrowolne, ale stosujemy je jako dobrą praktykę.

Zdjęcie główne HOME ma oryginalne proporcje 2:3 i cztery szerokości. Pliki zakodowano poza projektem narzędziem `sharp` z pliku o szerokości 2400 px: AVIF z jakością 50. Lista plików jest w `homeContent.ts` i `index.html`; test pilnuje zgodności. Źródło sprawdzono 29.12.2026 na stronie zdjęcia: ten sam plik, zwykła Licencja Unsplash (nie Unsplash+), która pozwala kopiować, zmieniać i rozpowszechniać zdjęcie, także komercyjnie. Na zdjęciu nie ma ludzi. Widać małe metki i logo na ubraniach; licencja nie daje praw do znaków towarowych, więc nie należy ich powiększać ani używać jako oznaczenia marki.

Przy dodawaniu nowych zdjęć: używaj wyłącznie zdjęć z licencją pozwalającą na użycie komercyjne i dopisz je do tej tabeli.

| Plik | Przedstawia | Autor | Źródło |
|---|---|---|---|
| `listings/listing-1.webp` | Wełniany płaszcz oversize | [Bundo Kim](https://unsplash.com/@bundo) | [Unsplash](https://unsplash.com/photos/zkHv9pvrE9U) |
| `listings/listing-1-2.webp` | Wełniany płaszcz oversize – zbliżenie paska (kadr z `listing-1.webp`) | [Bundo Kim](https://unsplash.com/@bundo) | [Unsplash](https://unsplash.com/photos/zkHv9pvrE9U) |
| `listings/listing-1-3.webp` | Wełniany płaszcz oversize – dolna część z kieszenią (kadr z `listing-1.webp`) | [Bundo Kim](https://unsplash.com/@bundo) | [Unsplash](https://unsplash.com/photos/zkHv9pvrE9U) |
| `listings/listing-2.webp` | Jeansy z wysokim stanem | [Ryan Moreno](https://unsplash.com/@ryanmoreno) | [Unsplash](https://unsplash.com/photos/UrcG58VhFzs) |
| `listings/listing-3.webp` | Sukienka midi w kwiaty | [Sanskrutihomes](https://unsplash.com/@sanskrutihomes) | [Unsplash](https://unsplash.com/photos/cRpcTf0VfuE) |
| `listings/listing-4.webp` | Sneakersy skórzane białe | [SJ](https://unsplash.com/@uxsj_ph) | [Unsplash](https://unsplash.com/photos/k-ottH-yojk) |
| `listings/listing-5.webp` | Kurtka jeansowa vintage | [Caio Coelho](https://unsplash.com/@smokthebikini) | [Unsplash](https://unsplash.com/photos/QRN47la37gw) |
| `listings/listing-5-2.webp` | Kurtka jeansowa vintage – zbliżenie kołnierza (kadr z `listing-5.webp`) | [Caio Coelho](https://unsplash.com/@smokthebikini) | [Unsplash](https://unsplash.com/photos/QRN47la37gw) |
| `listings/listing-5-3.webp` | Kurtka jeansowa vintage – kieszenie i guziki (kadr z `listing-5.webp`) | [Caio Coelho](https://unsplash.com/@smokthebikini) | [Unsplash](https://unsplash.com/photos/QRN47la37gw) |
| `listings/listing-6.webp` | Sweter z kaszmiru | [Joyful](https://unsplash.com/@joyfulcaptures) | [Unsplash](https://unsplash.com/photos/6qA8KYEk4bs) |
| `listings/listing-7.webp` | Torebka listonoszka | [Aurélia Dubois](https://unsplash.com/@aureliaduboisphotographie) | [Unsplash](https://unsplash.com/photos/xzrJCS4grC4) |
| `listings/listing-8.webp` | Kurtka puchowa męska | [Benjamin Szabo](https://unsplash.com/@szabo_beni123) | [Unsplash](https://unsplash.com/photos/3azXYMg-Y8o) |
| `listings/listing-9.webp` | Koszula lniana | [tian dayong](https://unsplash.com/@tonnnyj) | [Unsplash](https://unsplash.com/photos/S4f4apZd-hA) |
| `listings/listing-10.webp` | Botki na obcasie | [Kimia Zarifi](https://unsplash.com/@kimzifi) | [Unsplash](https://unsplash.com/photos/JOggnvdwDpo) |
| `listings/listing-11.webp` | Słuchawki bezprzewodowe z ANC | [Luke Peterson](https://unsplash.com/@ldpeterson11) | [Unsplash](https://unsplash.com/photos/lUMj2Zv5HUE) |
| `listings/listing-11-2.webp` | Słuchawki bezprzewodowe z ANC – prawy nausznik z logo (kadr z `listing-11.webp`) | [Luke Peterson](https://unsplash.com/@ldpeterson11) | [Unsplash](https://unsplash.com/photos/lUMj2Zv5HUE) |
| `listings/listing-11-3.webp` | Słuchawki bezprzewodowe z ANC – lewy nausznik (kadr z `listing-11.webp`) | [Luke Peterson](https://unsplash.com/@ldpeterson11) | [Unsplash](https://unsplash.com/photos/lUMj2Zv5HUE) |
| `listings/listing-12.webp` | Czytnik e-booków 6" | [Olga Tutunaru](https://unsplash.com/@otutunaru) | [Unsplash](https://unsplash.com/photos/RMgQQntEkWM) |
| `listings/listing-13.webp` | Aparat analogowy 35 mm | [Jonathan Talbert](https://unsplash.com/@jonathantalbertphotography) | [Unsplash](https://unsplash.com/photos/VtIQwaUn-GE) |
| `listings/listing-13-2.webp` | Aparat analogowy 35 mm – obiektyw i pryzmat (kadr z `listing-13.webp`) | [Jonathan Talbert](https://unsplash.com/@jonathantalbertphotography) | [Unsplash](https://unsplash.com/photos/VtIQwaUn-GE) |
| `listings/listing-13-3.webp` | Aparat analogowy 35 mm – korpus z obiektywem (kadr z `listing-13.webp`) | [Jonathan Talbert](https://unsplash.com/@jonathantalbertphotography) | [Unsplash](https://unsplash.com/photos/VtIQwaUn-GE) |
| `listings/listing-14.webp` | Smartwatch sportowy | [Auguras Pipiras](https://unsplash.com/@obuol) | [Unsplash](https://unsplash.com/photos/O43D6CYzxqM) |
| `listings/listing-15.webp` | Głośnik Bluetooth | [Jonas Jacobsson](https://unsplash.com/@jonasjacobsson) | [Unsplash](https://unsplash.com/photos/VSYq9nS-fY0) |
| `listings/listing-16.webp` | Zestaw ceramicznych kubków | [Praveen kumar Mathivanan](https://unsplash.com/@pkumar26) | [Unsplash](https://unsplash.com/photos/ITLqvcYcDoE) |
| `listings/listing-17.webp` | Lampa stołowa z rattanu | [Kristiina Klaas](https://unsplash.com/@psilocybe53) | [Unsplash](https://unsplash.com/photos/POReZjc4LdM) |
| `listings/listing-18.webp` | Pled z bawełny organicznej | [Costa Live](https://unsplash.com/@vendedorescostalive) | [Unsplash](https://unsplash.com/photos/G3ljETYuoo8) |
| `listings/listing-19.webp` | Lustro w drewnianej ramie | [Frank Hütter](https://unsplash.com/@sonicf) | [Unsplash](https://unsplash.com/photos/Ohw7Dskmgs0) |
| `listings/listing-20.webp` | Rower szosowy rozmiar 54 | [Victoire Joncheray](https://unsplash.com/@victoire_jonch) | [Unsplash](https://unsplash.com/photos/Np9o6AdsuDA) |
| `listings/listing-21.webp` | Mata do jogi | [Tuaans](https://unsplash.com/@tuaans_) | [Unsplash](https://unsplash.com/photos/YmaOkRjoBVc) |
| `listings/listing-22.webp` | Narty all-mountain 170 cm | [Darien Attridge](https://unsplash.com/@dariendesigns) | [Unsplash](https://unsplash.com/photos/OKa6B9tbt2o) |
| `listings/listing-23.webp` | Kolekcja książek - reportaże | [Studio Media](https://unsplash.com/@studiomediainc) | [Unsplash](https://unsplash.com/photos/9DaOYUYnOls) |
| `listings/listing-24.webp` | Gra planszowa strategiczna | [Zoshua Colah](https://unsplash.com/@zoshuacolah) | [Unsplash](https://unsplash.com/photos/2RXRfnnbelQ) |
| `listings/listing-25.webp` | Kombinezon zimowy dziecięcy | [Christian Bowen](https://unsplash.com/@chrishcush) | [Unsplash](https://unsplash.com/photos/o0xuaiUOUAM) |
| `listings/listing-26.webp` | Żółte kalosze dziecięce | [Joe Lee](https://unsplash.com/@leej3652) | [Unsplash](https://unsplash.com/photos/u9CCF4MYZLE) |
| `categories/fashion-women.webp` | Kategoria: Kobiety | [Thom Bradley](https://unsplash.com/@thombradley) | [Unsplash](https://unsplash.com/photos/mwa_nzFpnJw) |
| `categories/fashion-men.webp` | Kategoria: Mężczyźni | [Long Chung](https://unsplash.com/@chungj07) | [Unsplash](https://unsplash.com/photos/Gc5Rpu9186o) |
| `categories/fashion-kids.webp` | Kategoria: Dzieci | [T](https://unsplash.com/@tanyabarrow) | [Unsplash](https://unsplash.com/photos/5oM8cOCQ8cQ) |
| `categories/electronics.webp` | Kategoria: Elektronika | [Julian O'hayon](https://unsplash.com/@anckor) | [Unsplash](https://unsplash.com/photos/Bs-zngH79Ds) |
| `categories/home.webp` | Kategoria: Dom | [Toa Heftiba](https://unsplash.com/@heftiba) | [Unsplash](https://unsplash.com/photos/TWOnvtstmeU) |
| `categories/sports.webp` | Kategoria: Sport | [Elizabeth Dunne](https://unsplash.com/@geek_freelance) | [Unsplash](https://unsplash.com/photos/Bm7K7r5IaAU) |
| `categories/other.webp` | Kategoria: Inne | [Laura V.](https://unsplash.com/@lauravsn_) | [Unsplash](https://unsplash.com/photos/ZP1FN8wkprU) |
| `home/hero-480.avif`, `-720`, `-1080`, `-1440` | Zdjęcie główne HOME: ubrania na wieszakach w studio (Issue #84) | [Luiz Rogério Nunes](https://unsplash.com/@luizr_ph) | [Unsplash](https://unsplash.com/photos/c1PUO_v5vyU) |
