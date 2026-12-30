// Cloudflare Worker: prosleđuje javne Binance futures tržišne podatke (USDⓈ-M) i dodaje CORS zaglavlje,
// da bi skener radio iz browsera i kad browser blokira direktne pozive (CORS). Bez ključeva i bez naloga na Binance-u.
// Ne zaobilazi Binance-ovu blokadu lokacije: ako Binance odbije lokaciju Worker-a (451), odgovor stiže takav kakav je.
const UPSTREAM = 'https://fapi.binance.com';
const ALLOWED = /^\/(fapi\/v[12]\/|futures\/data\/)/;

export default {
  async fetch(req) {
    const url = new URL(req.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Expose-Headers': 'Retry-After',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET' || !ALLOWED.test(url.pathname)) {
      return new Response('Samo GET /fapi/v1/*, /fapi/v2/* i /futures/data/*', { status: 404, headers: cors });
    }
    const r = await fetch(UPSTREAM + url.pathname + url.search, { headers: { 'User-Agent': 'ew-skener/1.0', 'Accept': 'application/json' } });
    const h = new Headers(cors);
    h.set('Content-Type', 'application/json');
    h.set('Cache-Control', 'no-store');
    const ra = r.headers.get('Retry-After');
    if (ra) h.set('Retry-After', ra);
    return new Response(r.body, { status: r.status, headers: h });
  }
};
