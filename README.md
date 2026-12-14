# EW Skener

Skener za Bybit USDT perpetual (USDT.P) po strategiji „EW strategija: 5 talasa“. Glavni setup je **5W short**: kraj impulsa od 5 talasa nagore, uz EWO divergenciju. Radi u browseru, sa javnim Bybit podacima, bez naloga i API ključeva.

## Šta vidiš
- **Najbolje sada:** najviše 12 coinova, poređanih ovim redom:
  1. okidač 5W,
  2. 5W short u zoni ulaza,
  3. priprema 5W short (talas 5 je u zoni završetka),
  4. 5W long,
  5. Setup 2 i 3,
  6. nagla pomeranja i OI.
- **Svi USDT.P coinovi uživo:**
  - cena se osvežava svakih 5–10 s;
  - promene za 5m, 15m, 1h, 2h, 4h, 1D, 1W, 1M i 1Y;
  - promet, OI $, OI 4h, pravi OI i funding;
  - signal setupa.
  - Može se pretraživati, sortirati po svakoj koloni i filtrirati: Svi, Likvidnost, OI raste, OI pada, Moveri, Setupi.
- **Pragovi za promenu:**
  - zadati: 5m 5%, 15m 5%, 1h 10%, 2h 20%;
  - moj predlog: 4h 25%, 1D 30%, 1W 50%, 1M 100%, 1Y 300%.
  - Sve se menja u Alerti → „Moveri“. Polje je obojeno kad promena pređe pola praga, a jače kad pređe prag.
- **BTC kontekst:** EWO 1h (prednost long ili short) i upozorenje na jak impuls.

## Kako se traži 5W short
- **Pravila talasa:** 5 talasa bez prekršenog pravila (2 ne ispod 0, 3 nije najkraći, 4 ne ulazi u 1).
- **EWO divergencija (EWO_LB, EMA 5 − EMA 35):** W3 ima najveći EWO, a W5 ima veću cenu i manji EWO od W3.
- **Talas 5:** u zoni 0.618–1.0 × talas 1 ili na liniji kanala, sa 5 podtalasa na nižem TF-u.
- **Faze:**
  - **priprema:** talas 5 u zoni završetka;
  - **u zoni:** posle vrha, zona ulaza 50–61.8% prvog pada;
  - **okidač:** Composite Index preseče svoje proseke na nižem TF-u dok je cena u zoni.
- Za svaki setup: stop, cilj 1 i 2, R:R, ocena po odeljku 7 strategije (5/5 → 1R, 4/5 → 0.5R) i veličina pozicije.
- Struktura se gleda na 15m i 1h (menja se u Podešavanjima). Provera ide 20 s posle zatvaranja svake sveće, a za setupe posle vrha svakog minuta.

## Alerti
Šta šalje:
- okidač 5W;
- 5W u zoni;
- priprema;
- poništenje (cena iznad vrha W5);
- Setup 2 i 3;
- moveri po pragovima;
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
  - Besplatni ntfy.sh dozvoljava 250 poruka dnevno. Posle 200 skener šalje samo važne alerte, posle 240 samo okidače, a na 250 staje do sutra.
  - Naziv teme je kao lozinka: ne deli ga.
- **WhatsApp:** preko CallMeBot-a (nezvanično).
- **U samom skeneru:** zvuk, vibracija i obaveštenja browsera.

Alerti se šalju samo dok je skener otvoren negde. Za 24/7 ga drži otvorenog na računaru kod kuće i uključi Podešavanja → „Radi i kad je kartica u pozadini“. Token i brojevi ostaju samo u tom browseru.

## Pokretanje
- **Telefon:** `https://sarunac25-wq.github.io/ew-skener/`
- **Računar:** dvaput klikni na `ew-skener.html`. Ako browser blokira pozive, pokreni `python3 serve.py` (Windows: `py serve.py`).
- Ako dobiješ grešku „Nema odgovora od Bybita“, napravi Cloudflare Worker iz `cloudflare-worker.js` i upiši njegovu adresu u Podešavanja → API adresa.

## IronFox
- Da se svi linkovi (ntfy, Telegram, ovaj chat) otvaraju u IronFox-u, postavi ga kao podrazumevani browser: Android Podešavanja → Aplikacije → Podrazumevane aplikacije → Browser → IronFox. U Telegramu isključi njegov ugrađeni browser, inače Telegram otvara linkove u sebi.
- Prenos podešavanja: u starom browseru otvori Podešavanja → „Prenos u drugi browser“ → „Kopiraj kod i otvori u IronFox-u“ (isto dugme je i na `dijagnostika.html`). U IronFox-u nalepi kod u traku na vrhu skenera. Kod nosi i Telegram token i ntfy temu, ne šalji ga nikome.
- Skener drži otvoren samo u jednom browseru, inače alerti stižu duplo i ntfy kvota se troši duplo brže.
- IronFox po defaultu gasi JIT. Skener radi i bez njega: u Firefox-u 162 bez JIT-a računanje je 3 do 4 puta sporije, a učitavanje traje isto, jer ga ograničava broj zahteva ka Bybitu. JIT se uključuje u IronFox podešavanjima → Security, uz nešto slabiju zaštitu browsera.
- IronFox po defaultu blokira obaveštenja sajtova. Alerti stižu preko ntfy-ja i Telegrama, oni ne zavise od browsera.
- IronFox po defaultu ne da sajtovima da otvaraju druge aplikacije. Ako dugme za TradingView ne otvori aplikaciju, dozvoli to u podešavanjima IronFox-a ili u skeneru stavi Podešavanja → „TradingView otvara“ → „browser“.
- Ako IronFox lažira vremensku zonu (UTC), skener računa vreme alerta i pregleda po beogradskom vremenu.

## Ako se skener ne otvara (crn ili prazan ekran)
1. Zatvori karticu na X i otvori link ponovo direktno u Brave-u, ne iz Telegrama ili ntfy-ja.
2. Ako je i dalje crno: `https://sarunac25-wq.github.io/ew-skener/dijagnostika.html`. Jednim otvaranjem proverava Bybit, skripte, memoriju i brzinu telefona, i nudi brisanje privremenih podataka. Dugme „Kopiraj izveštaj“ daje tekst bez tokena i ntfy teme.
3. Bezbedni režim (samo tabela cena i alerti za pomeranja): `…/ew-skener.html?safe=1`.
4. Ako se skener dva puta zaredom ugasi dok se učitava, treće otvaranje samo prelazi u bezbedni režim. Dugme „Pokreni pun skener“ vraća pun režim, ali setupe traži samo na 60 najprometnijih coinova. Vrati na sve likvidne u Podešavanjima kad proveriš da telefon to podnosi.

## Granice
- Count je heuristika. Glavni i alternativni count i strukturu potvrdi na TradingView-u (zlatno pravilo 1).
- Skener poštuje Bybitovo ograničenje (najviše 250 zahteva u 5 s, granica je 600). Posle Bybitove blokade (403) čeka 11 minuta pre novog pokušaja.
- Setupi se traže na svim likvidnim coinovima, i na telefonu. Na slabom telefonu Podešavanja → „Setupi se traže na“ smanjuju to na 120 ili 60 najprometnijih; tada „Najbolje sada“ piše koliko je coinova preskočeno. Coin koji već ima setup ostaje praćen i kad ispadne iz tog broja. Tabela cena i alerti za pomeranja uvek pokrivaju sve coinove.
- Prvo učitavanje na telefonu traje oko pola minuta do dva minuta, zavisno od telefona i interneta.
