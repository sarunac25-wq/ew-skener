'use strict';
/* =========================================================================
   EW Skener v12: svi Binance USDⓈ-M USDT.P kripto coinovi uživo (REST + WebSocket),
   tačne klizne promene po TF-u (vreme po Binance serveru; za coinove blizu praga
   referenca iz Binance 1s sveća), setupi (glavni: 5W short) za prikaz, alerti za
   pomeranja, BTC, vesti i pregled (bez alerta za setupe).
   ========================================================================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LS = {
  get(k, d){ try{ const v = localStorage.getItem('ews6.'+k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('ews6.'+k, JSON.stringify(v)); }catch(e){} }
};
const SAFE = !!window.EWS_SAFE;                                     // bezbedni režim: samo cene (vidi čuvar u ew-skener.html)
const APP_VER = (() => { try{ const m = String((document.currentScript && document.currentScript.src) || '').match(/[?&]v=(\d+)/); return m ? +m[1] : 0; }catch(e){ return 0; } })();   // verzija skenera (?v= u ew-skener.html)
const UA = navigator.userAgent, IS_ANDROID = /Android/i.test(UA), IS_MOBILE = /Android|iPhone|iPad|Mobile/i.test(UA);
const IS_GECKO = /Firefox\/\d+/.test(UA);                             // Firefox, IronFox
const APP = (() => { try{ const a = window.EWSAndroid; return a && typeof a.info === 'function' ? a : null; }catch(e){ return null; } })();   // Android aplikacija (APK)
const appInfo = () => { try{ return APP ? JSON.parse(APP.info()) || {} : {}; }catch(e){ return {}; } };
/* Vreme: ako browser krije zonu (IronFox „Spoof timezone to UTC“), računa se po beogradskom vremenu */
const TZ = (() => { try{ const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return !z || /^(Etc\/)?(UTC|GMT|UCT|Universal|Zulu)$/i.test(z) ? 'Europe/Belgrade' : z; }catch(e){ return undefined; } })();
const TZF = (() => { try{ return new Intl.DateTimeFormat('en-GB', {timeZone: TZ, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'}); }catch(e){ return null; } })();
function tzParts(t){
  const d = new Date(t);
  if(!TZF) return {y: d.getFullYear(), mo: d.getMonth()+1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds()};
  const o = {}; for(const p of TZF.formatToParts(d)) o[p.type] = p.value;
  return {y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second};
}
const dayKey = t => { const p = tzParts(t); return p.y+'-'+String(p.mo).padStart(2,'0')+'-'+String(p.d).padStart(2,'0'); };
const todayKey = () => dayKey(Date.now());
const nowMin = () => { const p = tzParts(Date.now()); return p.h*60 + p.mi + p.s/60; };        // minuta od ponoći (lokalno)
const hhmm = t => new Date(t).toLocaleTimeString('sr-RS', {hour:'2-digit', minute:'2-digit', timeZone: TZ});
const hhmmss = t => new Date(t).toLocaleTimeString('sr-RS', {hour:'2-digit', minute:'2-digit', second:'2-digit', timeZone: TZ});
const grp = n => n == null || !isFinite(n) ? '–' : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const symList = str => (str || '').split(/[,;\s]+/).map(s => s.trim().toUpperCase().replace(/\.P$/, '')).filter(Boolean).map(s => s.endsWith('USDT') ? s : s + 'USDT');

/* ====================== podešavanja ====================== */
// pragovi promene: 5m 5%, 15m 5%, 1h 10%, 2h 20% (zadato); ostali su moj predlog
const WINS = [
  {k:'m5',  l:'5m',  tv:'5',   thr:5},
  {k:'m15', l:'15m', tv:'15',  thr:5},
  {k:'h1',  l:'1h',  tv:'60',  thr:10},
  {k:'h2',  l:'2h',  tv:'120', thr:20},
  {k:'h4',  l:'4h',  tv:'240', thr:25},
  {k:'d1',  l:'1D',  tv:'D',   thr:30},
  {k:'w1',  l:'1W',  tv:'W',   thr:50},
  {k:'mo1', l:'1M',  tv:'M',   thr:100},
  {k:'y1',  l:'1Y',  tv:'M',   thr:300},
];
const DEF = {
  minTurnover: 50e6, minAgeDays: 14, oiThr: 5, fundingExt: 0.05,
  thr: Object.fromEntries(WINS.map(w => [w.k, w.thr])),
  ewTfs: ['15m', '1h'], ewAll: false,
  balance: 5000, riskPct: 1, feesPct: 0.11, minStopPct: 0.4,
  pollSec: 5, live: 'focus', bgRun: !IS_MOBILE, keepScreen: false, ewMax: 0,
  apiBase: '', wsBase: '', tvMode: IS_ANDROID ? 'app' : 'web', exclude: '', theme: 'auto',
  al: {sound: true, notif: !!APP, movers: true, btc: true, news: true, digest: true, moverWins: ['m5','m15','h1','h2','h4','d1'], remoteMin: 1},
  tg: {token: '', chat: ''}, ntfy: {topic: ''}, wa: {phone: '', key: ''},
  digestTimes: '08:45, 15:15'
};
function merge(base, over){
  const o = Array.isArray(base) ? base.slice() : {...base};
  if(!over || typeof over !== 'object') return o;
  for(const k of Object.keys(base)){
    if(!(k in over)) continue;
    const b = base[k], v = over[k];
    if(b && typeof b === 'object' && !Array.isArray(b)) o[k] = merge(b, v);
    else if(Array.isArray(b)) o[k] = Array.isArray(v) ? v.slice() : b.slice();
    else if(typeof v === typeof b) o[k] = v;
  }
  return o;
}
const FRESH = (() => { try{ return localStorage.getItem('ews6.settings') === null; }catch(e){ return false; } })();   // prvi put u ovom browseru
let S = merge(DEF, LS.get('settings', {}));
const saveS = () => LS.set('settings', S);
if((S.sv || 0) < 11){                                                  // v11: bez alerta za setupe, preciznije cene
  for(const k of ['trigger', 's1A', 's1B', 's1long', 's23', 'invalid']) delete S.al[k];
  if(S.pollSec === 10) S.pollSec = 5;
  if(S.al.remoteMin > 2) S.al.remoteMin = 2;
  S.sv = 11;
  if(!FRESH) saveS();
  try{ localStorage.removeItem('ews6.watch'); localStorage.removeItem('ews6.refs'); }catch(e){}
}
if(S.sv < 12){                                                         // v12: Binance umesto Bybita
  S.apiBase = ''; S.wsBase = '';                                       // stari Cloudflare Worker je vodio na Bybit
  S.sv = 12;
  if(!FRESH) saveS();
  try{ for(const k of ['refs2', 'mstate', 'coolUntil', 'coolWhy']) localStorage.removeItem('ews6.' + k); }catch(e){}
}
let NEWS = LS.get('news', {date: '', times: ''});
if(NEWS.date !== todayKey()) NEWS = {date: todayKey(), times: ''};

/* ====================== Binance API (USDⓈ-M futures, javni podaci) ====================== */
const API_URL = 'https://fapi.binance.com';
let API = API_URL;
const NET = {req: 0, err: 0};
const P_TICK = 0, P_FOCUS = 1, P_EW = 2, P_OI = 3, P_SEED = 4, P_REFS = 5;
const buckets = [[], [], [], [], [], []];
let active = 0; const MAXC = 6;
class FatalErr extends Error {}
/* Pauza: kad Binance odbije zahteve (429, 418, 403, 451) ili mreža ne odgovara, SVI zahtevi staju dok
   pauza traje. Pauza se pamti i posle osvežavanja stranice, da novi nalet ne produži blokadu. */
const COOL_403 = 11*60e3;
let coolUntil = +LS.get('coolUntil', 0) || 0, coolWhy = LS.get('coolWhy', ''), netFails = 0;
const cooling = () => Date.now() < coolUntil;
const coolMsg = () => `${coolWhy} Skener sam nastavlja u ${hhmm(coolUntil)}.`;
function coolDown(ms, why){
  coolUntil = Math.max(coolUntil, Date.now() + ms); coolWhy = why;
  LS.set('coolUntil', coolUntil); LS.set('coolWhy', coolWhy);
  for(const b of buckets) while(b.length) b.shift().rej(new FatalErr(coolMsg()));
}
/* Binance broji „težinu“ zahteva: najviše 2400 u minuti po IP adresi; posle toga 429, pa 418 (blokada IP adrese
   od 2 min do 3 dana). Na mobilnoj mreži istu javnu IP adresu deli mnogo korisnika, pa skener troši najviše 1000.
   Istorija OI ima posebnu granicu: 1000 zahteva u 5 min po IP adresi (ovde 400). */
const W_MAX = 1000;
const LIM = {w: {win: 60e3, max: W_MAX, q: [], sum: 0}, h: {win: 300e3, max: 400, q: [], sum: 0}};
const RESV = [0, 100, 250, 250, 250, 250];                           // težina koju manje važni zahtevi uvek ostave cenama i tačnim proverama
let limCut = 0;                                                      // posle 429: pola brzine na 10 min
function limFree(L, now){ while(L.q.length && now - L.q[0][0] > L.win){ L.sum -= L.q[0][1]; L.q.shift(); } return L.max - L.sum; }
function api(path, params, prio = P_EW, w = 1, lim = 'w'){
  if(cooling()) return Promise.reject(new FatalErr(coolMsg()));
  return new Promise((res, rej) => { buckets[prio].push({path, params, w, lim, res, rej}); pump(); });
}
/* sledeći zahtev po prioritetu; zahtev koji čeka na svoju granicu ne propušta manje važne zahteve iste granice */
function nextJob(now){
  const blocked = new Set(); let wait = Infinity;
  for(let p = 0; p < buckets.length; p++){
    const b = buckets[p];
    for(let i = 0; i < b.length && i < 40; i++){
      const j = b[i]; if(blocked.has(j.lim)) continue;
      const L = LIM[j.lim], res = j.lim === 'w' ? Math.round(RESV[p]*L.max/W_MAX) : 0;
      if(limFree(L, now) >= j.w + res){ b.splice(i, 1); return j; }
      blocked.add(j.lim); wait = Math.min(wait, L.q.length ? L.win - (now - L.q[0][0]) + 20 : 50);
      if(blocked.size === 2) return wait;
    }
  }
  return wait;
}
let rlTimer = null;
function pump(){
  if(cooling()){ for(const b of buckets) while(b.length) b.shift().rej(new FatalErr(coolMsg())); return; }
  if(limCut && Date.now() - limCut > 10*60e3){ LIM.w.max = W_MAX; limCut = 0; }
  while(active < MAXC){
    const now = Date.now(), j = nextJob(now);
    if(typeof j === 'number'){
      if(j < Infinity && !rlTimer) rlTimer = setTimeout(() => { rlTimer = null; pump(); }, Math.max(50, j));
      return;
    }
    const L = LIM[j.lim]; L.q.push([now, j.w]); L.sum += j.w; active++;
    apiRaw(j.path, j.params).then(j.res, j.rej).finally(() => { active--; pump(); });
  }
}
const NO_NET = () => location.protocol === 'file:'
  ? 'Nema odgovora od Binance-a: proveri internet ili pokreni serve.py.'
  : 'Nema odgovora od Binance-a: proveri internet i isključi VPN (Binance ne radi iz nekih zemalja, npr. iz SAD-a). Ako se ponavlja, otvori dijagnostika.html.';
const ERR_TXT = {
  429: 'Binance: previše zahteva sa ove IP adrese (429). Skener je prepolovio brzinu. Ne osvežavaj stranicu dok traje pauza.',
  418: 'Binance je privremeno blokirao ovu IP adresu (418) zbog previše zahteva. Ne osvežavaj stranicu dok traje pauza; ako koristiš VPN, isključi ga.',
  403: 'Binance je odbio zahteve (403, zaštita od preopterećenja). Ne osvežavaj stranicu dok traje pauza.',
  451: 'Binance ne dozvoljava pristup sa ove lokacije (451). Ako koristiš VPN, isključi ga.',
};
async function apiRaw(path, params){
  const qs = params ? new URLSearchParams(params).toString() : '';
  const url = API + path + (qs ? '?' + qs : '');
  for(let a = 0; ; a++){
    if(cooling()) throw new FatalErr(coolMsg());
    let r; NET.req++;
    const t0 = Date.now();
    try{ r = await fetch(url, {cache: 'no-store'}); }
    catch(e){
      if(a < 2){ await sleep(1500*(a+1)); continue; }
      NET.err++;
      if(!cooling()){ netFails++; coolDown(Math.min(10*60e3, 30e3*2**(netFails-1)), NO_NET()); }   // 30 s, 1 min, 2 min… najviše 10 min
      throw new FatalErr(coolMsg());
    }
    const t1 = Date.now(), st = r.status;
    if(ERR_TXT[st]){
      NET.err++;
      const ra = (+r.headers.get('Retry-After') || 0)*1000;
      if(st === 429){ LIM.w.max = Math.max(250, LIM.w.max >> 1); limCut = Date.now(); }
      if(!cooling()) coolDown(st === 451 ? 30*60e3 : st === 418 ? Math.max(ra, 15*60e3) : st === 403 ? COOL_403 : Math.max(ra, 65e3), ERR_TXT[st]);
      throw new FatalErr(coolMsg());
    }
    netFails = 0;
    if(st >= 500){ if(a < 3){ await sleep(1500*(a+1)); continue; } NET.err++; throw new Error('Binance HTTP ' + st); }
    let j = null; try{ j = await r.json(); }catch(e){}
    if(r.ok && j != null){ if(path === '/fapi/v1/time') clockSample(+j.serverTime, t0, t1); return j; }
    NET.err++;
    throw new Error('Binance ' + (j && j.code != null ? j.code + ': ' + j.msg : 'HTTP ' + st));
  }
}
const klW = n => n < 100 ? 1 : n < 500 ? 2 : n <= 1000 ? 5 : 10;      // težina zahteva za sveće (po broju sveća)
async function klines(sym, iv, limit, prio, extra){
  const r = await api('/fapi/v1/klines', {symbol: sym, interval: iv, limit, ...(extra || {})}, prio, klW(limit));
  return (Array.isArray(r) ? r : []).map(x => ({t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5]}));
}
/* n poslednjih sveća: ako ih već imamo, skida se samo dopuna od poslednje sačuvane (par sveća umesto stotina) */
const IV_MS = {'1m': 60e3, '3m': 180e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '2h': 7200e3, '4h': 14400e3, '6h': 21600e3, '8h': 28800e3, '12h': 43200e3, '1d': 864e5};
async function klinesInc(sym, iv, n, old, prio){
  const ms = IV_MS[iv];
  if(ms && old && old.length >= Math.min(80, n)){
    const gap = Math.ceil((srvNow() - old[old.length-1].t)/ms) + 2;
    if(gap < 99){
      const fresh = await klines(sym, iv, Math.max(3, gap), prio);
      if(fresh.length && fresh[0].t <= old[old.length-1].t){ const m = mergeK(old, fresh); return m.length > n ? m.slice(-n) : m; }
    }
  }
  return klines(sym, iv, n, prio);
}
async function detectApi(){
  API = API_URL;
  if(S.apiBase) API = S.apiBase.replace(/\/$/, '');
  else if(/^https?:$/.test(location.protocol) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
    try{ const r = await fetch('binance/fapi/v1/time', {cache:'no-store'}); if(r.ok){ const j = await r.json(); if(j && j.serverTime > 0) API = 'binance'; } }catch(e){}
  }
}

/* ====================== coinovi, istorija cena i promene ====================== */
/* Vreme po Binance serveru: sat telefona može da kasni ili žuri i po nekoliko minuta, a to bi pomerilo
   početak svakog prozora (5m, 15m…). Razlika se meri zahtevom /fapi/v1/time na 5 min; najkraći odgovor
   je najtačniji. Cene, sveće i OI već nose Binance vreme (vreme trejda), pa sat telefona ne utiče na njih. */
let OFF = 0, clockAt = 0; const OFFS = [];
function clockSample(srv, t0, t1){
  if(!(srv > 1e12) || !(t1 >= t0)) return;
  OFFS.push([t1 - t0, srv - (t0 + t1)/2, t1]); if(OFFS.length > 12) OFFS.shift();
  let b = null; for(const o of OFFS) if(t1 - o[2] < 30*60e3 && (!b || o[0] < b[0])) b = o;   // samo merenja iz poslednjih 30 min
  if(b) OFF = b[1];
}
async function clockSync(n = 1){
  for(let i = 0; i < n; i++){ try{ await api('/fapi/v1/time', null, P_TICK, 1); }catch(e){ if(e instanceof FatalErr) throw e; } }
  clockAt = Date.now();
}
const srvNow = () => Date.now() + OFF;
class Ring {
  constructor(n){ this.n = n; this.t = new Float64Array(n); this.p = new Float64Array(n); this.s = 0; this.len = 0; }
  clear(){ this.s = 0; this.len = 0; }
  lastT(){ return this.len ? this.t[(this.s + this.len - 1) % this.n] : -Infinity; }
  push(t, p){
    if(this.len && t <= this.lastT()) return;
    if(this.len < this.n){ const i = (this.s + this.len) % this.n; this.t[i] = t; this.p[i] = p; this.len++; }
    else { this.t[this.s] = t; this.p[this.s] = p; this.s = (this.s + 1) % this.n; }
  }
  since(t0){ const out = []; for(let k = 0; k < this.len; k++){ const i = (this.s + k) % this.n; if(this.t[i] > t0) out.push([this.t[i], this.p[i]]); } return out; }
  /* cena u trenutku target: linearno između dve susedne tačke; null ako nema podataka ili je rupa veća od maxGap */
  priceAt(target, maxGap){
    const n = this.len, N = this.n, s = this.s, T = this.t, P = this.p;
    if(!n || target < T[s]) return null;
    let hi = n - 1;
    const il = (s + hi) % N;
    if(target >= T[il]) return target - T[il] <= maxGap ? P[il] : null;
    let lo = 0;
    while(hi - lo > 1){ const mid = (lo + hi) >> 1; if(T[(s + mid) % N] <= target) lo = mid; else hi = mid; }
    const i0 = (s + lo) % N, i1 = (s + hi) % N, t0 = T[i0], t1 = T[i1];
    if(t1 - t0 > maxGap) return null;
    return P[i0] + (P[i1] - P[i0])*(target - t0)/(t1 - t0);
  }
}
/* tačke [vreme, vrednost] rastuće po vremenu: linearno između susednih */
function interpPts(pts, target, maxGap){
  if(!pts.length || target < pts[0][0]) return null;
  for(let i = 1; i < pts.length; i++){
    const [t1, v1] = pts[i];
    if(t1 >= target){ const [t0, v0] = pts[i-1]; return t1 - t0 > maxGap ? null : v0 + (v1 - v0)*(target - t0)/(t1 - t0); }
  }
  const [tl, vl] = pts[pts.length-1];
  return target - tl <= maxGap ? vl : null;
}
const COINS = new Map();
let INST = new Map(), INST_ALL = new Set(), instAt = 0, unknownAt = 0;
/* broj decimala cene = korak cene (tickSize) ugovora, kao u Binance aplikaciji */
function tickDec(ins){
  const f = (ins.filters || []).find(x => x.filterType === 'PRICE_FILTER'), t = f ? String(f.tickSize || '') : '';
  if(!t) return ins.pricePrecision != null ? +ins.pricePrecision : null;
  const fr = t.includes('.') ? t.replace(/0+$/, '').split('.')[1] : '';
  return fr ? fr.length : 0;
}
/* samo kripto USDT perpetual (bez TradFi akcija i robe, bez indeksa, bez USDC ugovora) koji se trguje */
const isCrypto = s => s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT' && s.marginAsset === 'USDT' && s.status === 'TRADING' && s.underlyingType === 'COIN';
/* dve istorije cena po coinu: fina (tačka na najviše 2 s, 16–40 min unazad) za 5m i 15m,
   gruba (početak svakog minuta iz 1m sveća + tačka na 30 s, oko 5 h unazad) za 1h, 2h i 4h */
function newCoin(sym, ins){
  const c = {sym, st: sym.toLowerCase() + '@miniTicker', ring: new Ring(600), fine: new Ring(480),
             pt: 0, obs: 0, wsAt: 0, chg: {}, refs: null, sec: null, k: {}, low: {}, ind: {}, setups: [], prio: 0, setupPrio: 0, best: null, seeded: false};
  setIns(c, ins);
  return c;
}
function setIns(c, ins){
  c.ins = ins; c.dec = tickDec(ins);
  c.ageD = (Date.now() - +ins.onboardDate)/864e5;
  c.delist = +ins.deliveryDate > 0 && +ins.deliveryDate < 4e12;       // stalni ugovor ima datum 2100. godine; raniji datum = zakazano skidanje
}
async function loadInstruments(){
  const r = await api('/fapi/v1/exchangeInfo', null, P_TICK, 1);
  const all = r && Array.isArray(r.symbols) ? r.symbols : [];
  if(!all.length) throw new Error('Binance: prazna lista ugovora.');
  INST_ALL = new Set(all.map(s => s.symbol));
  INST = new Map(all.filter(isCrypto).map(s => [s.symbol, s]));
  instAt = Date.now();
  for(const sym of [...COINS.keys()]){ const ins = INST.get(sym); if(ins) setIns(COINS.get(sym), ins); else COINS.delete(sym); }   // skinut sa liste
}
let lastPoll = 0, polls = 0;
/* sve cene jednim zahtevom (težina 2): poslednja cena i vreme poslednjeg trejda za svaki ugovor */
async function pollTickers(){
  const r = await api('/fapi/v2/ticker/price', null, P_TICK, 2);
  const now = Date.now(), gap = lastPoll ? now - lastPoll : 0, obs = srvNow();
  let unknown = 0;
  for(const x of Array.isArray(r) ? r : []){
    let c = COINS.get(x.symbol);
    if(!c){
      const ins = INST.get(x.symbol);
      if(!ins){ if(!INST_ALL.has(x.symbol) && /USDT$/.test(x.symbol)) unknown++; continue; }
      c = newCoin(x.symbol, ins); COINS.set(x.symbol, c);
    }
    if(!wsLive(c)) applyPx(c, +x.price, +x.time, obs);              // coin sa živim WebSocket-om: cenu daje WS
    computeChanges(c);
  }
  if(unknown && now - unknownAt > 10*60e3){ unknownAt = now; loadInstruments().catch(() => {}); }   // novi ugovor na Binance-u
  liqUpdate();
  lastPoll = now; polls++;
  return gap;
}
function liqUpdate(){
  const excl = new Set(symList(S.exclude));
  for(const c of COINS.values()){ c.excl = excl.has(c.sym); c.liquid = c.turn >= S.minTurnover && c.ageD >= S.minAgeDays && !c.delist && !c.excl; }
}
/* promet i otvaranje 24h (klizno, kao na Binance-u) za sve coinove: težina 40, na 1 min (u pozadini na 5 min) */
let statAt = 0, statRun = null;
function statUpdate(){
  if(statRun) return statRun;
  statRun = api('/fapi/v1/ticker/24hr', null, P_TICK, 40).then(r => {
    for(const x of Array.isArray(r) ? r : []){
      const c = COINS.get(x.symbol); if(!c) continue;
      if(!wsLive(c) || !(c.turn > 0)){ c.turn = +x.quoteVolume; if(+x.openPrice > 0) c.p24 = +x.openPrice; }   // WS coin: oba stižu uživo
    }
    statAt = Date.now(); liqUpdate();
  }).finally(() => { statRun = null; });
  return statRun;
}
/* funding: premiumIndex za sve (težina 10) na 5 min; interval fundinga (1, 4 ili 8 h) iz fundingInfo */
let fundAt = 0, fundInfoAt = 0, fundRun = null; const FUND_H = new Map();
function fundUpdate(){
  if(fundRun) return fundRun;
  fundRun = (async () => {
    if(!fundInfoAt || Date.now() - fundInfoAt > 6*3600e3){
      try{
        const fi = await api('/fapi/v1/fundingInfo', null, P_OI, 1);
        FUND_H.clear(); for(const x of Array.isArray(fi) ? fi : []) if(+x.fundingIntervalHours > 0) FUND_H.set(x.symbol, +x.fundingIntervalHours);
        fundInfoAt = Date.now();
      }catch(e){ if(e instanceof FatalErr) throw e; }
    }
    const r = await api('/fapi/v1/premiumIndex', null, P_OI, 10);
    for(const x of Array.isArray(r) ? r : []){
      const c = COINS.get(x.symbol); if(!c || x.lastFundingRate == null || x.lastFundingRate === '') continue;
      c.f8 = (+x.lastFundingRate)*(8/(FUND_H.get(c.sym) || 8))*100;   // svedeno na 8 h
    }
    fundAt = Date.now();
  })().finally(() => { fundRun = null; });
  return fundRun;
}
/* nova cena: tau = vreme trejda (REST) ili događaja (WS), obs = trenutak provere (Binance vreme).
   Između poslednjeg trejda i provere cena se nije menjala: ta tačka ulazi u istoriju čim stigne nov trejd. */
function pushPt(c, t, p){
  if(t - c.fine.lastT() >= 2000) c.fine.push(t, p);
  if(t - c.ring.lastT() >= 30000) c.ring.push(t, p);
}
function applyPx(c, p, tau, obs){
  if(!(p > 0) || !(tau > 0)) return false;
  if(tau < c.pt){ if(p === c.price && obs > c.obs) c.obs = obs; return false; }      // starija vest
  let moved = false;
  if(tau > c.pt){
    if(c.pt && c.obs > c.pt + 2000 && c.obs < tau) pushPt(c, c.obs, c.price);
    moved = p !== c.price || !c.pt;
    c.price = p; c.pt = tau;
    pushPt(c, tau, p);
  }
  c.obs = Math.max(c.obs, obs, tau);
  return moved;
}
const px = c => !c || !(c.price > 0) ? '–' : c.dec != null && c.dec <= 12 ? c.price.toFixed(c.dec) : fp(c.price);   // Binance-ov broj decimala
const WMS = {m5: 5*60e3, m15: 15*60e3, h1: 3600e3, h2: 2*3600e3, h4: 4*3600e3};
/* cena u trenutku target (Binance vreme): posle poslednjeg trejda je ista; inače 1s sveće (coin blizu praga),
   pa fina i gruba istorija */
function refPrice(c, target, k){
  if(target >= c.pt) return target <= c.obs + 1000 ? c.price : null;
  const s = c.sec && c.sec[k];
  if(s){ const v = secAt(s, target); if(v != null) return v; }
  const f = c.fine.priceAt(target, 35e3); return f != null ? f : c.ring.priceAt(target, 150e3);
}
/* klizne promene: cena sada prema ceni od tačno pre 5 min, 15 min… Kraj prozora je poslednja provera cene. */
function computeChanges(c){
  const p = c.price, ch = c.chg, t = c.obs;
  if(!(p > 0) || !t) return;
  const rel = ref => ref > 0 ? (p/ref - 1)*100 : null;
  for(const k in WMS) ch[k] = rel(refPrice(c, t - WMS[k], k));
  ch.d1 = c.p24 > 0 ? rel(c.p24) : null;                              // 24h klizno kao na Binance-u, sa živom cenom
  const R = c.refs;
  ch.w1 = R ? rel(seriesAt(R.w1, t - 7*864e5)) : null;
  ch.mo1 = R ? rel(seriesAt(R.mo1, t - 30*864e5)) : null;
  ch.y1 = R ? rel(seriesAt(R.y1, t - 365*864e5)) : null;
  c.oiv = c.oi > 0 ? c.oi*p : null;                                    // OI u dolarima po živoj ceni
  c.trueOI = c.oi4 != null && ch.h4 != null ? c.oi4 - ch.h4 : null;
}

/* 1m istorija (početak svakog minuta) za 5m, 15m, 1h, 2h i 4h, za sve coinove; posle se dopunjuje živim cenama.
   Redosled: BTC, pa likvidni coinovi po prometu, pa ostali (Binance ograničava težinu zahteva u minuti). */
let seedDone = false, seedProg = 0, seedRun = null;
const byImportance = () => [...COINS.values()].sort((a, b) => (b.sym === 'BTCUSDT') - (a.sym === 'BTCUSDT') || (b.liquid === true) - (a.liquid === true) || (b.turn || 0) - (a.turn || 0));
function seedAll(){
  if(SAFE) return Promise.resolve();
  if(seedRun) return seedRun;
  seedDone = false; seedProg = 0;
  const list = byImportance();
  let done = 0;
  seedRun = Promise.all(list.map(async c => {
    try{
      const k = await klines(c.sym, '1m', 250, P_SEED);
      if(k.length){
        const tail = c.ring.since(k[k.length-1].t);
        c.ring.clear(); for(const b of k) c.ring.push(b.t, b.o); for(const [t, p] of tail) c.ring.push(t, p);
        c.seeded = true; computeChanges(c);
      }
    }catch(e){ if(e instanceof FatalErr) throw e; }
    done++; seedProg = done/list.length;
  })).then(() => { seedDone = true; moverArm(); renderStatus(); }).finally(() => { seedRun = null; });
  return seedRun;
}

/* 1W, 1M i 1Y: cena od tačno pre 7, 30 i 365 dana. Sveće od 5m, 15m i 1h oko tog trenutka pokrivaju
   narednih 6 sati, pa referenca klizi zajedno sa vremenom; osvežava se na 3 h (keš u browseru). */
const REFW = [{k:'w1', win:7*864e5, iv:'5m', st:300e3, n:72}, {k:'mo1', win:30*864e5, iv:'15m', st:900e3, n:24}, {k:'y1', win:365*864e5, iv:'1h', st:3600e3, n:6}];
const REF_TTL = 3*3600e3;
let refsAt = 0, refsProg = 0, refsRun = null;
function mkSeries(k, st){                                            // cena na početku svake sveće + zatvaranje poslednje
  if(!k.length) return null;
  const t0 = k[0].t, n = Math.round((k[k.length-1].t - t0)/st) + 1, v = new Array(n + 1);
  let j = 0, last = k[0].o;
  for(let i = 0; i < n; i++){
    const t = t0 + i*st;
    while(j < k.length && k[j].t < t) last = k[j++].c;
    v[i] = j < k.length && k[j].t === t ? k[j].o : last;            // rupa u svećama: poslednja poznata cena
  }
  v[n] = k[k.length-1].c;
  return {t0, st, v};
}
function seriesAt(s, target){
  if(!s || !s.v || s.v.length < 2 || target < s.t0) return null;   // coin je mlađi od prozora
  const x = (target - s.t0)/s.st, i = Math.floor(x), m = s.v.length - 1;
  if(i >= m) return x <= m + 0.5 ? s.v[m] : null;                   // posle pokrivenosti: čeka osvežavanje
  return s.v[i] + (s.v[i+1] - s.v[i])*(x - i);
}
function saveRefs(){
  const d = {}, r8 = x => +(+x).toPrecision(8);
  for(const c of COINS.values()) if(c.refs) d[c.sym] = REFW.map(w => { const s = c.refs[w.k]; return s ? [s.t0, ...s.v.map(r8)] : 0; });
  LS.set('refs3', {at: refsAt, d});
}
function loadRefsCache(){
  const c = LS.get('refs3', null);
  if(!c || !(srvNow() - c.at < REF_TTL)) return false;
  for(const [sym, arr] of Object.entries(c.d || {})){
    const coin = COINS.get(sym); if(!coin || !Array.isArray(arr)) continue;
    coin.refs = {at: c.at};
    REFW.forEach((w, i) => { const a = arr[i]; coin.refs[w.k] = Array.isArray(a) && a.length > 2 ? {t0: a[0], st: w.st, v: a.slice(1)} : null; });
  }
  refsAt = c.at;
  return true;
}
function refsAll(){
  if(SAFE) return Promise.resolve();
  if(refsRun) return refsRun;
  const list = byImportance(), at = srvNow();
  let done = 0; refsProg = 0;
  refsRun = Promise.all(list.map(async c => {
    try{
      const ser = await Promise.all(REFW.map(w => {
        if(c.ageD*864e5 < w.win) return null;                         // coin je mlađi od prozora: nema cene od pre 7/30/365 dana
        const start = Math.floor((at - w.win)/w.st)*w.st - w.st;
        return klines(c.sym, w.iv, w.n + 3, P_REFS, {startTime: start, endTime: start + (w.n + 1)*w.st}).then(k => mkSeries(k, w.st));
      }));
      c.refs = {at}; REFW.forEach((w, i) => { c.refs[w.k] = ser[i]; });
      computeChanges(c);
    }catch(e){ if(e instanceof FatalErr) throw e; }
    done++; refsProg = done/list.length;
  })).then(() => { refsAt = at; saveRefs(); }).finally(() => { refsRun = null; renderStatus(); });
  return refsRun;
}

/* OI (tri filtera: Likvidnost, OI raste, OI pada). Binance nema OI u tickerima, pa skener pita za svaki coin:
   OI sada (/fapi/v1/openInterest, težina 1) i 5-minutne tačke za poslednjih 4.5 h (/futures/data/openInterestHist).
   OI 4h = OI sada prema OI od tačno pre 4 h (između dve 5-minutne tačke). Likvidni coinovi na 5 min,
   coinovi na ekranu na 1 min. Posle prvog učitavanja istorija se samo dopunjuje poslednjim tačkama. */
async function oiNow(c){
  const r = await api('/fapi/v1/openInterest', {symbol: c.sym}, P_OI, 1);
  const v = +r.openInterest, t = +r.time;
  if(v >= 0 && t > 0 && t >= (c.oiT || 0)){ c.oi = v; c.oiT = t; }
}
async function oiHist(c){
  const H = c.oiH || (c.oiH = []), last = H.length ? H[H.length-1][0] : 0, sn = srvNow();
  const need = last ? Math.max(3, Math.min(54, Math.ceil((sn - last)/300e3) + 2)) : 54;
  const r = await api('/futures/data/openInterestHist', {symbol: c.sym, period: '5m', limit: need}, P_OI, 1, 'h');
  const pts = (Array.isArray(r) ? r : []).map(o => [+o.timestamp, +o.sumOpenInterest]).filter(o => o[0] > 0 && o[1] > 0).sort((a, b) => a[0] - b[0]);
  for(const p of pts) if(!H.length || p[0] > H[H.length-1][0]) H.push(p);
  while(H.length && H[0][0] < sn - 5*3600e3) H.shift();
  c.oiHAt = Date.now();
}
function oiCalc(c){
  if(!(c.oi > 0) || !c.oiT || !c.oiH) return;
  const o4 = interpPts(c.oiH, c.oiT - 4*3600e3, 15*60e3);
  c.oi4 = o4 > 0 ? (c.oi/o4 - 1)*100 : null;
}
let oiTimer = null, oiBusy = false, oiAt = 0;
async function oiLoop(){
  clearTimeout(oiTimer);
  if(!SAFE && !oiBusy && !pausedHidden && (!document.hidden || S.bgRun) && !cooling()){
    oiBusy = true;
    try{
      const now = Date.now(), vis = document.hidden ? new Set() : visSyms();
      const list = [...COINS.values()].filter(c => !c.excl && ((c.liquid && now - (c.oiAt || 0) > 290e3) || (vis.has(c.sym) && now - (c.oiAt || 0) > 55e3)));
      list.sort((a, b) => (b.turn || 0) - (a.turn || 0));
      await Promise.all(list.map(async c => {
        try{
          if(c.liquid && now - (c.oiHAt || 0) > 290e3) await oiHist(c);
          await oiNow(c);
          c.oiAt = Date.now(); oiCalc(c); computeChanges(c); markDirty(c);
        }catch(e){ if(e instanceof FatalErr) throw e; }
      }));
      oiAt = Date.now();
    }catch(e){ if(e instanceof FatalErr) showErr(e); }
    finally{ oiBusy = false; }
  }
  oiTimer = setTimeout(oiLoop, 60e3);
}

/* Tačna referenca iz Binance 1s sveća (continuousKlines, svaka sekunda postoji i bez trejda): za sve coinove na ±30%
   od praga alerta, za coinove na ekranu (od 20% praga, kad je referenca starija od fine 2–5 s istorije) i pre alerta,
   cena od tačno pre 5m … 4h čita se na sekundu, a ne iz minutnih tačaka. Jedno učitavanje pokriva narednih 5 min (težina 2). */
function secAt(s, target){
  const x = (target - s.t0)/1000, i = Math.floor(x);
  if(i < 0 || i >= s.n) return null;
  return s.o[i] + (s.c[i] - s.o[i])*(x - i);
}
const secOk = (c, k) => { const s = c.sec && c.sec[k], tg = c.obs - WMS[k]; return !!s && tg >= s.t0 && tg < s.t0 + (s.n - 1)*1000; };
async function secLoad(c, k, prio = P_FOCUS){
  const tg = c.obs - WMS[k], start = Math.floor(tg/1000)*1000 - 20e3;
  const end = Math.min(start + 320e3, Math.floor(srvNow()/1000)*1000 - 1000);
  if(!(end > start)) return;
  const r = await api('/fapi/v1/continuousKlines', {pair: c.ins.pair || c.sym, contractType: 'PERPETUAL', interval: '1s', startTime: start, endTime: end, limit: 400}, prio, 2);
  const a = Array.isArray(r) ? r : []; if(a.length < 2) return;
  const t0 = +a[0][0], n = Math.round((+a[a.length-1][0] - t0)/1000) + 1;
  if(!(n >= 2 && n <= 1000)) return;
  const o = new Float64Array(n), cl = new Float64Array(n);
  let j = 0, last = +a[0][1];
  for(let i = 0; i < n; i++){
    const t = t0 + i*1000;
    while(j < a.length && +a[j][0] < t) j++;
    if(j < a.length && +a[j][0] === t){ o[i] = +a[j][1]; cl[i] = last = +a[j][4]; j++; }
    else { o[i] = cl[i] = last; }                                     // sekunda bez sveće: cena se nije menjala
  }
  (c.sec || (c.sec = {}))[k] = {t0, n, o, c: cl};
}
let secTimer = null, secBusy = false;
async function secLoop(){
  clearTimeout(secTimer);
  if(!SAFE && !secBusy && !pausedHidden && !document.hidden && !cooling()){
    secBusy = true;
    try{
      for(const c of COINS.values()) if(c.sec){ for(const k in c.sec) if(!secOk(c, k)) delete c.sec[k]; }   // stare sekunde: memorija
      const vis = visSyms(), want = new Map();
      document.querySelectorAll('#best .bc[data-sym]').forEach(el => vis.add(el.dataset.sym));
      const add = (c, k, sc) => { const key = c.sym + '|' + k, o = want.get(key); if(!o || o[2] < sc) want.set(key, [c, k, sc]); };
      if(S.al.movers && seedDone){                                     // 1) svi coinovi na ±30% od praga alerta: alert ne sme da promaši ni da slaže
        for(const c of COINS.values()){
          if(c.excl || c.delist || !(c.price > 0)) continue;
          for(const k of S.al.moverWins){
            const v = c.chg[k], thr = S.thr[k]; if(!WMS[k] || v == null || !(thr > 0) || secOk(c, k)) continue;
            const r = Math.abs(v)/thr, d = Math.abs(r - Math.max(1, Math.round(r)));
            if(r >= 0.7 && d <= 0.3) add(c, k, 20 - d);
          }
        }
      }
      for(const sym of vis){                                           // 2) na ekranu: od pola praga, i 3) od 20% praga kad nije iz fine (2–5 s) istorije
        const c = COINS.get(sym); if(!c || !(c.price > 0) || c.excl) continue;
        for(const k in WMS){
          const v = c.chg[k], thr = S.thr[k]; if(v == null || !(thr > 0) || secOk(c, k)) continue;
          const r = Math.abs(v)/thr;
          if(r >= 0.5) add(c, k, 10 + r);
          else if(r >= 0.2 && c.fine.priceAt(c.obs - WMS[k], 35e3) == null) add(c, k, 5 + r);
        }
      }
      const list = [...want.values()].sort((a, b) => b[2] - a[2]);
      await Promise.all(list.slice(0, 8).map(async ([c, k]) => {
        try{ await secLoad(c, k); computeChanges(c); markDirty(c); }catch(e){ if(e instanceof FatalErr) throw e; }
      }));
    }catch(e){ if(e instanceof FatalErr) showErr(e); }
    finally{ secBusy = false; }
  }
  secTimer = setTimeout(secLoop, 10e3);
}

/* ====================== WebSocket: cene uživo ====================== */
/* Binance javni strim <coin>@miniTicker (adresa /market/stream): poslednja cena, 24h otvaranje i promet, na 2 s,
   za coinove koji su na ekranu i BTC. Opcija „svi coinovi“ koristi !miniTicker@arr (na 1 s, do 160 MB na sat bez kompresije).
   REST anketa i dalje prati sve coinove. Binance šalje ping na 3 min, a browser sam odgovara. */
const WS_URL = 'wss://fstream.binance.com/market/stream', WS_ALLS = '!miniTicker@arr', WS_FOCUS = 40;
const WS = {s: null, ok: false, subs: new Set(), all: false, tries: 0, last: 0, ping: null, timer: null, since: 0, bytes: 0, msgs: 0, err: '', id: 0, q: [], qT: null};
const wsLive = c => WS.ok && (WS.all || WS.subs.has(c.st)) && Date.now() - c.wsAt < 20e3;
const wsOn = () => S.live !== 'off' && typeof WebSocket === 'function' && !pausedHidden && !document.hidden;   // u pozadini alerte daje REST anketa
const VIS = new Set();                                               // elementi (redovi, kartice) koji su na ekranu
const IO = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(es => { for(const e of es){ if(e.isIntersecting) VIS.add(e.target); else VIS.delete(e.target); } wsSoon(); }, {rootMargin: '150px 0px'}) : null;
function watchEl(el){ if(IO) IO.observe(el); }
function unwatchEl(el){ if(IO){ IO.unobserve(el); VIS.delete(el); } }
function visSyms(){
  const out = new Set();
  if(IO){ for(const el of VIS) if(el.isConnected && el.dataset.sym) out.add(el.dataset.sym); }
  else for(const c of VIEW.slice(0, 15)) out.add(c.sym);
  return out;
}
function wsWanted(){
  const want = new Set();
  if(S.live === 'all' && !SAFE){ want.add(WS_ALLS); return want; }
  const b = COINS.get('BTCUSDT'); if(b) want.add(b.st);
  for(const sym of visSyms()){ if(want.size >= WS_FOCUS) break; const c = COINS.get(sym); if(c) want.add(c.st); }
  return want;
}
let wsSoonT = null;
function wsSoon(){ if(!wsSoonT) wsSoonT = setTimeout(() => { wsSoonT = null; wsSync(); }, 700); }
function wsSend(o){ try{ WS.s.send(JSON.stringify(o)); return true; }catch(e){ return false; } }
function wsQueue(o){ WS.q.push(o); if(!WS.qT) wsFlushQ(); }
function wsFlushQ(){                                                 // Binance prima najviše 10 poruka u sekundi
  WS.qT = null;
  const o = WS.q.shift(); if(o && WS.s && WS.ok) wsSend(o);
  if(WS.q.length) WS.qT = setTimeout(wsFlushQ, 250);
}
const stCoin = st => COINS.get(st.slice(0, st.indexOf('@')).toUpperCase());
function wsSync(){
  if(!wsOn()){ wsClose(); return; }
  if(!WS.s){ if(!WS.timer) wsOpen(); return; }
  if(!WS.ok) return;
  const want = wsWanted(), add = [], del = [];
  for(const st of want) if(!WS.subs.has(st)) add.push(st);
  for(const st of WS.subs) if(!want.has(st)) del.push(st);
  for(let i = 0; i < del.length; i += 100) wsQueue({method: 'UNSUBSCRIBE', params: del.slice(i, i + 100), id: ++WS.id});
  for(let i = 0; i < add.length; i += 100) wsQueue({method: 'SUBSCRIBE', params: add.slice(i, i + 100), id: ++WS.id});
  for(const st of del){
    WS.subs.delete(st);
    if(st === WS_ALLS){ for(const c of COINS.values()) c.wsAt = 0; }
    else { const c = stCoin(st); if(c){ c.wsAt = 0; markDirty(c); } }
  }
  for(const st of add) WS.subs.add(st);
  WS.all = WS.subs.has(WS_ALLS);
}
function wsOpen(){
  clearTimeout(WS.timer); WS.timer = null;
  const first = [...wsWanted()];
  let s;
  try{ s = new WebSocket((S.wsBase || WS_URL) + '?streams=' + first.join('/')); }catch(e){ WS.err = String(e && e.message || e); wsRetry(); return; }
  WS.s = s; WS.ok = false; WS.subs.clear(); WS.all = false; WS.q = []; clearTimeout(WS.qT); WS.qT = null;
  s.onopen = () => {
    if(WS.s !== s) return;
    WS.ok = true; WS.last = Date.now(); if(!WS.since) WS.since = Date.now();
    for(const st of first) WS.subs.add(st);
    WS.all = WS.subs.has(WS_ALLS);
    clearInterval(WS.ping);
    WS.ping = setInterval(() => {                                     // 60 s bez ijedne poruke = nova veza
      if(WS.s !== s) return;
      if(Date.now() - WS.last > 60e3){ WS.err = 'nema podataka 60 s'; try{ s.close(); }catch(e){} }
    }, 15e3);
    wsSync(); renderStatus();
  };
  s.onmessage = e => { if(WS.s !== s) return; WS.last = Date.now(); WS.msgs++; WS.bytes += (e.data && e.data.length) || 0; wsMsg(e.data); };
  s.onerror = () => { WS.err = 'veza nije uspela'; };
  s.onclose = () => {
    if(WS.s !== s) return;
    wsDrop();
    if(wsOn()) wsRetry();
    renderStatus();
  };
}
function wsDrop(){
  clearInterval(WS.ping); clearTimeout(WS.qT); WS.qT = null; WS.q = [];
  WS.s = null; WS.ok = false; WS.all = false; WS.subs.clear();
  for(const c of COINS.values()) c.wsAt = 0;
}
function wsRetry(){ clearTimeout(WS.timer); const d = Math.min(60e3, 1000*2**Math.min(WS.tries++, 6)); WS.timer = setTimeout(() => { WS.timer = null; wsSync(); }, d); }
function wsClose(){
  clearTimeout(WS.timer); WS.timer = null;
  const s = WS.s; wsDrop();
  if(s){ try{ s.close(); }catch(e){} }
}
function wsMsg(txt){
  let m; try{ m = JSON.parse(txt); }catch(e){ return; }
  if(!m) return;
  if(m.error){ WS.err = String(m.error.msg || 'pretplata odbijena'); return; }
  const d = m.data; if(!d) return;
  WS.tries = 0;                                                      // stižu cene: veza je dobra
  if(Array.isArray(d)){ for(const x of d) wsTick(x); }
  else wsTick(d);
}
function wsTick(d){
  if(!d || d.e !== '24hrMiniTicker' || (d.st != null && +d.st !== 1)) return;   // st 1 = USDⓈ-M
  const c = COINS.get(d.s); if(!c) return;
  c.wsAt = Date.now();
  const T = +d.E;
  if(+d.o > 0) c.p24 = +d.o;
  if(d.q != null && d.q !== '') c.turn = +d.q;
  applyPx(c, +d.c, T, T);
  computeChanges(c); markDirty(c);
}
/* osvežavanje prikaza za coinove sa novom cenom: najviše 4 puta u sekundi (2.5 na telefonu) */
const DIRTY = new Set(); let flushT = null;
function markDirty(c){ DIRTY.add(c); if(!flushT) flushT = setTimeout(flushLive, IS_MOBILE ? 400 : 250); }
function flushLive(){
  flushT = null;
  const vis = !document.hidden;
  for(const c of DIRTY){
    liveUpdate(c); rankCoin(c);
    if(vis){ const tr = ROWS.get(c.sym); if(tr && tr.isConnected) fillRow(tr, c); }
  }
  if(vis) updateLive(DIRTY);
  DIRTY.clear();
}

/* ====================== setupi ====================== */
let CTX = {btc: null};
let ewBusy = false, ewAt = 0, ewNextAt = 0, ewTimer = null, ewProg = 0;
const EW_POOL = IS_MOBILE ? 6 : 10;                                 // koliko coinova se analizira u isto vreme
const SETUP_SHORT = {1: '5W', 2: 'Setup 2', 3: 'Setup 3'};
const SETUP_NAME = {1: 'Kraj impulsa (5 talasa)', 2: 'Ulaz u talas 3', 3: 'Ulaz u talas 5'};
function ewTargets(){
  if(S.ewAll) return [...COINS.values()].filter(c => !c.delist && !c.excl && c.ageD >= S.minAgeDays);
  const liq = [...COINS.values()].filter(c => c.liquid).sort((a,b) => b.turn - a.turn);
  if(!(S.ewMax > 0) || liq.length <= S.ewMax) return liq;
  const top = liq.slice(0, S.ewMax), set = new Set(top);
  for(const c of liq) if(!set.has(c) && c.setupPrio > 0) top.push(c);             // ne gubi setup koji je već nađen
  return top;
}
function formUpdate(k, price){
  const b = k[k.length-1]; if(!b || !(price > 0)) return;
  b.c = price; if(price > b.h) b.h = price; if(price < b.l) b.l = price;
}
function mergeK(old, fresh){
  if(!old || !old.length) return fresh;
  if(!fresh.length) return old;
  const t0 = fresh[0].t;
  const m = old.filter(b => b.t < t0).concat(fresh);
  return m.length > 1200 ? m.slice(-1200) : m;
}
async function lowerK(c, tf){
  const low = TF[tf].low, lowMs = TF[low].min*60e3, cache = c.low[low];
  if(cache && Date.now() - cache.at < lowMs && cache.k.length > 300){
    if(c.price) formUpdate(cache.k, c.price);
    return cache.k;
  }
  const k = await klinesInc(c.sym, TF[low].iv, 1000, cache && cache.k.length > 300 ? cache.k : null, P_EW);
  c.low[low] = {k, at: Date.now()};
  return k;
}
const BTCK = {k4: null, k1: null};
async function btcUpdate(){
  const [k4, k1] = await Promise.all([klinesInc('BTCUSDT', '4h', 300, BTCK.k4, P_EW), klinesInc('BTCUSDT', '1h', 300, BTCK.k1, P_EW)]);
  BTCK.k4 = k4; BTCK.k1 = k1;
  if(k1.length > 60 && k4.length > 60){ const prev = CTX.btc; CTX.btc = btcContext(k4, k1); alertBtc(prev, CTX.btc); }
}
async function ewCoin(c, force){
  const out = []; let usedLow = false;
  for(const tf of S.ewTfs){
    const T = TF[tf], ms = T.min*60e3;
    let k = c.k[tf];
    if(force || !k || k.length < 80 || srvNow() >= k[k.length-1].t + ms){ k = await klinesInc(c.sym, T.iv, 300, force ? null : k, P_EW); c.k[tf] = k; }
    else if(c.price) formUpdate(k, c.price);
    if(!k || k.length < 80) continue;
    const r = analyzeTF(k);
    const need = r.cands.filter(x => x.phase === 'A' || x.setup === 1);
    let lc = null, lat = null;
    if(need.length){
      lc = await lowerK(c, tf); usedLow = true;
      if(lc && lc.length){ lat = atr(lc, 14); for(const x of need) applySub(x, lc, lat, tf); }
    }
    pickBest(r);
    for(const x of r.cands){
      finalize(x, c, CTX, S); x.tf = tf;
      if(x.setup === 1 && x.phase === 'A' && lc && lc.length) x.live = s1Live(x, k, lc, lat, TF[T.low].min, c.price);
      out.push(x);
    }
    c.ind[tf] = r.ind;
    await sleep(0);
  }
  multiCount(out);
  c.setups = out; c.ewAt = Date.now();
  rankCoin(c);
  if(!(c.setupPrio > 0)){ c.ind = {}; if(!usedLow || S.ewAll) c.low = {}; }   // memorija; niži TF ostaje za coinove sa kandidatom (sledeći put samo dopuna)
}
function multiCount(list){
  const byTf = {};
  for(const x of list) (byTf[x.tf] = byTf[x.tf] || []).push(x);
  for(const arr of Object.values(byTf)){
    const valid = arr.filter(x => !x.failedCond.length && !x.blocks.length);
    for(const x of arr){
      if(valid.length > 2 && valid.includes(x)){ x.mand.push(`Više od 2 moguća counta na ${x.tf}: count nije jasan`); x.isA = false; x.unclear = true; }
      const others = valid.filter(o => o !== x);
      x.altCount = others.slice(0, 2).map(o => `${SETUP_SHORT[o.setup]} ${o.dir} (${o.phase === 'A' ? 'u zoni' : 'u pripremi'}, ${o.points}/5)`).join(' · ');
    }
  }
}
async function ewCycle(force = false){
  if(SAFE || ewBusy) return;
  if(cooling()){ scheduleEW(); return; }
  ewBusy = true; ewProg = 0; renderStatus();
  try{
    await btcUpdate();
    const list = ewTargets().sort((a,b) => (b.setupPrio > 0) - (a.setupPrio > 0) || b.turn - a.turn);   // prvo coinovi sa setupom
    let done = 0, next = 0;
    const worker = async () => {                                     // nekoliko coinova odjednom: memorija ostaje mala
      while(next < list.length){
        const c = list[next++];
        try{ await ewCoin(c, force); }catch(e){ if(e instanceof FatalErr) throw e; }
        done++; ewProg = done/list.length; if(done % 10 === 0) renderStatus();
      }
    };
    await Promise.all(Array.from({length: Math.min(EW_POOL, list.length)}, worker));
    ewAt = Date.now();
    for(const c of COINS.values()) rankCoin(c);
    renderBest(true); renderTable(); renderBtc();
    clearErr();
  }catch(e){ showErr(e); }
  finally{ ewBusy = false; scheduleEW(); renderStatus(); }
}
function scheduleEW(){
  clearTimeout(ewTimer);
  const minTf = Math.min(...S.ewTfs.map(t => TF[t].min)), ms = minTf*60e3, sn = srvNow();
  ewNextAt = Math.floor(sn/ms)*ms + ms + 20e3 - OFF;               // 20 s posle zatvaranja sveće (Binance vreme), u vremenu telefona
  ewTimer = setTimeout(() => { if(!document.hidden || S.bgRun) ewCycle(); }, Math.max(1000, ewNextAt - Date.now()));
}

/* Fokus: setupi 5W posle vrha proveravaju se svakog minuta (okidač, potvrda, poništenje), samo za prikaz */
let focusTimer = null;
async function focusLoop(){
  clearTimeout(focusTimer);
  if(SAFE) return;
  try{
    if((!document.hidden || S.bgRun) && !cooling()){
      const list = [...COINS.values()].filter(c => c.setups.some(x => x.setup === 1 && x.phase === 'A' && x.prio > 0)).slice(0, 15);
      await Promise.all(list.map(async c => {
        for(const x of c.setups){
          if(!(x.setup === 1 && x.phase === 'A' && x.prio > 0)) continue;
          const low = TF[x.tf].low, lowMin = TF[low].min;
          const cache = c.low[low], merged = await klinesInc(c.sym, TF[low].iv, cache && cache.k.length > 300 ? Math.min(1000, cache.k.length) : 200, cache && cache.k, P_FOCUS);
          c.low[low] = {k: merged, at: cache ? cache.at : Date.now()};
          x.live = s1Live(x, c.k[x.tf], merged, atr(merged, 14), lowMin, c.price);
        }
        rankCoin(c);
      }));
      if(list.length) renderBest();
    }
  }catch(e){ if(e instanceof FatalErr) showErr(e); }
  focusTimer = setTimeout(focusLoop, 60e3);
}

/* ====================== rangiranje ====================== */
function liveUpdate(c){
  for(const x of c.setups){
    if(!(x.setup === 1 && x.phase === 'A' && x.live)) continue;
    const sg = x.sgn, p = c.price, L = x.live;
    L.invalid = p != null && x.inval != null && sg*p > sg*x.inval;
    if(x.zone){ const lo = Math.min(...x.zone), hi = Math.max(...x.zone), w = hi - lo; L.inEntry = p >= lo - 0.15*w && p <= hi + 0.15*w; }
    L.trigger = L.ciCross && L.inEntry && !L.invalid;
  }
}
function setupPrio(x){
  if(x.failedCond.length || x.unclear) return 0;
  const short = x.dir === 'SHORT';
  if(x.setup === 1){
    if(x.phase === 'A'){
      if(x.blocks.length || (x.live && x.live.invalid)) return 0;
      if(x.live && x.live.trigger) return 1000 + x.points*10;
      if(x.isA) return (short ? 900 : 700) + x.points*10 + (x.live && x.live.confirm5 ? 20 : 0);
      return 0;
    }
    return (short ? (x.inZone ? 820 : 450) : (x.inZone ? 640 : 350)) + x.points*5 - (x.blocks.length ? 200 : 0);
  }
  return x.isA ? 600 + x.points*10 : 0;
}
function moverPrio(c){
  let m = 0;
  for(const w of WINS.slice(0, 6)){
    const v = c.chg[w.k], thr = S.thr[w.k];
    if(v == null || !thr) continue;
    const r = Math.abs(v)/thr; if(r >= 1) m = Math.max(m, 300 + Math.min(r, 5)*20);
  }
  return m;
}
function oiPrio(c){ return c.liquid && c.oi4 != null && Math.abs(c.oi4) >= S.oiThr ? 200 + Math.min(Math.abs(c.trueOI || 0), 50) : 0; }
function rankCoin(c){
  let best = null, bp = 0;
  for(const x of c.setups){ const p = setupPrio(x); x.prio = p; if(p > bp){ bp = p; best = x; } }
  if(best){
    const same = c.setups.filter(x => x !== best && x.setup === best.setup && x.dir === best.dir && x.prio > 0);
    best.multiTf = same.map(x => x.tf);
    if(same.length) bp += 30;                                        // isti setup na više TF-ova
  }
  c.best = best; c.setupPrio = bp;
  c.prio = c.excl ? 0 : Math.max(bp, moverPrio(c), oiPrio(c));
}

/* ====================== linkovi ====================== */
const TV_IV = {'1m':'1', '5m':'5', '15m':'15', '30m':'30', '1h':'60', '2h':'120', '4h':'240', '1D':'D', '1W':'W', '1M':'M'};
const tvWeb = (s, tf) => `https://www.tradingview.com/chart/?symbol=${encodeURIComponent('BINANCE:' + s + '.P')}` + (tf && TV_IV[tf] ? `&interval=${TV_IV[tf]}` : '');
function tvLink(s, tf){
  const web = tvWeb(s, tf);
  if(!IS_ANDROID || S.tvMode === 'web') return web;
  return `intent://${web.replace(/^https:\/\//, '')}#Intent;scheme=https;package=com.tradingview.tradingviewapp;S.browser_fallback_url=${encodeURIComponent(web)};end`;
}
const tvTarget = () => (IS_ANDROID && S.tvMode !== 'web') ? '_self' : '_blank';
const bnLink = s => `https://www.binance.com/en/futures/${encodeURIComponent(s)}`;
const tvA = (s, tf, txt, cls = '') => `<a class="${cls}" href="${esc(tvLink(s, tf))}" target="${tvTarget()}" rel="noopener">${txt}</a>`;

/* ====================== prikaz: status ====================== */
function setProg(f){ $('#prog').style.width = (Math.max(0, Math.min(1, f))*100).toFixed(1) + '%'; }
function renderStatus(){
  const live = $('#live'), age = lastPoll ? (Date.now() - lastPoll)/1000 : Infinity;
  const ok = age < Math.max(3*S.pollSec, 20);
  live.className = 'live ' + (pausedHidden || cooling() ? 'pause' : ok ? 'ok' : 'bad');
  const parts = [];
  if(cooling()) parts.push(`Pauza zbog Binance-a do ${hhmm(coolUntil)}`);
  else parts.push(pausedHidden ? 'Pauza (u pozadini)' : lastPoll ? `Uživo · cene ${hhmmss(lastPoll)}${WS.ok ? (WS.all ? ' · WS svi' : WS.subs.size ? ` · WS ${WS.subs.size}` : '') : ''}` : 'Povezujem…');
  if(SAFE) parts.push('bezbedni režim');
  else {
    if(ewBusy) parts.push(`setupi ${Math.round(ewProg*100)}%`);
    else if(ewAt) parts.push(`setupi ${hhmm(ewAt)}, sledeće ${hhmm(ewNextAt)}`);
    if(!seedDone && COINS.size) parts.push(`istorija ${Math.round(seedProg*100)}%`);
    else if(refsRun) parts.push(`1W/1M/1Y ${Math.round(refsProg*100)}%`);
  }
  $('#liveTxt').textContent = parts.join(' · ');
  setProg(SAFE ? 0 : ewBusy ? ewProg : !seedDone ? seedProg : refsRun ? refsProg : 0);
  renderLiveInfo();
  bootDone();
}
function renderLiveInfo(){
  const el = $('#liveInfo'); if(!el) return;
  const parts = [];
  if(S.live === 'off') parts.push(`WebSocket je isključen: cene se osvežavaju svakih ${S.pollSec} s.`);
  else if(WS.ok){
    const min = (Date.now() - WS.since)/60e3, mb = WS.bytes/1048576;
    parts.push(`WebSocket: ${WS.all ? 'svi coinovi uživo (Binance šalje na 1 s)' : `${WS.subs.size} coinova uživo (Binance šalje na 2 s)`} · primljeno ${mb.toFixed(1)} MB podataka${min > 3 ? ` (oko ${Math.max(1, Math.round(mb/min*60))} MB na sat; preko mreže manje, Binance ih sažima)` : ''}.`);
  }
  else parts.push(`WebSocket nije povezan${WS.err ? ' (' + WS.err + ')' : ''}: cene stižu preko REST-a svakih ${S.pollSec} s.`);
  if(OFFS.length) parts.push(`Sat ${IS_MOBILE ? 'telefona' : 'uređaja'} ${Math.abs(OFF) < 500 ? 'se slaže sa Binance-om' : (OFF > 0 ? 'kasni ' : 'žuri ') + (Math.abs(OFF)/1000).toFixed(1) + ' s za Binance-om (skener to ispravlja)'}.`);
  el.textContent = parts.join(' ');
}
/* čuvar pokretanja: prvo učitavanje je prošlo bez gašenja */
function bootDone(){
  if(window.EWS_OK && lastPoll && (SAFE || (ewAt && seedDone && !refsRun && !ewBusy))) window.EWS_OK();
}
function showErr(e){ console.error(e); $('#err').textContent = e && e.message ? e.message : String(e); }
function clearErr(){ $('#err').textContent = ''; }

/* ====================== prikaz: BTC ====================== */
function renderBtc(){
  const b = CTX.btc, c = COINS.get('BTCUSDT');
  if(!b){ return; }
  const price = c && c.price ? px(c) : fp(b.price);
  $('#btc').innerHTML = `
    <div class="btcrow">
      ${tvA('BTCUSDT', '1h', '<b>BTCUSDT.P</b>', 'sym')} <b class="lpx" data-sym="BTCUSDT">${esc(price)}</b>
      <span class="lpc ${cls(c && c.chg.h1)}" data-sym="BTCUSDT" data-k="h1" data-l="1h" data-c="pn">1h ${esc(fpc(c && c.chg.h1, 2))}</span>
      <span class="lpc ${cls(c && c.chg.d1)}" data-sym="BTCUSDT" data-k="d1" data-l="1D" data-c="pn">1D ${esc(fpc(c && c.chg.d1, 2))}</span>
      <span class="pill ${b.bias === 'LONG' ? 'long' : 'short'}">Prednost: ${b.bias === 'LONG' ? 'longovi' : 'shortovi'}</span>
      <span class="small muted">EWO 1h ${esc(fp(b.e1))} · 4h ${esc(fp(b.e4))} · RSI 1h ${b.r1.toFixed(0)}</span>
    </div>
    ${b.strong ? `<div class="warnline">BTC je u jakom impulsu (${b.strongDir}). Ne trguj altcoine protiv njegovog smera.</div>` : ''}`;
}
const cls = x => x == null ? '' : x > 0 ? 'pos' : x < 0 ? 'neg' : '';

/* ====================== prikaz: najbolje sada ====================== */
const OPEN_CARDS = new Set();
let bestSig = '';
function checkLi(ch){
  const ic = ch.ok === true ? ['ok','✓'] : ch.ok === false ? ['no','✗'] : ['q','?'];
  return `<li><span class="ic ${ic[0]}">${ic[1]}</span><span>${esc(ch.t)}</span></li>`;
}
function setupTag(x){
  const ph = x.setup === 1 && x.phase === 'A' && x.live && x.live.trigger ? 'OKIDAČ' : x.phase === 'A' ? 'u zoni' : x.inZone ? 'priprema' : 'u toku';
  return `${SETUP_SHORT[x.setup]} ${x.dir} · ${ph} · ${x.tf}`;
}
function setupCard(c, x, full){
  const low = TF[x.tf].low, L = x.live || {};
  const zone = x.zone ? `${fp(Math.min(...x.zone))} – ${fp(Math.max(...x.zone))}` : '–';
  const kv = (l, v, k = '') => `<div><span>${l}</span><b class="${k}">${v}</b></div>`;
  const flags = [];
  if(x.setup === 1 && x.ewoRatio != null) flags.push(`<span class="flag ok">EWO W5 ${Math.round(x.ewoRatio*100)}% W3</span>`);
  const sub = x.checks.find(ch => ch.id === 'sub' && ch.w && ch.w[0] === 4);
  if(sub) flags.push(`<span class="flag ${sub.ok === true ? 'ok' : sub.ok === false ? 'no' : 'q'}">5 podtalasa u W5 ${sub.ok === true ? '✓' : sub.ok === false ? '✗' : '?'}</span>`);
  if(x.setup === 1 && x.phase === 'A') flags.push(`<span class="flag ${L.confirm5 ? 'ok' : L.confirm5 === false ? 'no' : 'q'}">5 talasa protiv (${low}) ${L.confirm5 ? '✓' : L.confirm5 === false ? '✗' : '?'}</span>`);
  if(L.trigger) flags.push(`<span class="flag trig">OKIDAČ: CI presekao proseke (${low})</span>`);
  if(L.invalid) flags.push('<span class="flag no">Poništeno: cena iza vrha W5</span>');
  if(x.multiTf && x.multiTf.length) flags.push(`<span class="flag ok">Isto i na ${esc(x.multiTf.join(', '))}</span>`);
  const uslovi = x.checks.filter(ch => ch.k === 'uslov'), bodovi = x.checks.filter(ch => ch.k === 'bod'), info = x.checks.filter(ch => ch.k === 'info');
  const reasons = [...x.blocks, ...x.mand, ...(x.failedCond || []).map(t => 'Nije ispunjeno: ' + t)];
  const id = c.sym + '|' + x.tf + '|' + x.setup + '|' + x.dir;
  const open = OPEN_CARDS.has(id);
  const k = c.k[x.tf], ind = c.ind[x.tf];
  return `<article class="bc ${x.dir === 'SHORT' ? 'is-short' : 'is-long'}${L.trigger ? ' is-trig' : ''}" data-sym="${esc(c.sym)}">
    <div class="bh">${tvA(c.sym, x.tf, esc(c.sym) + '.P', 'sym')}
      <span class="badge ${x.dir === 'SHORT' ? 'short' : 'long'}">${esc(setupTag(x))}</span>
      <span class="pts">${x.points}/5${x.mult ? ' → ' + x.mult + 'R' : ''}</span></div>
    <div class="bs">${esc(x.status)}</div>
    <div class="kv">
      ${kv('Cena', `<span class="lpx" data-sym="${esc(c.sym)}">${esc(px(c))}</span>`)}
      ${x.zone ? kv(x.phase === 'A' ? 'Zona ulaza' : x.setup === 1 ? 'Zona završetka W5' : 'Zona', esc(zone)) : ''}
      ${kv('Stop', esc(fp(x.stop)) + (x.stopPct ? ` <small>${x.stopPct.toFixed(2)}%</small>` : ''), 'neg')}
      ${kv('Cilj 1', esc(fp(x.t1)) + (x.rr1 != null ? ` <small>${x.rr1.toFixed(1)}R</small>` : ''), 'pos')}
      ${kv('Cilj 2', esc(fp(x.t2)) + (x.rr2 != null ? ` <small>${x.rr2.toFixed(1)}R</small>` : ''), 'pos')}
      ${x.size ? kv('Pozicija', `${grp(x.size)} <small>USDT</small>`) : ''}
    </div>
    ${flags.length ? `<div class="flags">${flags.join('')}</div>` : ''}
    ${reasons.length ? `<div class="reasons">${reasons.map(r => esc(r)).join('<br>')}</div>` : ''}
    ${full ? `<details class="bd" data-id="${esc(id)}" ${open ? 'open' : ''}><summary>Grafik i provera</summary>
      ${k && ind ? chartSVG(k, ind, x, TF[x.tf].min) : ''}
      <div class="grid2"><div><h4>Uslovi</h4><ul class="checks">${uslovi.map(checkLi).join('')}</ul></div>
      <div><h4>Bodovi (${x.points}/5)</h4><ul class="checks">${bodovi.map(checkLi).join('')}</ul></div></div>
      ${info.length ? `<ul class="checks">${info.map(checkLi).join('')}</ul>` : ''}
      <p class="small"><b>Alternativni count:</b> ${x.altCount ? esc(x.altCount) : 'skener nije našao drugi važeći count'}</p>
      ${x.alt ? `<p class="small"><b>Šta bi poništilo count:</b> ${esc(x.alt)}</p>` : ''}
      ${x.notes.map(n => `<p class="small muted">${esc(n)}</p>`).join('')}
      <p class="small muted">Potvrdi count na TradingView-u (zlatno pravilo 1).</p>
    </details>` : ''}
    <div class="links">${tvA(c.sym, x.tf, 'TradingView ' + esc(x.tf))}${tvA(c.sym, low, esc(low))}<a href="${bnLink(c.sym)}" target="_blank" rel="noopener">Binance</a></div>
  </article>`;
}
function moverCard(c){
  const hot = WINS.slice(0, 6).filter(w => c.chg[w.k] != null && Math.abs(c.chg[w.k]) >= S.thr[w.k]);
  const top = hot.sort((a,b) => Math.abs(c.chg[b.k])/S.thr[b.k] - Math.abs(c.chg[a.k])/S.thr[a.k])[0];
  const oi = !top && c.oi4 != null;
  const head = top ? `${c.chg[top.k] > 0 ? '▲' : '▼'} ${fpc(c.chg[top.k], 2)} za ${top.l}` : `OI ${c.oi4 > 0 ? 'raste' : 'pada'} ${fpc(c.oi4)} (4h)`;
  const pump = top && c.chg[top.k] > 0;
  return `<article class="bc mover" data-sym="${esc(c.sym)}">
    <div class="bh">${tvA(c.sym, top ? (top.l === '1D' ? '1h' : top.l) : '15m', esc(c.sym) + '.P', 'sym')}
      <span class="badge ${pump ? 'up' : oi ? 'oi' : 'dn'}">${esc(head)}</span>
      <b class="lpx" data-sym="${esc(c.sym)}">${esc(px(c))}</b></div>
    <div class="chgrow">${WINS.slice(0, 6).map(w => `<span class="lpc ${heat(c.chg[w.k], S.thr[w.k])}" data-sym="${esc(c.sym)}" data-k="${w.k}" data-l="${w.l}">${w.l} ${esc(fpc(c.chg[w.k], 2))}</span>`).join('')}</div>
    <div class="bs small muted">${pump ? 'Nagli rast: prati da li se razvija talas 5 za 5W short.' : top ? 'Nagli pad: prati kraj impulsa nadole (5W long u ogledalu).' : `Pravi OI ${esc(fpc(c.trueOI))}. Likvidan coin sa aktivnošću (korak 4).`}
      ${c.oi4 != null ? ` OI 4h ${esc(fpc(c.oi4))}.` : ''} Funding ${c.f8 != null ? c.f8.toFixed(4) + '%' : '–'}.</div>
  </article>`;
}
function renderBest(force){
  const list = [...COINS.values()].filter(c => c.prio > 0).sort((a,b) => b.prio - a.prio).slice(0, 12);
  const sig = list.map(c => c.sym + ':' + Math.round(c.prio) + ':' + (c.best ? setupTag(c.best) : '')).join(',');
  if(!force && sig === bestSig) return updateLive();
  bestSig = sig;
  const box = $('#best');
  box.querySelectorAll('details.bd').forEach(d => { if(d.open) OPEN_CARDS.add(d.dataset.id); else OPEN_CARDS.delete(d.dataset.id); });
  const nSet = [...COINS.values()].filter(c => c.setupPrio > 0).length;
  const nLiq = S.ewMax > 0 && !S.ewAll ? [...COINS.values()].filter(c => c.liquid).length : 0;
  $('#bestInfo').textContent = (ewAt ? `${nSet} sa setupom · ${list.length} prikazano` : 'Tražim setupe…')
    + (nLiq > S.ewMax ? ` · setupi samo na ${S.ewMax} od ${nLiq} likvidnih (Podešavanja)` : '');
  box.querySelectorAll('.bc[data-sym]').forEach(unwatchEl);
  box.innerHTML = list.length ? list.map(c => c.best && c.setupPrio >= Math.max(moverPrio(c), oiPrio(c)) ? setupCard(c, c.best, true) : moverCard(c)).join('')
    : `<div class="empty">${ewAt ? 'Trenutno nema setupa ni velikih pomeranja. Skener nastavlja da prati.' : 'Skener traži setupe…'}</div>`;
  box.querySelectorAll('.bc[data-sym]').forEach(watchEl);
}
function updateLive(only){                                          // cene i procenti u karticama i BTC traci
  document.querySelectorAll('.lpx').forEach(el => { const c = COINS.get(el.dataset.sym); if(c && c.price && (!only || only.has(c))) el.textContent = px(c); });
  document.querySelectorAll('.lpc').forEach(el => {
    const c = COINS.get(el.dataset.sym); if(!c || (only && !only.has(c))) return;
    const k = el.dataset.k, v = c.chg[k], txt = el.dataset.l + ' ' + fpc(v, 2), cl = 'lpc ' + (el.dataset.c === 'pn' ? cls(v) : heat(v, S.thr[k]));
    if(el.textContent !== txt) el.textContent = txt;
    if(el.className !== cl) el.className = cl;
  });
}

/* ====================== prikaz: tabela svih coinova ====================== */
const COLS = [
  {k:'sym', l:'Coin'}, {k:'price', l:'Cena'},
  ...WINS.map(w => ({k:w.k, l:w.l, win:w})),
  {k:'turn', l:'Promet 24h'}, {k:'oiv', l:'OI $'}, {k:'oi4', l:'OI 4h'}, {k:'tOI', l:'Pravi OI'}, {k:'f8', l:'Funding 8h'}, {k:'sig', l:'Signal'}
];
const SORTV = {sym: c => c.sym, price: c => c.price, turn: c => c.turn, oiv: c => c.oiv, oi4: c => c.oi4, tOI: c => c.trueOI, f8: c => c.f8, sig: c => c.prio};
WINS.forEach(w => { SORTV[w.k] = c => c.chg[w.k]; });
const FILT = {
  all: {l:'Svi', f: c => true},
  liq: {l:'Likvidnost', f: c => c.liquid},
  oiUp: {l:'OI raste', f: c => c.liquid && c.oi4 != null && c.oi4 > S.oiThr},
  oiDn: {l:'OI pada', f: c => c.liquid && c.oi4 != null && c.oi4 < -S.oiThr},
  mov: {l:'Moveri', f: c => moverPrio(c) > 0},
  set: {l:'Setupi', f: c => c.setupPrio > 0},
};
let TS = merge({k:'sig', dir:-1, f:'all', n:80}, LS.get('tsort', {}));
let VIEW = [], lastSortAt = 0, touchAt = 0;
const ROWS = new Map(), OPEN_ROWS = new Set();
function heat(v, thr){
  if(v == null || !thr) return '';
  const a = Math.abs(v), s = v > 0 ? 'up' : v < 0 ? 'dn' : '';
  return s ? `${s}${a >= thr ? 2 : a >= thr/2 ? 1 : 0}` : '';
}
function buildHead(){
  $('#thead').innerHTML = COLS.map(col => `<th data-k="${col.k}" class="${col.k === 'sym' ? 'c-sym' : ''}${TS.k === col.k ? ' sorted' : ''}" aria-sort="${TS.k === col.k ? (TS.dir < 0 ? 'descending' : 'ascending') : 'none'}">${esc(col.l)}${TS.k === col.k ? (TS.dir < 0 ? ' ↓' : ' ↑') : ''}${col.win ? `<small>${S.thr[col.win.k]}%</small>` : ''}</th>`).join('');
}
function rowFor(c){
  let tr = ROWS.get(c.sym);
  if(!tr){
    tr = document.createElement('tr'); tr.dataset.sym = c.sym;
    tr.innerHTML = COLS.map(col => `<td class="${col.k === 'sym' ? 'c-sym' : col.k === 'sig' ? 'c-sig' : 'num'}"></td>`).join('');
    ROWS.set(c.sym, tr); watchEl(tr);
  }
  return tr;
}
function sigHtml(c){
  const out = [];
  for(const x of c.setups){
    if(!x.prio) continue;
    const t = x.setup === 1 ? `5W${x.dir === 'SHORT' ? '↓' : '↑'}${x.phase === 'A' ? (x.live && x.live.trigger ? '!' : 'A') : 'B'}` : `S${x.setup}${x.dir === 'SHORT' ? '↓' : '↑'}`;
    out.push(`<span class="sg ${x.dir === 'SHORT' ? 'short' : 'long'}${x.live && x.live.trigger ? ' trig' : ''}">${t} ${x.tf}</span>`);
  }
  if(c.liquid && c.oi4 != null && c.oi4 > S.oiThr) out.push('<span class="sg oi">OI↑</span>');
  if(c.liquid && c.oi4 != null && c.oi4 < -S.oiThr) out.push('<span class="sg oi">OI↓</span>');
  if(moverPrio(c) > 0) out.push('<span class="sg mv">⚡</span>');
  if(c.delist) out.push('<span class="sg x">delisting</span>');
  return out.join('');
}
function fillRow(tr, c){
  const td = tr.children;
  const tf = c.best ? c.best.tf : '15m';
  if(tr._tf !== tf || !tr._init){ td[0].innerHTML = tvA(c.sym, tf, esc(c.sym.replace(/USDT$/, '')) + '<small>USDT.P</small>'); tr._tf = tf; tr._init = true; }
  const pc = td[1];
  if(c.price !== tr._p){
    if(tr._p != null){ const up = c.price > tr._p; tr._fl = !tr._fl; pc.className = 'num ' + (up ? (tr._fl ? 'fu1' : 'fu2') : (tr._fl ? 'fd1' : 'fd2')); }
    pc.textContent = px(c); tr._p = c.price;
  }
  const lv = wsLive(c) ? '1' : '';
  if(pc.dataset.ws !== lv) pc.dataset.ws = lv;
  let i = 2;
  for(const w of WINS){ const v = c.chg[w.k], cell = td[i++]; const txt = fpc(v, 2), cl = 'num ' + heat(v, S.thr[w.k]); if(cell.textContent !== txt) cell.textContent = txt; if(cell.className !== cl) cell.className = cl; }
  td[i++].textContent = fm(c.turn);
  td[i++].textContent = fm(c.oiv);
  const o4 = td[i++]; o4.textContent = fpc(c.oi4); o4.className = 'num ' + cls(c.oi4);
  const to = td[i++]; to.textContent = fpc(c.trueOI); to.className = 'num ' + cls(c.trueOI);
  const fu = td[i++]; fu.textContent = c.f8 != null ? c.f8.toFixed(4) + '%' : '–'; fu.className = 'num ' + (Math.abs(c.f8) >= S.fundingExt ? 'hotf' : cls(c.f8));
  const sg = td[i++], h = sigHtml(c);
  if(tr._sig !== h){ sg.innerHTML = h ? `<button class="sigbtn" aria-expanded="${OPEN_ROWS.has(c.sym)}">${h}</button>` : ''; tr._sig = h; }
}
function detailRow(c){
  const tr = document.createElement('tr'); tr.className = 'det'; tr.dataset.det = c.sym;
  const sets = c.setups.filter(x => x.prio > 0 || x.phase === 'A').sort((a,b) => b.prio - a.prio);
  tr.innerHTML = `<td colspan="${COLS.length}"><div class="detin">${sets.length ? sets.map(x => setupCard(c, x, false)).join('') : moverCard(c)}</div></td>`;
  return tr;
}
function renderTable(){
  const f = (FILT[TS.f] || FILT.all).f, q = ($('#q').value || '').trim().toUpperCase().replace(/\.P$/, '');
  const all = [...COINS.values()];
  const arr = all.filter(c => (!q || c.sym.includes(q)) && f(c));
  const sv = SORTV[TS.k] || SORTV.sig;
  arr.sort((a,b) => { const x = sv(a), y = sv(b); if(x == null && y == null) return 0; if(x == null) return 1; if(y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0)*TS.dir; });
  VIEW = arr; lastSortAt = Date.now();
  const tb = $('#tbody'), frag = document.createDocumentFragment();
  for(const c of arr.slice(0, TS.n)){ const tr = rowFor(c); fillRow(tr, c); frag.appendChild(tr); if(OPEN_ROWS.has(c.sym)) frag.appendChild(detailRow(c)); }
  tb.textContent = ''; tb.appendChild(frag);
  const more = $('#more'); more.hidden = arr.length <= TS.n; more.textContent = `Prikaži još (${arr.length - TS.n})`;
  $('#tCount').textContent = `(${arr.length} od ${all.length})`;
  renderFilters(all);
  buildHead();
}
function updateTable(){
  if(Date.now() - lastSortAt > 30e3 && Date.now() - touchAt > 20e3) return renderTable();
  for(const c of VIEW.slice(0, TS.n)){ const tr = ROWS.get(c.sym); if(tr && tr.isConnected) fillRow(tr, c); }
}
function renderFilters(all){
  $('#filters').innerHTML = Object.entries(FILT).map(([k, v]) => `<button class="chip" data-f="${k}" aria-pressed="${TS.f === k}">${esc(v.l)} <span class="n">${all.filter(v.f).length}</span></button>`).join('');
}

/* ====================== grafik ====================== */
function chartSVG(c, ind, cand, tfMin){
  const W = 640, PH = 210, EH = 54, GAP = 8, H = PH + GAP + EH, padL = 4, padR = 92, padT = 8;
  const from = Math.max(0, Math.min(cand.startI - 8, c.length - 60)), bars = c.slice(from), n = bars.length;
  const levels = [cand.stop, cand.inval, cand.t1, cand.t2, cand.entry, ...(cand.zone || [])].filter(v => v != null && isFinite(v));
  let lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h));
  const span0 = hi - lo;
  for(const v of levels){ if(v > lo - span0 && v < hi + span0){ lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  const pad = (hi - lo)*0.04; lo -= pad; hi += pad;
  const cw = (W - padL - padR)/n;
  const x = i => padL + (i - from + 0.5)*cw;
  const y = p => padT + (hi - p)/(hi - lo)*(PH - padT*2);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik ${esc(cand.dir)} predloga">`;
  const lv = [[cand.t1,'svg-tgt','C1'],[cand.t2,'svg-tgt','C2'],[cand.stop,'svg-stop','Stop']];
  if(cand.inval !== cand.stop) lv.push([cand.inval,'svg-inv','Inval.']);
  const lab = lv.filter(([v]) => v != null && v >= lo && v <= hi).map(([v,c2,t]) => ({v, c2, t, y: y(v)})).sort((a,b) => a.y - b.y);
  for(let q = 1; q < lab.length; q++) if(lab[q].y - lab[q-1].y < 12) lab[q].y = lab[q-1].y + 12;
  for(let g = 0; g <= 4; g++){
    const yy = padT + g*(PH - padT*2)/4; s += `<line class="svg-grid" x1="${padL}" x2="${W-padR}" y1="${yy}" y2="${yy}"/>`;
    if(!lab.some(a => Math.abs(a.y - yy) < 11)) s += `<text class="svg-txt" x="${W-padR+4}" y="${yy+3}">${esc(fp(hi - g*(hi-lo)/4))}</text>`;
  }
  if(cand.zone){ const [a,b] = cand.zone; s += `<rect class="svg-zone" x="${padL}" width="${W-padL-padR}" y="${y(Math.max(a,b))}" height="${Math.max(1, Math.abs(y(a)-y(b)))}"/>`; }
  const bw = Math.max(1, cw*0.6);
  bars.forEach((b, k) => {
    const i = from + k, cl = b.c >= b.o ? 'svg-up' : 'svg-dn';
    s += `<line class="${cl}" x1="${x(i)}" x2="${x(i)}" y1="${y(b.h)}" y2="${y(b.l)}" stroke-width="1"/>`;
    s += `<rect class="${cl}" x="${x(i)-bw/2}" width="${bw}" y="${y(Math.max(b.o,b.c))}" height="${Math.max(0.8, Math.abs(y(b.o)-y(b.c)))}"/>`;
  });
  for(const a of lab) s += `<line class="${a.c2}" x1="${padL}" x2="${W-padR}" y1="${y(a.v)}" y2="${y(a.v)}"/><text class="svg-txt" x="${W-padR+4}" y="${a.y+3}" style="font-weight:600">${esc(a.t + ' ' + fp(a.v))}</text>`;
  const fx = t => x((t - c[0].t)/(tfMin*60e3));
  const subs = (cand.subs || []).concat(cand.live && cand.live.sub ? [cand.live.sub] : []);
  for(const sub of subs){
    const sp = sub.filter(p => p.t >= c[from].t);
    if(sp.length < 2) continue;
    s += `<polyline class="svg-sub" points="${sp.map(p => fx(p.t).toFixed(1) + ',' + y(p.p).toFixed(1)).join(' ')}"/>`;
    sp.forEach((p, k) => { if(!p.n || k === sp.length-1) return;
      const hiP = k + 1 < sp.length ? p.p > sp[k+1].p : p.p > sp[k-1].p;
      s += `<text class="svg-sublbl" x="${fx(p.t).toFixed(1)}" y="${(hiP ? y(p.p)-4 : y(p.p)+11).toFixed(1)}" text-anchor="middle">${esc(p.n)}</text>`; });
  }
  const pts = cand.pts.filter(p => p.i >= from);
  s += `<polyline class="svg-path" points="${pts.map(p => x(p.i).toFixed(1) + ',' + y(p.p).toFixed(1)).join(' ')}"/>`;
  pts.forEach((p, k) => {
    const isHigh = k + 1 < pts.length ? p.p > pts[k+1].p : (k > 0 ? p.p > pts[k-1].p : true);
    s += `<text class="svg-lbl" x="${x(p.i)}" y="${isHigh ? y(p.p)-6 : y(p.p)+14}" text-anchor="middle">${esc(p.n)}</text>`;
  });
  const ew = ind.ewo.slice(from), m = Math.max(1e-12, ...ew.filter(v => v != null).map(Math.abs));
  const y0 = PH + GAP + EH/2;
  s += `<line class="svg-grid" x1="${padL}" x2="${W-padR}" y1="${y0}" y2="${y0}"/><text class="svg-txt" x="${W-padR+4}" y="${y0+3}">EWO</text>`;
  ew.forEach((v, k) => { if(v == null) return; const hh = v/m*(EH/2 - 2); s += `<rect class="${v >= 0 ? 'svg-ewo-up' : 'svg-ewo-dn'}" x="${x(from+k)-bw/2}" width="${bw}" y="${hh >= 0 ? y0-hh : y0}" height="${Math.abs(hh)}"/>`; });
  return s + '</svg>';
}

/* ====================== alerti ====================== */
let ALOG = LS.get('alog', []);
const SEEN = LS.get('seen', {});
const seen = (key, ttl = 12*3600e3) => SEEN[key] && Date.now() - SEEN[key] < ttl;
const mark = key => { SEEN[key] = Date.now(); };
function saveSeen(){ const now = Date.now(); for(const k in SEEN) if(now - SEEN[k] > 36*3600e3) delete SEEN[k]; LS.set('seen', SEEN); }
let SWREG = null;
async function initSW(){
  if('serviceWorker' in navigator && location.protocol === 'https:'){ try{ SWREG = await navigator.serviceWorker.register('sw.js'); }catch(e){} }
}
let audioCtx = null;
function beep(lvl){
  if(APP && document.hidden) return;                                // u pozadini zvuk i vibraciju daje Android obaveštenje
  try{
    const C = window.AudioContext || window.webkitAudioContext; if(!C) return;
    audioCtx = audioCtx || new C();
    const ac = audioCtx, notes = lvl >= 3 ? [988, 1319, 988, 1319] : lvl === 2 ? [880, 1175] : [784];
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + i*0.18;
      o.frequency.value = f; g.gain.setValueAtTime(0.12, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
      o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 0.17);
    });
  }catch(e){}
  const vib = lvl >= 3 ? [300, 100, 300, 100, 300] : lvl === 2 ? [200, 100, 200] : [120];
  try{ if(APP && APP.vibrate) APP.vibrate(vib.join(',')); else if(navigator.vibrate) navigator.vibrate(vib); }catch(e){}
}
function browserNotify(item){
  if(APP){ try{ APP.notify(String(item.title), String(item.body || ''), item.lvl | 0, item.url || '', String(item.key || item.title)); }catch(e){} return; }
  if(!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = {body: item.body, tag: item.key || item.title, data: {url: item.url}, renotify: item.lvl >= 2, requireInteraction: item.lvl >= 3};
  try{ if(SWREG) SWREG.showNotification(item.title, opts); else new Notification(item.title, opts); }catch(e){}
}
/* ntfy.sh besplatno: 250 poruka dnevno; preteranim slanjem rizikuješ privremenu blokadu IP adrese */
const NTFY_MAX = 250;
function ntfyDay(){ const d = LS.get('ntfyDay', {d: '', n: 0}); return d.d === todayKey() ? d : {d: todayKey(), n: 0}; }
function ntfyAllowed(lvl){ const n = ntfyDay().n; return n < 200 || (n < NTFY_MAX && lvl >= 2); }
function ntfyCount(){ const d = ntfyDay(); d.n++; LS.set('ntfyDay', d); renderNtfyInfo(); }
function renderNtfyInfo(){
  const t = S.ntfy.topic, el = $('#ntfyInfo'); if(!el) return;
  const n = ntfyDay().n;
  const lim = n >= NTFY_MAX ? ' Dnevna granica je dostignuta: ntfy nastavlja sutra, ostali kanali rade.' : n >= 200 ? ' Sada šaljem samo jaka pomeranja (2× prag), BTC, vesti i pregled.' : '';
  el.textContent = t ? `Danas poslato ${n} od ${NTFY_MAX} (besplatni ntfy.sh).${lim}` : 'Upiši ili napravi naziv teme.';
  $('#ntfySub').hidden = !t; $('#ntfyCopy').hidden = !t;
  if(t) $('#ntfySub').href = 'ntfy://ntfy.sh/' + encodeURIComponent(t) + '?display=' + encodeURIComponent('EW Skener');
}
const RQ = []; let rqBusy = false;
function remoteSend(item){
  if(!(S.tg.token && S.tg.chat) && !S.ntfy.topic && !(S.wa.phone && S.wa.key)) return;
  RQ.push(item); if(!rqBusy) rqPump();
}
async function rqPump(){
  rqBusy = true;
  while(RQ.length){
    const it = RQ.shift(), text = `${it.title}\n${it.body}${it.url ? '\n' + it.url : ''}`;
    const tasks = [];
    if(S.tg.token && S.tg.chat){
      const html = `<b>${tgEsc(it.title)}</b>\n${tgEsc(it.body)}${it.url ? '\n' + tgEsc(it.url) : ''}`;
      const u = `https://api.telegram.org/bot${encodeURIComponent(S.tg.token)}/sendMessage?` + new URLSearchParams({chat_id: S.tg.chat, text: html, parse_mode: 'HTML', disable_web_page_preview: 'true'});
      tasks.push(fetch(u, {mode: 'no-cors'}).catch(() => {}));
    }
    if(S.ntfy.topic && ntfyAllowed(it.lvl)){
      const u = `https://ntfy.sh/${encodeURIComponent(S.ntfy.topic)}/publish?` + new URLSearchParams({message: it.body, title: it.title, priority: String(it.lvl >= 3 ? 5 : it.lvl === 2 ? 4 : 3), ...(it.url ? {click: it.url} : {})});
      tasks.push(fetch(u, {mode: 'no-cors'}).catch(() => {}));
      ntfyCount();
    }
    if(S.wa.phone && S.wa.key){
      const u = 'https://api.callmebot.com/whatsapp.php?' + new URLSearchParams({phone: S.wa.phone, text, apikey: S.wa.key});
      tasks.push(fetch(u, {mode: 'no-cors'}).catch(() => {}));
    }
    await Promise.all(tasks);
    await sleep(RQ.length > 20 ? 5000 : 1500);                       // ntfy: nalet do 60, pa 1 poruka na 5 s
  }
  rqBusy = false;
}
const tgEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function notify(lvl, title, body, url, key){
  const item = {t: Date.now(), lvl, title, body, url, key};
  ALOG.unshift(item); if(ALOG.length > 100) ALOG.length = 100;
  LS.set('alog', ALOG.slice(0, 60));
  toast(item); renderAlog();
  if(S.al.sound) beep(lvl);
  if(S.al.notif && (document.hidden || lvl >= 2)) browserNotify(item);
  if(lvl >= S.al.remoteMin) remoteSend(item);
}
function toast(item){
  const box = $('#toasts'), el = document.createElement('div');
  el.className = 'toast lvl' + item.lvl;
  el.innerHTML = `<b>${esc(item.title)}</b><span>${esc(item.body).replace(/\n/g, '<br>')}</span>${item.url ? `<a href="${esc(item.url)}" target="_blank" rel="noopener">Otvori</a>` : ''}<button class="tx" aria-label="Zatvori">×</button>`;
  el.querySelector('.tx').onclick = () => el.remove();
  box.prepend(el);
  const max = matchMedia('(max-width: 600px)').matches ? 2 : 3;
  while(box.children.length > max) box.lastChild.remove();
  setTimeout(() => el.remove(), item.lvl >= 3 ? 45e3 : 10e3);
}
function renderAlog(){
  const tk = todayKey(), n = ALOG.filter(a => dayKey(a.t) === tk).length;
  $('#alCount').textContent = n ? n : '';
  $('#alog').innerHTML = ALOG.length ? ALOG.slice(0, 40).map(a => `<div class="al lvl${a.lvl}"><time>${hhmm(a.t)}</time><div><b>${esc(a.title)}</b><span>${esc(a.body).replace(/\n/g, ' · ')}</span>${a.url ? ` <a href="${esc(a.url)}" target="_blank" rel="noopener">otvori</a>` : ''}</div></div>`).join('')
    : '<div class="empty">Još nema alerta.</div>';
}
const MSTATE = LS.get('mstate', {});
let moverArmed = false;
function moverPass(fire){
  const fired = [], now = Date.now();
  for(const c of COINS.values()){
    if(c.excl || c.delist) continue;
    for(const w of WINS){
      if(!S.al.moverWins.includes(w.k)) continue;
      const v = c.chg[w.k], thr = S.thr[w.k]; if(v == null || !thr) continue;
      const key = c.sym + '|' + w.k, st = MSTATE[key], lvl = Math.floor(Math.abs(v)/thr), sign = Math.sign(v);
      if(lvl >= 1){
        if(st && st.chk && now - st.chk < 60e3 && Math.abs(v) < 1.5*thr) continue;   // tačna provera je upravo rekla „ispod praga“
        if(!st || lvl > st.lvl || sign !== st.sign){ MSTATE[key] = {lvl, sign, t: now}; if(fire) fired.push({c, w, v, key}); }
        else st.t = now;
      } else if(st && now - st.t > 30*60e3) delete MSTATE[key];
    }
  }
  return fired;
}
function moverArm(){ moverPass(false); moverArmed = true; LS.set('mstate', MSTATE); }
/* pre alerta blizu praga (do 1.5× prag): cena od tačno pre 5m … 4h iz Binance 1s sveća, a 1D iz svežeg 24h tickera */
async function exactCheck(fired){
  const near = fired.filter(f => Math.abs(f.v) < 1.5*S.thr[f.w.k] && (WMS[f.w.k] || f.w.k === 'd1')).slice(0, 8);
  await Promise.all(near.map(async f => {
    const c = f.c, k = f.w.k;
    try{
      if(WMS[k]){ if(!secOk(c, k)) await secLoad(c, k, P_FOCUS); computeChanges(c); f.exact = secOk(c, k); }
      else if(wsLive(c)) f.exact = true;                                  // 24h otvaranje već stiže uživo
      else {
        const r = await api('/fapi/v1/ticker/24hr', {symbol: c.sym}, P_FOCUS, 1);
        if(+r.openPrice > 0){ c.p24 = +r.openPrice; computeChanges(c); f.exact = true; }
      }
    }catch(e){ if(e instanceof FatalErr) throw e; }
  }));
}
let mvBusy = false;
async function moverAlerts(){
  if(!moverArmed || mvBusy) return;
  const fired = moverPass(S.al.movers);
  LS.set('mstate', MSTATE);
  if(!fired.length) return;
  mvBusy = true;
  try{ await exactCheck(fired); }
  catch(e){ if(e instanceof FatalErr) showErr(e); }
  finally{ mvBusy = false; }
  const now = Date.now(), ok = [];
  for(const f of fired){
    if(f.exact){
      const v = f.c.chg[f.w.k], thr = S.thr[f.w.k];
      if(v == null || Math.abs(v) < thr || Math.sign(v) !== Math.sign(f.v)){ MSTATE[f.key] = {lvl: 0, sign: Math.sign(f.v), t: now, chk: now}; continue; }   // tačno: ispod praga
      f.v = v; MSTATE[f.key] = {lvl: Math.floor(Math.abs(v)/thr), sign: Math.sign(v), t: now};
    }
    ok.push(f);
  }
  LS.set('mstate', MSTATE);
  if(!ok.length) return;
  ok.sort((a,b) => Math.abs(b.v)/S.thr[b.w.k] - Math.abs(a.v)/S.thr[a.w.k]);
  const top = ok[0];
  const lines = ok.slice(0, 10).map(f => `${f.c.sym}.P ${fpc(f.v, 2)}${f.exact ? '✓' : ''} za ${f.w.l} · ${px(f.c)}${f.v > 0 ? ' (pump: prati talas 5)' : ' (dump)'}`);
  if(ok.length > 10) lines.push(`…i još ${ok.length - 10}`);
  const big = ok.some(f => Math.abs(f.v) >= 2*S.thr[f.w.k]);           // 2× prag: važniji alert
  notify(big ? 2 : 1, `⚡ Moveri (${ok.length})${big ? ' · jako' : ''}`, lines.join('\n'), tvWeb(top.c.sym, top.w.l === '1D' ? '1h' : top.w.l), 'M|' + top.c.sym + '|' + top.w.k);
}
function alertBtc(prev, cur){
  const last = LS.get('btcBias', null);
  if(last !== cur.bias){
    LS.set('btcBias', cur.bias);
    if(last && S.al.btc) notify(2, `₿ BTC 1h: prednost ${cur.bias === 'SHORT' ? 'shortovima' : 'longovima'}`,
      `EWO 1h je prešao nulu (${fp(cur.e1)}). ${cur.bias === 'SHORT' ? 'Bolji kontekst za 5W short na altcoinima.' : 'Oprez sa shortovima na altcoinima.'}`, tvWeb('BTCUSDT', '1h'), 'BTC');
  }
  if(cur.strong && (!prev || !prev.strong) && S.al.btc && !seen('BTCS|' + cur.strongDir, 4*3600e3)){
    mark('BTCS|' + cur.strongDir); saveSeen();
    notify(2, `₿ BTC u jakom impulsu (${cur.strongDir})`, 'Ne trguj altcoine protiv smera BTC-a dok traje jak impuls.', tvWeb('BTCUSDT', '1h'), 'BTCS');
  }
}
function parseTimes(str){
  return (str || '').split(/[,;\s]+/).map(p => p.match(/^(\d{1,2})[:.](\d{2})$/)).filter(Boolean).map(m => ({h: +m[1], m: +m[2], s: m[1].padStart(2,'0') + ':' + m[2]}));
}
function newsAlerts(){
  if(!S.al.news) return;
  if(NEWS.date !== todayKey()){ NEWS = {date: todayKey(), times: ''}; LS.set('news', NEWS); $('#newsTimes').value = ''; }
  const now = nowMin();
  for(const t of parseTimes(NEWS.times)){
    const diff = t.h*60 + t.m - now;
    if(diff <= 30 && diff > -5 && !seen('N|' + NEWS.date + '|' + t.s, 24*3600e3)){
      mark('N|' + NEWS.date + '|' + t.s); saveSeen();
      notify(2, `📰 Vest u ${t.s}`, 'Pravilo: ne otvaraš trejd 30 min pre i posle važne vesti.', null, 'N');
    }
  }
}
function digestCheck(){
  if(!S.al.digest || !lastPoll || (!SAFE && !seedDone)) return;
  const now = nowMin();
  for(const t of parseTimes(S.digestTimes)){
    const diff = now - (t.h*60 + t.m), key = 'D|' + todayKey() + '|' + t.s;
    if(diff >= 0 && diff <= 30 && !seen(key, 24*3600e3)){ mark(key); saveSeen(); sendDigest(t.s); }
  }
}
function sendDigest(label){
  const b = CTX.btc, btc = COINS.get('BTCUSDT'), lines = [];
  if(btc) lines.push(`BTC ${px(btc)} · 1h ${fpc(btc.chg.h1, 2)} · 1D ${fpc(btc.chg.d1, 2)}${b ? ` · prednost ${b.bias}${b.strong ? ' · jak impuls' : ''}` : ''}`);
  const live = [...COINS.values()].filter(c => !c.excl && !c.delist);
  const mv = live.filter(c => moverPrio(c) > 0).sort((a, b) => moverPrio(b) - moverPrio(a));
  lines.push(mv.length ? `Preko praga: ${mv.length} coinova` : 'Nijedan coin nije preko praga.');
  for(const c of mv.slice(0, 6)) lines.push(`• ${c.sym}.P ${px(c)} · 5m ${fpc(c.chg.m5, 2)} · 1h ${fpc(c.chg.h1, 2)} · 4h ${fpc(c.chg.h4, 2)} · 1D ${fpc(c.chg.d1, 2)}`);
  const liq = live.filter(c => c.liquid && c.chg.h4 != null).sort((a, b) => b.chg.h4 - a.chg.h4);
  if(liq.length >= 6){
    const f = c => `${c.sym.replace(/USDT$/, '')} ${fpc(c.chg.h4, 2)}`;
    lines.push(`4h najjači: ${liq.slice(0, 3).map(f).join(', ')}`);
    lines.push(`4h najslabiji: ${liq.slice(-3).reverse().map(f).join(', ')}`);
  }
  notify(2, `📋 Pregled ${label}`, lines.join('\n'), location.href.split('#')[0], 'DIG');
}

/* ====================== UI: alerti i podešavanja ====================== */
const AL_ITEMS = [
  ['movers', 'Moveri: promena veća od praga za izabrane TF-ove (2× prag je važan alert). Blizu praga skener pre slanja proveri tačnu Binance cenu od pre TF-a; ✓ u alertu = provereno.'],
  ['btc', 'BTC: promena prednosti (EWO 1h) i jak impuls'],
  ['news', 'Vesti: 30 min pre vremena koje upišeš'],
  ['digest', 'Pregled tržišta u zadato vreme'],
];
function renderAlertsUI(){
  $('#alItems').innerHTML = AL_ITEMS.map(([k, l]) => `<label class="chk"><input type="checkbox" data-al="${k}" ${S.al[k] ? 'checked' : ''}> <span>${esc(l)}</span></label>`).join('');
  $('#mvGrid').innerHTML = WINS.map(w => `<label class="mv"><input type="checkbox" data-mw="${w.k}" ${S.al.moverWins.includes(w.k) ? 'checked' : ''} ${['w1','mo1','y1'].includes(w.k) ? 'title="Samo isticanje, bez alerta na duže TF-ove"' : ''}><span>${w.l}</span><input type="number" step="0.5" min="0" data-thr="${w.k}" value="${S.thr[w.k]}" aria-label="Prag ${w.l} u procentima"><small>%</small></label>`).join('');
  $('#al-sound').checked = S.al.sound;
  $('#al-remoteMin').value = String(S.al.remoteMin);
  $('#tg-token').value = S.tg.token; $('#tg-chat').value = S.tg.chat;
  $('#ntfy-topic').value = S.ntfy.topic; renderNtfyInfo();
  $('#wa-phone').value = S.wa.phone; $('#wa-key').value = S.wa.key;
  $('#newsTimes').value = NEWS.times; $('#digestTimes').value = S.digestTimes;
  notifState();
}
function notifState(){
  const el = $('#notifState');
  if(APP){
    const st = appInfo().notif;
    el.textContent = st === 'granted' ? (S.al.notif ? 'Uključeno (Android obaveštenja).' : 'Dozvoljeno, isključeno.') : st === 'denied' ? 'Blokirano: Podešavanja telefona → Aplikacije → EW Skener → Obaveštenja.' : '';
    $('#notifBtn').textContent = S.al.notif && st === 'granted' ? 'Isključi obaveštenja' : 'Uključi obaveštenja';
    return;
  }
  if(!('Notification' in window)){ el.textContent = 'Ovaj browser ne podržava obaveštenja.'; return; }
  el.textContent = Notification.permission === 'granted' ? (S.al.notif ? 'Uključeno.' : 'Dozvoljeno, isključeno.') : Notification.permission === 'denied' ? (IS_GECKO ? 'Blokirano. IronFox po defaultu blokira obaveštenja sajtova: dozvoli ih za ovaj sajt u podešavanjima IronFox-a ili se osloni na ntfy.' : 'Blokirano u podešavanjima browsera.') : '';
  $('#notifBtn').textContent = S.al.notif && Notification.permission === 'granted' ? 'Isključi obaveštenja browsera' : 'Uključi obaveštenja browsera';
}
function bindAlertsUI(){
  $('#alItems').addEventListener('change', e => { const k = e.target.dataset.al; if(k){ S.al[k] = e.target.checked; saveS(); for(const c of COINS.values()) rankCoin(c); renderBest(true); } });
  $('#mvGrid').addEventListener('change', e => {
    const mw = e.target.dataset.mw, th = e.target.dataset.thr;
    if(mw){ const set = new Set(S.al.moverWins); e.target.checked ? set.add(mw) : set.delete(mw); S.al.moverWins = WINS.map(w => w.k).filter(k => set.has(k)); }
    if(th){ const v = parseFloat(e.target.value); if(v > 0) S.thr[th] = v; }
    saveS(); for(const c of COINS.values()) rankCoin(c); renderTable(); renderBest(true);
  });
  $('#al-sound').onchange = e => { S.al.sound = e.target.checked; saveS(); if(S.al.sound) beep(1); };
  $('#al-remoteMin').onchange = e => { S.al.remoteMin = +e.target.value; saveS(); };
  const bindTxt = (sel, fn) => $(sel).addEventListener('change', e => { fn(e.target.value.trim()); saveS(); });
  bindTxt('#tg-token', v => S.tg.token = v); bindTxt('#tg-chat', v => S.tg.chat = v);
  bindTxt('#ntfy-topic', v => { S.ntfy.topic = v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64); $('#ntfy-topic').value = S.ntfy.topic; renderNtfyInfo(); });
  bindTxt('#wa-phone', v => S.wa.phone = v.replace(/[^\d+]/g, '')); bindTxt('#wa-key', v => S.wa.key = v);
  $('#newsTimes').addEventListener('change', e => { NEWS = {date: todayKey(), times: e.target.value}; LS.set('news', NEWS); });
  bindTxt('#digestTimes', v => S.digestTimes = v);
  $('#ntfyGen').onclick = () => { S.ntfy.topic = 'ews-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join(''); $('#ntfy-topic').value = S.ntfy.topic; saveS(); renderNtfyInfo(); };
  $('#ntfyCopy').onclick = () => {
    const inp = $('#ntfy-topic'), done = () => { $('#ntfyCopy').textContent = 'Kopirano'; setTimeout(() => { $('#ntfyCopy').textContent = 'Kopiraj naziv'; }, 2000); };
    try{ navigator.clipboard.writeText(S.ntfy.topic).then(done, () => { inp.focus(); inp.select(); }); }catch(e){ inp.focus(); inp.select(); }
  };
  $('#notifBtn').onclick = async () => {
    if(APP){
      const st = appInfo().notif;
      if(S.al.notif && st === 'granted'){ S.al.notif = false; saveS(); return notifState(); }
      if(st === 'granted'){ S.al.notif = true; saveS(); notifState(); browserNotify({title: 'EW Skener', body: 'Obaveštenja su uključena.', lvl: 1, key: 'ON'}); return; }
      try{ APP.requestNotif(); }catch(e){}
      return;
    }
    if(!('Notification' in window)) return;
    if(S.al.notif && Notification.permission === 'granted'){ S.al.notif = false; saveS(); return notifState(); }
    const p = await Notification.requestPermission();
    S.al.notif = p === 'granted'; saveS(); notifState();
    if(S.al.notif) browserNotify({title: 'EW Skener', body: 'Obaveštenja su uključena.', lvl: 1});
  };
  $('#tgFind').onclick = async () => {
    const tok = ($('#tg-token').value || '').trim(); if(!tok){ $('#tgInfo').textContent = 'Prvo upiši token bota.'; return; }
    S.tg.token = tok; saveS();
    $('#tgInfo').textContent = 'Tražim…';
    try{
      const r = await fetch(`https://api.telegram.org/bot${encodeURIComponent(tok)}/getUpdates`);
      const j = await r.json();
      const m = (j.result || []).map(u => (u.message || u.channel_post || u.my_chat_member || {}).chat).filter(Boolean).pop();
      if(m){ S.tg.chat = String(m.id); $('#tg-chat').value = S.tg.chat; saveS(); $('#tgInfo').textContent = 'Chat ID je pronađen i sačuvan. Pošalji test.'; }
      else $('#tgInfo').textContent = 'Nema poruka. Pošalji botu bilo koju poruku u Telegramu, pa klikni ponovo.';
    }catch(e){
      $('#tgInfo').innerHTML = `Browser ne može da pročita odgovor Telegrama. Otvori <a href="https://api.telegram.org/bot${esc(encodeURIComponent(tok))}/getUpdates" target="_blank" rel="noopener">ovaj link</a> i prepiši broj iz "chat":{"id": …}.`;
    }
  };
  $('#testAl').onclick = () => notify(3, 'Test: EW Skener', 'Ako ovo vidiš na telefonu, alerti rade.', tvWeb('BTCUSDT', '15m'), 'TEST');
}
const SET_FIELDS = [
  {k:'minTurnover', l:'Likvidnost: min. promet 24h ($)', t:'num', step:5e6},
  {k:'minAgeDays', l:'Min. starost coina (dana)', t:'num', step:1},
  {k:'oiThr', l:'OI raste / pada: promena OI 4h (%)', t:'num', step:0.5},
  {k:'fundingExt', l:'Ekstreman funding (% / 8h)', t:'num', step:0.005},
  {k:'balance', l:'Početno stanje računa (USDT)', t:'num', step:100},
  {k:'riskPct', l:'R = % početnog stanja', t:'num', step:0.1},
  {k:'feesPct', l:'Provizije ulaz + izlaz (%)', t:'num', step:0.005},
  {k:'minStopPct', l:'Najmanji stop (%)', t:'num', step:0.05},
  {k:'live', l:'Cene uživo (Binance WebSocket)', t:'sel', opts:[['focus','coinovi na ekranu, na 2 s (preporuka)'],['all','svi coinovi, na 1 s (do 160 MB na sat)'],['off','isključeno']]},
  {k:'pollSec', l:'Osvežavanje svih cena (REST)', t:'sel', opts:[[3,'svake 3 s'],[5,'svakih 5 s'],[10,'svakih 10 s'],[30,'svakih 30 s'],[60,'svakog minuta']]},
  {k:'bgRun', l: APP ? 'Radi u pozadini i kad je ekran ugašen (stalno obaveštenje, troši bateriju)' : 'Radi i kad je kartica u pozadini (za alerte na računaru)', t:'chk'},
  {k:'keepScreen', l:'Ekran se ne gasi dok je skener otvoren', t:'chk', app:true},
  {k:'ewMax', l:'Setupi se traže na', t:'sel', opts:[[0,'svim likvidnim coinovima'],[120,'120 najprometnijih likvidnih'],[60,'60 najprometnijih likvidnih (slab telefon)']]},
  {k:'ewAll', l:'Setupi i za nelikvidne coinove (mnogo više zahteva)', t:'chk'},
  {k:'exclude', l:'Isključi coinove (zarezom)', t:'text'},
  {k:'tvMode', l:'TradingView otvara', t:'sel', opts:[['app','aplikaciju'],['web','browser']]},
  {k:'theme', l:'Tema', t:'sel', opts:[['auto','auto'],['light','svetla'],['dark','tamna']]},
  {k:'apiBase', l:'API adresa (prazno = auto)', t:'text'},
];
const TF_EW = ['5m', '15m', '30m', '1h', '2h', '4h'];
function renderSettings(){
  $('#ewTfs').innerHTML = TF_EW.map(t => `<button class="chip" data-tf="${t}" aria-pressed="${S.ewTfs.includes(t)}">${t}</button>`).join('');
  $('#ewTfInfo').textContent = 'Struktura → podtalasi: ' + S.ewTfs.map(t => `${t} → ${TF[t].low}`).join(' · ') + '. Do 3 TF-a.';
  $('#settings').innerHTML = SET_FIELDS.filter(f => !f.app || APP).map(f => {
    const id = 'set-' + f.k, v = S[f.k];
    if(f.t === 'chk') return `<label class="chk wide"><input type="checkbox" id="${id}" data-k="${f.k}" ${v ? 'checked' : ''}> <span>${esc(f.l)}</span></label>`;
    if(f.t === 'sel') return `<label>${esc(f.l)}<select id="${id}" data-k="${f.k}">${f.opts.map(([ov, ol]) => `<option value="${ov}" ${String(v) === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select></label>`;
    return `<label>${esc(f.l)}<input id="${id}" data-k="${f.k}" type="${f.t === 'num' ? 'number' : 'text'}" ${f.step ? `step="${f.step}"` : ''} value="${esc(v)}"></label>`;
  }).join('');
  applyTheme();
}
function bindSettings(){
  $('#settings').addEventListener('change', e => {
    const k = e.target.dataset.k; if(!k) return;
    const f = SET_FIELDS.find(x => x.k === k);
    S[k] = f.t === 'chk' ? e.target.checked : f.t === 'num' ? (parseFloat(e.target.value) || 0) : f.t === 'sel' && typeof DEF[k] === 'number' ? +e.target.value : e.target.value.trim();
    saveS();
    if(k === 'theme') applyTheme();
    if(k === 'pollSec') pollLoop();
    if(k === 'live'){ wsSync(); renderStatus(); }
    if(k === 'bgRun' || k === 'keepScreen'){ appSync(); wsSync(); }
    if(k === 'apiBase') detectApi();
    if(k === 'tvMode'){ ROWS.forEach(tr => { tr._init = false; }); renderTable(); renderBest(true); }
    if(k === 'ewAll' && !ewBusy) ewCycle();
  });
  $('#ewTfs').addEventListener('click', e => {
    const tf = e.target.closest('[data-tf]'); if(!tf) return;
    const t = tf.dataset.tf;
    if(S.ewTfs.includes(t)){ if(S.ewTfs.length === 1) return; S.ewTfs = S.ewTfs.filter(x => x !== t); }
    else { if(S.ewTfs.length >= 3) return; S.ewTfs = TF_EW.filter(x => x === t || S.ewTfs.includes(x)); }
    saveS(); renderSettings(); if(!ewBusy) ewCycle();
  });
  $('#resetSettings').onclick = () => { const keep = {tg: S.tg, ntfy: S.ntfy, wa: S.wa, sv: S.sv}; S = merge(DEF, keep); saveS(); renderSettings(); renderAlertsUI(); renderTable(); appSync(); wsSync(); };
}
function applyTheme(){
  if(S.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', S.theme);
}
function bindTable(){
  $('#thead').addEventListener('click', e => {
    const th = e.target.closest('th'); if(!th) return;
    const k = th.dataset.k;
    if(TS.k === k) TS.dir = -TS.dir; else { TS.k = k; TS.dir = k === 'sym' ? 1 : -1; }
    LS.set('tsort', TS); renderTable();
  });
  $('#filters').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if(!b) return; TS.f = b.dataset.f; TS.n = 80; LS.set('tsort', TS); renderTable(); });
  let qt = null;
  $('#q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(renderTable, 150); });
  $('#more').onclick = () => { TS.n += 80; renderTable(); };
  $('#tbody').addEventListener('click', e => {
    const b = e.target.closest('.sigbtn'); if(!b) return;
    const sym = b.closest('tr').dataset.sym;
    OPEN_ROWS.has(sym) ? OPEN_ROWS.delete(sym) : OPEN_ROWS.add(sym);
    touchAt = Date.now(); renderTable();
  });
  for(const ev of ['scroll', 'touchstart', 'pointerdown']) $('#twrap').addEventListener(ev, () => { touchAt = Date.now(); }, {passive: true});
  $('#best').addEventListener('toggle', e => { const d = e.target; if(d.matches && d.matches('details.bd')){ d.open ? OPEN_CARDS.add(d.dataset.id) : OPEN_CARDS.delete(d.dataset.id); } }, true);
}

/* ====================== petlje ====================== */
let pollTimer = null, pausedHidden = false, pollDue = 0;
function pollAt(ms){ clearTimeout(pollTimer); pollDue = Date.now() + ms; pollTimer = setTimeout(pollLoop, ms); }
async function pollLoop(){
  clearTimeout(pollTimer); pollDue = 0;
  if(pausedHidden) return;
  if(cooling()){                                                     // ništa ne šalji dok traje pauza
    showErr(new FatalErr(coolMsg())); renderStatus();
    pollAt(coolUntil - Date.now() + 2000);
    return;
  }
  try{
    const gap = await pollTickers(), now = Date.now(), quiet = e => { if(e instanceof FatalErr) showErr(e); };
    if(now - statAt > (document.hidden ? 5*60e3 : 60e3)) statUpdate().catch(quiet);  // promet i 24h otvaranje
    if(now - fundAt > 5*60e3) fundUpdate().catch(quiet);
    if(now - clockAt > 5*60e3) clockSync(1).catch(quiet);
    if(!SAFE && !ewBusy && (!ewAt || now - ewAt > 16*60e3)) ewCycle();              // nadoknadi propušten ciklus
    if(gap > 150e3 && seedDone){ moverArmed = false; seedAll().catch(showErr); }      // rupa u praćenju: nova istorija
    else if(!seedDone && !seedRun && polls % 30 === 0) seedAll().catch(showErr);     // prethodni pokušaj nije uspeo
    for(const c of COINS.values()){ liveUpdate(c); rankCoin(c); }
    moverAlerts(); newsAlerts(); digestCheck();
    if(!document.hidden){ updateTable(); renderBest(); renderBtc(); }
    wsSync();
    clearErr();
  }catch(e){ showErr(e); }
  renderStatus();
  const sec = S.live === 'all' && WS.ok ? Math.max(30, S.pollSec) : S.pollSec;   // svi coinovi na WS-u: REST samo za proveru
  pollAt((document.hidden ? Math.max(30, sec) : sec)*1000);
}
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ if(!S.bgRun){ pausedHidden = true; clearTimeout(pollTimer); renderStatus(); } }
  else {
    if(pausedHidden){ pausedHidden = false; pollLoop(); }
    else if(lastPoll){ updateTable(); renderBest(true); renderBtc(); }
    if(Date.now() >= ewNextAt && !ewBusy) ewCycle();
  }
  wsSync();
});

/* ====================== Android aplikacija ====================== */
let appNotif = null;                                                 // poslednje stanje dozvole koje je javila aplikacija
window.EWS_APP_CB = (what, val) => {                                  // poziva aplikacija (MainActivity)
  if(what === 'notif'){                                              // uključi samo kad je dozvola upravo data, inače poštuj izbor u skeneru
    if(val === 'granted' && appNotif !== null && appNotif !== 'granted' && !S.al.notif){ S.al.notif = true; saveS(); }
    appNotif = val; notifState();
  }
  else if(what === 'bg'){ S.bgRun = !!val; saveS(); renderSettings(); wsSync(); }
  else if(what === 'tick'){                                         // telefon u pozadini uspori tajmere stranice
    if(pollDue && !pausedHidden && Date.now() > pollDue + 4000) pollLoop();
    if(oiAt && !oiBusy && !pausedHidden && Date.now() - oiAt > 6*60e3) oiLoop();
  }
};
function appSync(){
  if(!APP) return;
  try{ APP.setBackground(!!S.bgRun); }catch(e){}
  try{ APP.keepScreenOn(!!S.keepScreen); }catch(e){}
}
function bindApk(){
  const web = $('#apkWeb'), box = $('#apkApp'); if(!web || !box) return;
  if(!APP){ web.hidden = false; box.hidden = true; return; }
  web.hidden = true; box.hidden = false;
  const inf = appInfo();
  box.textContent = `Koristiš Android aplikaciju${inf.v ? ' ' + inf.v : ''}. Skener u njoj se ažurira sam.`;
  fetch('apk.json', {cache: 'no-store'}).then(r => r.ok ? r.json() : null).then(j => {
    if(j && +j.code > (+inf.code || 0)) box.innerHTML = `${esc(box.textContent)} <a class="btn" href="${esc(new URL(j.url || 'ew-skener.apk', location.href).href)}">Preuzmi novu aplikaciju ${esc(j.v || '')}</a>`;
  }).catch(() => {});
}

/* ====================== nova verzija skenera ====================== */
/* Aplikacija i kartica drže skener otvoren danima, pa se na 10 min (i kad se skener vrati na ekran) proverava da li je
   na sajtu novija verzija. Učitava se sama čim skener nije na ekranu; dok je na ekranu, nudi se dugme. */
let updVer = 0, updAt = 0;
async function updCheck(){
  if(!APP_VER || !/^https?:$/.test(location.protocol)) return;
  updAt = Date.now();
  let v = 0;
  try{
    const r = await fetch('ew-skener.html?nc=' + Date.now(), {cache: 'no-store'});
    if(!r.ok) return;
    const m = (await r.text()).match(/js\/app\.js\?v=(\d+)/); v = m ? +m[1] : 0;
  }catch(e){ return; }
  if(!(v > APP_VER)) return;
  updVer = v;
  const bar = $('#updBar');
  if(bar){ bar.hidden = false; $('#updTxt').textContent = `Stigla je nova verzija skenera (v${v}). Učitaće se sama čim skener ne bude na ekranu.`; }
  if(document.hidden) updApply(false);
}
function updApply(force){
  if(!(updVer > APP_VER)) return;
  const last = LS.get('upd', null);
  if(!force && last && last.v === updVer && Date.now() - last.t < 30*60e3) return;   // već pokušano: ne vrti se u krug
  LS.set('upd', {v: updVer, t: Date.now()});
  try{ if(window.EWS_OK) window.EWS_OK(); }catch(e){}                // ovo nije pad pri učitavanju
  const u = new URL(location.href); u.searchParams.set('u', String(updVer));
  location.replace(u.href);
}
function bindUpd(){
  const tag = $('#verTag'); if(tag && APP_VER) tag.textContent = 'Binance · v' + APP_VER;
  const go = $('#updGo'); if(go) go.onclick = () => updApply(true);
  document.addEventListener('visibilitychange', () => {
    if(document.hidden){ if(updVer > APP_VER) updApply(false); }
    else if(Date.now() - updAt > 60e3) updCheck();
  });
  setTimeout(updCheck, 90e3);
  setInterval(updCheck, 10*60e3);
}

/* ====================== prenos podešavanja u drugi browser (npr. IronFox) ====================== */
const IRONFOX_PKG = 'org.ironfoxoss.ironfox';
function exportCode(){
  return 'EWS1.' + btoa(unescape(encodeURIComponent(JSON.stringify({v: 1, at: Date.now(), settings: S, news: NEWS}))));
}
function importCode(code){
  const m = String(code || '').replace(/\s+/g, '').match(/EWS1\.([A-Za-z0-9+/=]+)/);
  if(!m) throw new Error('To nije kod skenera: kod počinje sa EWS1.');
  let d = null; try{ d = JSON.parse(decodeURIComponent(escape(atob(m[1])))); }catch(e){}
  if(!d || d.v !== 1 || !d.settings || typeof d.settings !== 'object') throw new Error('Kod je oštećen. Kopiraj ga ponovo, ceo.');
  S = merge(DEF, d.settings); saveS();
  if(d.news && d.news.date === todayKey()){ NEWS = {date: d.news.date, times: String(d.news.times || '')}; LS.set('news', NEWS); }
  LS.set('importAsked', 1);
  return `Uvezeno: Telegram ${S.tg.token && S.tg.chat ? '✓' : '—'}, ntfy ${S.ntfy.topic ? '✓ (' + S.ntfy.topic + ')' : '—'}, WhatsApp ${S.wa.key ? '✓' : '—'}. Zatvori skener u starom browseru, inače alerti stižu duplo.`;
}
function ironfoxUrl(){
  const path = location.pathname.replace(/[^/]*$/, '') + 'ew-skener.html';
  return `intent://${location.host}${path}#Intent;scheme=${location.protocol.replace(':', '')};package=${IRONFOX_PKG};S.browser_fallback_url=${encodeURIComponent('https://ironfoxoss.org/download/')};end`;
}
function copyText(txt, ta){                                         // clipboard, a ako ne može: označi tekst za ručno kopiranje
  const manual = () => { if(!ta) return false; ta.value = txt; ta.focus(); ta.select(); try{ return document.execCommand('copy'); }catch(e){ return false; } };
  try{ if(navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(txt).then(() => true, () => manual()); }catch(e){}
  return Promise.resolve(manual());
}
function bindXfer(){
  const msg = t => { $('#xferMsg').textContent = t; };
  $('#xferIron').hidden = !(IS_ANDROID && !IS_GECKO && !APP);
  $('#xferCopy').onclick = () => copyText(exportCode(), $('#xferIn')).then(ok => msg(ok ? 'Kod je kopiran. U drugom browseru ga nalepi u traku na vrhu skenera ili ovde u Podešavanjima.' : 'Kopiranje nije uspelo: kod je u polju ispod, označi ga i kopiraj ručno.'));
  $('#xferIron').onclick = () => copyText(exportCode(), $('#xferIn')).then(ok => {
    if(!ok){ msg('Kopiranje nije uspelo: kod je u polju ispod, kopiraj ga ručno pa dodirni dugme ponovo.'); return; }
    msg('Kod je kopiran. Otvaram IronFox: tamo ga nalepi u traku na vrhu skenera.');
    setTimeout(() => { location.href = ironfoxUrl(); }, 400);
  });
  $('#xferImport').onclick = () => { try{ msg(importCode($('#xferIn').value) + ' Učitavam ponovo…'); setTimeout(() => location.reload(), 2500); }catch(e){ msg(e.message); } };
  if(FRESH && !LS.get('importAsked', 0) && !SAFE){
    const bar = $('#importBar'), m2 = t => { $('#importMsg').textContent = t; };
    bar.hidden = false;
    $('#importGo').onclick = () => { try{ m2(importCode($('#importIn').value) + ' Učitavam ponovo…'); setTimeout(() => location.reload(), 2500); }catch(e){ m2(e.message); } };
    $('#importNo').onclick = () => { LS.set('importAsked', 1); bar.hidden = true; };
  }
}
function initSafe(){
  if(!SAFE) return;
  $('#safeBar').hidden = false; $('#bestSec').hidden = true; $('#refreshBtn').hidden = true;
  $('#safeTxt').textContent = window.EWS_SAFE_WHY === 'auto'
    ? 'Bezbedni režim: skener se dva puta zaredom ugasio dok se učitavao, pa sada radi samo tabela cena i alerti za pomeranja, bez setupa.'
    : 'Bezbedni režim: radi samo tabela cena i alerti za pomeranja, bez setupa.';
  $('#safeExit').onclick = () => {
    if(window.EWS_SAFE_WHY === 'auto' && (S.ewAll || !(S.ewMax > 0) || S.ewMax > 60)){ S.ewAll = false; S.ewMax = 60; saveS(); }   // sledeći pokušaj lakši
    try{ localStorage.removeItem('ews6.safeMode'); localStorage.setItem('ews6.boot', JSON.stringify({n: 0, t: Date.now(), ok: true})); }catch(e){}
    location.href = location.pathname;
  };
}
function init(){
  window.EWS_STARTED = true;
  initSafe();
  renderSettings(); renderAlertsUI(); renderAlog(); bindAlertsUI(); bindSettings(); bindTable(); buildHead(); bindXfer(); bindApk(); bindUpd();
  initSW(); appSync();
  $('#refreshBtn').onclick = () => { if(SAFE) return; if(cooling()){ showErr(new FatalErr(coolMsg())); return; } if(!ewBusy) ewCycle(true); };
  setInterval(() => { if((!document.hidden || S.bgRun) && !cooling()){ if(!refsRun && seedDone && (!refsAt || srvNow() - refsAt > REF_TTL)) refsAll().catch(showErr); if(instAt && Date.now() - instAt > 6*3600e3) loadInstruments().catch(() => {}); } }, 10*60e3);
  setInterval(renderStatus, 5000);
  start();
}
async function start(){
  if(cooling()){                                                     // pauza iz prethodnog otvaranja još traje
    showErr(new FatalErr(coolMsg())); renderStatus();
    setTimeout(start, coolUntil - Date.now() + 3000);
    return;
  }
  await detectApi();
  try{
    $('#liveTxt').textContent = 'Učitavam ugovore…';
    await clockSync(1);                                              // Binance vreme (prvo merenje; još dva posle)
    await loadInstruments();
    await pollTickers();
    await statUpdate();                                              // promet za Likvidnost i 24h otvaranje za 1D
    clearErr();
    const fresh = loadRefsCache();
    for(const c of COINS.values()){ computeChanges(c); rankCoin(c); }
    renderTable(); renderStatus(); wsSync();
    pollAt(S.pollSec*1000);
    clockSync(2).catch(() => {});
    fundUpdate().catch(e => { if(e instanceof FatalErr) showErr(e); });
    if(SAFE){ moverArm(); return; }                                  // bezbedni režim: samo cene
    ewCycle(true);
    seedAll().catch(showErr);
    if(!fresh) refsAll().catch(showErr);
    setTimeout(oiLoop, 2000);
    setTimeout(secLoop, 30e3);
    setTimeout(focusLoop, 90e3);
  }catch(e){
    showErr(e); renderStatus();
    setTimeout(start, cooling() ? coolUntil - Date.now() + 3000 : 30e3);   // ponovni pokušaj posle pauze
  }
}
init();
