# EW Skener

Skener za Binance USDⓈ-M perpetual (USDT.P) kripto coinove po strategiji „EW strategija: 5 talasa“. Glavni setup je **5W short**: kraj impulsa od 5 talasa nagore, uz EWO divergenciju. Radi u browseru, sa javnim Binance futures podacima, bez naloga i API ključeva. Akcije, zlato i ostali TradFi ugovori, indeksi i USDC ugovori nisu u skeneru.

## Šta vidiš
- **Najbolje sada:** najviše 12 coinova, poređanih ovim redom:
  1. okidač 5W,
  2. 5W short u zoni ulaza,
  3. priprema 5W short (talas 5 je u zoni završetka),
  4. 5W long,
  5. Setup 2 i 3,
  6. nagla pomeranja i OI.
- **Svi USDT.P coinovi uživo:**
  - cene svih coinova se osvežavaju na 5 s (REST), a coinovi koji su na ekranu i BTC stižu uživo preko Binance WebSocket-a, na 2 s (oznaka ● pored cene);
  - promene za 5m, 15m, 1h, 2h, 4h, 1D, 1W, 1M i 1Y, na dve decimale;
  - promet, OI $, OI 4h, pravi OI i funding;
  - signal setupa.
  - Može se pretraživati, sortirati po svakoj koloni i filtrirati: Svi, Likvidnost, OI raste, OI pada, Moveri, Setupi.
- **Pragovi za promenu:**
  - zadati: 5m 5%, 15m 5%, 1h 10%, 2h 20%;
  - moj predlog: 4h 25%, 1D 30%, 1W 50%, 1M 100%, 1Y 300%.
  - Sve se menja u Alerti → „Moveri“. Polje je obojeno kad promena pređe pola praga, a jače kad pređe prag.
- **BTC kontekst:** EWO 1h (prednost long ili short) i upozorenje na jak impuls.

## Kako se računaju promene
- Svaki prozor je klizni i tačan: 5m je cena sada prema ceni pre tačno 5 minuta, ne od početka sveće.
- Vreme je Binance-ovo, ne vreme telefona: skener više puta meri razliku sata (uzima najbrže merenje) i ispravlja je sam.
- Svaka cena nosi vreme svog poslednjeg trejda (REST) ili događaja (WebSocket), a ne vreme kad je stigla do telefona. Coin bez trejda u prozoru pokazuje tačno 0%.
- 5m do 4h: iz istorije cena (1m sveće na početku, pa tačke na 2–5 s i na 30 s), sa interpolacijom između tačaka.
- **Tačna referenca iz Binance 1s sveća:** za sve coinove na ±30% od praga alerta, za coinove na ekranu čija je promena bar 20% praga i pre svakog alerta blizu praga, cena od pre tačno 5m … 4h čita se na sekundu.
  - Provereno uživo prema Binance 1s svećama: medijana odstupanja 0,003–0,04 procentnih poena, a sa 1s referencom 0,000.
  - Bez 1s reference, kod coinova koji jako skaču (daleko od praga i van ekrana), 1h–4h u prvim satima posle otvaranja skenera može da odstupa i do 1 procentnog poena. Alerte to ne pogađa.
- 1D: kao na Binance-u (klizno 24h). Otvaranje od pre 24 h stiže iz 24h tickera na 1 min, a za coinove na WebSocket-u uživo.
- 1W, 1M i 1Y: cena od pre tačno 7, 30 i 365 dana iz 5m, 15m i 1h sveća. Coin mlađi od prozora nema tu vrednost.
- OI: Binance nema OI u tickerima, pa skener čita OI za likvidne coinove na 5 min, a za coinove na ekranu na 1 min. OI 4h je iz Binance istorije OI-a na 5 min, interpolisano na tačno 4 h unazad. OI $ je OI × živa cena.
- Funding: na 5 min, preračunat na 8 h i za coinove kojima Binance naplaćuje funding na 4 h ili 1 h.
- Prikazana cena je Binance-ova poslednja cena, sa onoliko decimala koliki je korak cene ugovora.

## Kako se traži 5W short
- **Pravila talasa:** 5 talasa bez prekršenog pravila (2 ne ispod 0, 3 nije najkraći, 4 ne ulazi u 1).
- **EWO divergencija (EWO_LB, EMA 5 − EMA 35):** W3 ima najveći EWO, a W5 ima veću cenu i manji EWO od W3.
- **Talas 5:** u zoni 0.618–1.0 × talas 1 ili na liniji kanala, sa 5 podtalasa na nižem TF-u.
- **Faze:**
  - **priprema:** talas 5 u zoni završetka;
  - **u zoni:** posle vrha, zona ulaza 50–61.8% prvog pada;
  - **okidač:** Composite Index preseče svoje proseke na nižem TF-u dok je cena u zoni.
- Za svaki setup: stop, cilj 1 i 2, R:R, ocena po odeljku 7 strategije (5/5 → 1R, 4/5 → 0.5R) i veličina pozicije.
- Struktura se gleda na 15m i 1h (menja se u Podešavanjima). Provera ide 20 s posle zatvaranja svake sveće (po Binance vremenu), a za setupe posle vrha svakog minuta. Posle prvog učitavanja skida se samo dopuna sveća, ne cela istorija.

## Alerti
Alerta za setupe nema: 5W, Setup 2 i 3 vidiš samo u „Najbolje sada“ i u tabeli.

Šta šalje:
- moveri po pragovima (alert je „jak“ kad promena pređe 2× prag). Blizu praga (do 1.5× prag) skener pre slanja proveri tačnu cenu iz Binance 1s sveća. Ako je stvarna promena ispod praga, alert ne ide. Oznaka ✓ u alertu znači da je promena proverena;
- promena BTC prednosti;
- upozorenje 30 min pre vesti koje upišeš;
- pregled u 08:45 i 15:15.

Gde:
- **Telegram:** napravi bota preko @BotFather, upiši token i klikni „Pronađi moj chat ID“.
- **ntfy:** push na telefon, bez naloga.
  1. Instaliraj aplikaciju ntfy iz Google Play prodavnice.
  2. U skeneru otvori Alerti → „Gde i za šta“ i klikni „Napravi naziv“.
  3. Na telefonu klikni „Pretplati se u ntfy aplikaciji“ (link `ntfy://ntfy.sh/<tema>` otvara aplikaciju i pretplaćuje temu).
  4. Klikni „Pošalji test“.
  5. Ako skener radi na računaru, tamo upiši isti naziv teme (dugme „Kopiraj naziv“).
  - Besplatni ntfy.sh dozvoljava 250 poruka dnevno. Posle 200 skener šalje samo jake alerte, BTC, vesti i pregled, a na 250 staje do sutra.
  - Naziv teme je kao lozinka: ne deli ga.
- **WhatsApp:** preko CallMeBot-a (nezvanično).
- **U samom skeneru:** zvuk, vibracija i obaveštenja browsera ili Android aplikacije.

Alerti se šalju samo dok je skener otvoren negde: na računaru (Podešavanja → „Radi i kad je kartica u pozadini“) ili u Android aplikaciji (Podešavanja → „Radi u pozadini i kad je ekran ugašen“). Token i brojevi ostaju samo u tom browseru ili aplikaciji.

## Pokretanje
- **Telefon:** `https://sarunac25-wq.github.io/ew-skener/`
- **Android aplikacija:** vidi ispod.
- **Računar:** dvaput klikni na `ew-skener.html`. Ako browser blokira pozive, pokreni `python3 serve.py` (Windows: `py serve.py`).
- Ako dobiješ grešku „Nema odgovora od Binance-a“ ili „Binance ne dozvoljava pristup sa ove lokacije (451)“:
  1. isključi VPN. Binance futures ne radi iz nekih zemalja (npr. iz SAD-a), pa VPN sa izlazom tamo dobija 451;
  2. otvori `dijagnostika.html`: ona razlikuje „nema mreže“ od „Binance odgovara, ali browser ne sme da pročita odgovor“ (najčešće blokada lokacije zbog VPN-a);
  3. samo ako je lokacija dozvoljena, a browser i dalje blokira odgovor (CORS): napravi Cloudflare Worker iz `cloudflare-worker.js` i upiši njegovu adresu, npr. `https://ime.workers.dev`, u Podešavanja → API adresa. Worker ne zaobilazi blokadu lokacije.

## Android aplikacija
1. Preuzmi `https://sarunac25-wq.github.io/ew-skener/ew-skener.apk` (dugme je i u skeneru, pod Podešavanja).
2. Otvori preuzeti fajl. Android traži dozvolu „Instaliraj nepoznate aplikacije“ za browser kojim si preuzeo: dozvoli.
3. Ako Play Protect upozori na nepoznatu aplikaciju: „Više detalja“ → „Ipak instaliraj“.
4. Pri prvom otvaranju dozvoli obaveštenja.
5. Podešavanja iz browsera: u browseru „Prenos u drugi browser“ → kopiraj kod, pa ga nalepi u traku na vrhu aplikacije.

Šta dobijaš u odnosu na browser:
- prava Android obaveštenja (dok gledaš skener bez zvuka, jer skener sam pišti);
- rad u pozadini i kad je ekran ugašen: stalno obaveštenje „EW Skener radi u pozadini“, sa dugmetom „Zaustavi“. Aplikacija traži i izuzeće od štednje baterije, inače ga telefon uspava;
- opciju da ekran ostane upaljen.

Skener u aplikaciji se ažurira sam, jer aplikacija učitava ovu istu stranicu: prelazak na Binance ne traži novu aplikaciju. Od v13 skener na 10 minuta proverava da li je objavljena nova verzija i učitava je sam čim nije na ekranu (u aplikaciji i u browseru); dok je na ekranu, nudi dugme „Učitaj sada“. Verzija piše pored naslova, npr. „Binance · v13“. Novu aplikaciju treba preuzeti samo kad skener to javi. Ako instalacija nove verzije javi da se paket ne slaže, prenesi podešavanja kodom, deinstaliraj staru i instaliraj novu.

Izvorni kod je u `android/`, a pravi se sa `android/build.sh`, bez Gradle-a. Ključ za potpis nije u ovom repou.

## IronFox
- Da se svi linkovi (ntfy, Telegram, ovaj chat) otvaraju u IronFox-u, postavi ga kao podrazumevani browser: Android Podešavanja → Aplikacije → Podrazumevane aplikacije → Browser → IronFox. U Telegramu isključi njegov ugrađeni browser, inače Telegram otvara linkove u sebi.
- Prenos podešavanja: u starom browseru otvori Podešavanja → „Prenos u drugi browser“ → „Kopiraj kod i otvori u IronFox-u“ (isto dugme je i na `dijagnostika.html`). U IronFox-u nalepi kod u traku na vrhu skenera. Kod nosi i Telegram token i ntfy temu, ne šalji ga nikome.
- Skener drži otvoren samo u jednom browseru, inače alerti stižu duplo i ntfy kvota se troši duplo brže.
- IronFox po defaultu gasi JIT. Skener radi i bez njega: u Firefox-u 162 bez JIT-a računanje je 3 do 4 puta sporije, a učitavanje traje isto, jer ga ograničava broj zahteva ka Binance-u. JIT se uključuje u IronFox podešavanjima → Security, uz nešto slabiju zaštitu browsera.
- IronFox po defaultu blokira obaveštenja sajtova. Alerti stižu preko ntfy-ja i Telegrama, oni ne zavise od browsera.
- IronFox po defaultu ne da sajtovima da otvaraju druge aplikacije. Ako dugme za TradingView ne otvori aplikaciju, dozvoli to u podešavanjima IronFox-a ili u skeneru stavi Podešavanja → „TradingView otvara“ → „browser“.
- Ako IronFox lažira vremensku zonu (UTC), skener računa vreme alerta i pregleda po beogradskom vremenu.

## Ako se skener ne otvara (crn ili prazan ekran)
1. Zatvori karticu na X i otvori link ponovo direktno u Brave-u, ne iz Telegrama ili ntfy-ja.
2. Ako je i dalje crno: `https://sarunac25-wq.github.io/ew-skener/dijagnostika.html`. Jednim otvaranjem proverava Binance (REST i WebSocket), skripte, memoriju i brzinu telefona, i nudi brisanje privremenih podataka. Dugme „Kopiraj izveštaj“ daje tekst bez tokena i ntfy teme.
3. Bezbedni režim (samo tabela cena i alerti za pomeranja): `…/ew-skener.html?safe=1`.
4. Ako se skener dva puta zaredom ugasi dok se učitava, treće otvaranje samo prelazi u bezbedni režim. Dugme „Pokreni pun skener“ vraća pun režim, ali setupe traži samo na 60 najprometnijih coinova. Vrati na sve likvidne u Podešavanjima kad proveriš da telefon to podnosi.

## Granice
- Count je heuristika. Glavni i alternativni count i strukturu potvrdi na TradingView-u (zlatno pravilo 1).
- Skener troši najviše 1000 od 2400 jedinica „težine“ zahteva u minuti, koliko Binance dozvoljava po IP adresi. Cenama i tačnim proverama uvek ostaje rezerva, pa cene ne zastaju ni dok se učitava istorija. Ako Binance ipak odbije zahteve:
  - posle 429 skener prepolovi brzinu na 10 min;
  - posle 418 (blokada IP adrese) čeka bar 15 min;
  - posle 403 čeka 11 min;
  - posle 451 (zabranjena lokacija) čeka 30 min.
- Setupi se traže na svim likvidnim coinovima, i na telefonu. Na slabom telefonu Podešavanja → „Setupi se traže na“ smanjuju to na 120 ili 60 najprometnijih; tada „Najbolje sada“ piše koliko je coinova preskočeno. Coin koji već ima setup ostaje praćen i kad ispadne iz tog broja. Tabela cena i alerti za pomeranja uvek pokrivaju sve coinove.
- Prvo učitavanje: cene i tabela su tu odmah. Istorija 5m–4h za svih 515 coinova stiže za oko 2 minuta, a 1W/1M/1Y za 4–5 minuta (posle toga je 3 h u kešu browsera).
- Likvidnost (promet 24h od $50M) trenutno prelazi oko 40 coinova, jer Binance ima mnogo malih coinova. Setupi se traže samo na njima, a prag menjaš u Podešavanjima.
- Uživo (WebSocket) prati samo coinove na ekranu, najviše 40, na 2 s (toliko često Binance šalje cenu u miniTicker strimu). Opcija „svi coinovi“ šalje sve na 1 s, ali troši do 160 MB na sat. Podešavanja → „Cene uživo“ menja to ili isključuje. Dok skener nije na ekranu, WebSocket je ugašen, a alerte daje REST anketa na 30 s.
- Potrošnja interneta (izmereno, uz gzip kompresiju): pri otvaranju oko 14 MB, a dok je skener na ekranu 14–20 MB na sat. Najviše troše cene svih coinova na 5 s (oko 7 MB/h) i 24h ticker (oko 3,5 MB/h), pa 1s reference (oko 3 MB/h). Osvežavanje cena na 10 s (Podešavanja) štedi oko 3,5 MB/h.
- U pozadini Android i WebView mogu dodatno da uspore anketu (do jednom u minuti). Aplikacija je budi svakih 5 s, ali na nekim telefonima štednja baterije ipak gasi pozadinu.
