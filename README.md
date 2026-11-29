# EW Skener

Skener za strategiju „EW strategija: 5 talasa“ na Bybit USDT perpetual ugovorima. Radi u browseru, sa javnim Bybit podacima, bez naloga i API ključeva.

Cilj: bar 20 dana u mesecu sa bar jednim A setupom.

## Šta radi
- **Traži sva 3 setupa na svim likvidnim USDT.P coinovima** (OI ≥ 10M $, promet ≥ 50M $, stariji od 14 dana). Šira mreža znači više dana sa setupom. Lista iz koraka 4 (OI 4h, pravi OI, najveći rast i pad) ostaje kao oznaka aktivnosti, ne kao filter. U Podešavanjima možeš vratiti „samo listu“.
  - **Setup 1, kraj impulsa:** 5 talasa, a EWO divergencija znači da W3 ima najveći EWO, dok W5 ima veću cenu i manji EWO.
  - **Setup 2, ulaz u talas 3:** talas 2 vratio je 50–78.6% talasa 1, RSI je u talasu 1 bio iznad 60, a EWO se u talasu 2 vratio do nule.
  - **Setup 3, ulaz u talas 5:** plitak talas 4 (23.6–38.2%) i najveći EWO u talasu 3.
- **Timeframe:** do 3 (5m–4h), podrazumevano 15m i 1h. Podtalasi setupa u zoni proveravaju se na nižem TF-u.
- **Ocena po odeljku 7:** 5/5 → 1R, 4/5 → 0.5R, 3 ili manje → nema trejda. Za svaki setup: ulaz, stop, invalidacija, cilj 1 i 2, R:R i veličina pozicije.
- **A lista:** setupi u zoni sada.
- **B lista:** setupi koji dolaze, sa zonom na koju postavljaš alert u Bybit aplikaciji.
- **Ovaj mesec:** kalendar dana sa A setupom i koliko fali do cilja.
- **Novi A setupi:** zvuk, vibracija i traka, dok je skener otvoren.
- **TradingView:** na Androidu dodir otvara aplikaciju na tom paru i TF-u (sa rezervom u browseru).
- **Rutina i limiti:** odmoran, vesti ±30 min, +2R, 2 gubitka, 3 trejda, −4R nedeljno.

## Na telefonu
Otvori `https://sarunac25-wq.github.io/ew-skener/` i klikni **Skeniraj**. Sa ~150 coinova skeniranje traje od pola minuta do minut.

Ako dobiješ grešku „Browser nije dobio odgovor od Bybita“:
1. Na dash.cloudflare.com: **Workers & Pages → Create → Create Worker → Deploy**.
2. **Edit code**, nalepi `cloudflare-worker.js`, pa **Deploy**.
3. Adresu Workera upiši u skeneru: **Podešavanja → API adresa**.

## Na računaru
Dvaput klikni na `ew-skener.html`. Ako browser blokira pozive, pokreni `python3 serve.py` (Windows: `py serve.py`).

## Granice
Count je heuristika. Potvrdu counta, alternativu i 5–3 na manjem TF-u radiš ručno na TradingView-u. Upozorenja rade samo dok je skener otvoren.
