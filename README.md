# USDT.P Skener

Skener sa tri Coinalyze filtera iz rutine pre sesije (koraci 3–4), na Bybit USDT perpetual ugovorima. Radi u browseru, sa javnim Bybit podacima, bez naloga i API ključeva. Ne broji talase i ne traži divergencije.

## Tri filtera
| Filter | Uslovi |
|---|---|
| Likvidnost | promet 24h ≥ 50M $ (uslov OI ≥ 10M $ je isključen) |
| OI raste | isto + promena OI 4h > +5% |
| OI pada | isto + promena OI 4h < −5% |

- Samo Bybit USDT.P. Preskače coinove mlađe od 14 dana, delisting i coinove iz polja „Isključi“.
- Pragovi se menjaju u **Podešavanjima**.
- Na svakoj kartici:
  - pravi OI = promena OI − promena cene, za 4h;
  - tumačenje za 4h: novi longovi, novi shortovi, zatvaranje shortova ili zatvaranje longova;
  - funding preračunat na 8h.
- **Kopiraj za TradingView:** izabrani filter kao `BYBIT:SOLUSDT.P,...`.
- **TradingView na Androidu:** dodir otvara aplikaciju na tom paru.

## Na telefonu
Otvori `https://sarunac25-wq.github.io/ew-skener/` i klikni **Skeniraj**.

Ako dobiješ grešku „Browser nije dobio odgovor od Bybita“:
1. Na dash.cloudflare.com: **Workers & Pages → Create → Create Worker → Deploy**.
2. **Edit code**, nalepi `cloudflare-worker.js`, pa **Deploy**.
3. Adresu Workera upiši u skeneru: **Podešavanja → API adresa**.

## Na računaru
Dvaput klikni na `ew-skener.html`. Ako browser blokira pozive, pokreni `python3 serve.py` (Windows: `py serve.py`).
