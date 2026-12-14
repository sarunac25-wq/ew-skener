'use strict';
/* =========================================================================
   EW Skener v6: svi Bybit USDT.P coinovi uživo, promene po TF-u,
   setupi (glavni: 5W short), rangiranje i alerti.
   ========================================================================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LS = {
  get(k, d){ try{ const v = localStorage.getItem('ews6.'+k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('ews6.'+k, JSON.stringify(v)); }catch(e){} }
};
const SAFE = !!window.EWS_SAFE;                                     // bezbedni režim: samo cene (vidi čuvar u ew-skener.html)
const UA = navigator.userAgent, IS_ANDROID = /Android/i.test(UA), IS_MOBILE = /Android|iPhone|iPad|Mobile/i.test(UA);
const IS_GECKO = /Firefox\/\d+/.test(UA);                             // Firefox, IronFox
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
  pollSec: IS_MOBILE ? 10 : 5, bgRun: !IS_MOBILE, ewMax: 0,
  apiBase: '', tvMode: IS_ANDROID ? 'app' : 'web', exclude: '', theme: 'auto',
  al: {sound: true, notif: false, trigger: true, s1A: true, s1B: true, s1long: true, s23: true, invalid: true,
       movers: true, btc: true, news: true, digest: true, moverWins: ['m5','m15','h1','h2','h4','d1'], remoteMin: 1},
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
let NEWS = LS.get('news', {date: '', times: ''});
if(NEWS.date !== todayKey()) NEWS = {date: todayKey(), times: ''};

/* ====================== Bybit API ====================== */
let API = 'https://api.bybit.com';
const NET = {req: 0, err: 0};
const P_TICK = 0, P_FOCUS = 1, P_EW = 2, P_OI = 3, P_SEED = 4, P_REFS = 5;
const buckets = [[], [], [], [], [], []];
let active = 0; const MAXC = 6;
class FatalErr extends Error {}
/* Pauza: kad Bybit blokira (403) ili mreža ne odgovara, SVI zahtevi staju dok pauza traje.
   Pauza se pamti i posle osvežavanja stranice, da novi nalet ne produži blokadu. */
let COOL_403 = 11*60e3;
let coolUntil = +LS.get('coolUntil', 0) || 0, coolWhy = LS.get('coolWhy', ''), netFails = 0;
const cooling = () => Date.now() < coolUntil;
const coolMsg = () => `${coolWhy} Skener sam nastavlja u ${hhmm(coolUntil)}.`;
function coolDown(ms, why){
  coolUntil = Math.max(coolUntil, Date.now() + ms); coolWhy = why;
  LS.set('coolUntil', coolUntil); LS.set('coolWhy', coolWhy);
  for(const b of buckets) while(b.length) b.shift().rej(new FatalErr(coolMsg()));
}
function api(path, params, prio = P_EW){
  if(cooling()) return Promise.reject(new FatalErr(coolMsg()));
  return new Promise((res, rej) => { buckets[prio].push({path, params, res, rej}); pump(); });
}
// Bybit dozvoljava 600 zahteva u 5 s po IP adresi (posle toga blokada 10 min). Na mobilnoj mreži
// istu javnu IP adresu deli mnogo korisnika, pa je ovde granica 250.
const RL_WIN = 5000, RL_MAX = 250, rlTimes = [];
let rlTimer = null;
function pump(){
  if(cooling()){ for(const b of buckets) while(b.length) b.shift().rej(new FatalErr(coolMsg())); return; }
  while(active < MAXC){
    const b = buckets.find(x => x.length); if(!b) return;
    const now = Date.now();
    while(rlTimes.length && now - rlTimes[0] > RL_WIN) rlTimes.shift();
    if(rlTimes.length >= RL_MAX){
      if(!rlTimer) rlTimer = setTimeout(() => { rlTimer = null; pump(); }, RL_WIN - (now - rlTimes[0]) + 20);
      return;
    }
    rlTimes.push(now);
    const j = b.shift(); active++;
    apiRaw(j.path, j.params).then(j.res, j.rej).finally(() => { active--; pump(); });
  }
}
async function apiRaw(path, params){
  const url = API + path + '?' + new URLSearchParams(params);
  for(let a = 0; ; a++){
    if(cooling()) throw new FatalErr(coolMsg());
    let r; NET.req++;
    try{ r = await fetch(url, {cache: 'no-store'}); }
    catch(e){
      if(a < 2){ await sleep(1500*(a+1)); continue; }
      NET.err++;
      if(!cooling()){                                                  // 30 s, 1 min, 2 min… najviše 10 min
        netFails++;
        coolDown(Math.min(10*60e3, 30e3*2**(netFails-1)), location.protocol === 'file:'
          ? 'Nema odgovora od Bybita: proveri internet ili pokreni serve.py.'
          : 'Nema odgovora od Bybita: proveri internet i isključi VPN. Ako se stalno ponavlja: Cloudflare Worker iz README-a i Podešavanja → API adresa.');
      }
      throw new FatalErr(coolMsg());
    }
    if(r.status === 403){
      NET.err++;
      if(!cooling()) coolDown(COOL_403, 'Bybit je privremeno blokirao zahteve sa ove IP adrese (403): previše zahteva ili VPN u zemlji koju Bybit blokira. Ne osvežavaj stranicu dok traje pauza.');
      throw new FatalErr(coolMsg());
    }
    netFails = 0;
    if(r.status === 429 || r.status >= 500){ if(a < 4){ await sleep(1200*(a+1)); continue; } NET.err++; throw new Error('Bybit HTTP ' + r.status); }
    const j = await r.json();
    if(j.retCode === 0) return j.result;
    if(j.retCode === 10006 && a < 4){ await sleep(1500*(a+1)); continue; }
    NET.err++; throw new Error('Bybit ' + j.retCode + ': ' + j.retMsg);
  }
}
async function klines(sym, iv, limit, prio){
  const r = await api('/v5/market/kline', {category:'linear', symbol:sym, interval:iv, limit}, prio);
  return (r.list || []).map(x => ({t:+x[0], o:+x[1], h:+x[2], l:+x[3], c:+x[4], v:+x[5]})).reverse();
}
async function detectApi(){
  API = 'https://api.bybit.com';
  if(S.apiBase) API = S.apiBase.replace(/\/$/, '');
  else if(/^https?:$/.test(location.protocol) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
    try{ const r = await fetch('bybit/v5/market/time', {cache:'no-store'}); if(r.ok){ const j = await r.json(); if(j && j.retCode === 0) API = 'bybit'; } }catch(e){}
  }
}

/* ====================== coinovi, istorija cena i promene ====================== */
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
  priceAt(target, maxGap){
    if(!this.len) return null;
    const T = k => this.t[(this.s + k) % this.n];
    if(T(0) > target) return null;
    let lo = 0, hi = this.len - 1;
    while(lo < hi){ const mid = (lo + hi + 1) >> 1; if(T(mid) <= target) lo = mid; else hi = mid - 1; }
    if(target - T(lo) > maxGap) return null;
    return this.p[(this.s + lo) % this.n];
  }
}
const COINS = new Map();
let INST = new Map(), instAt = 0;
function newCoin(sym, ins){
  return {sym, ins, ageD: (Date.now() - +ins.launchTime)/864e5, delist: +ins.deliveryTime > 0, ring: new Ring(1300), lastPush: 0,
          chg: {}, refs: null, k: {}, low: {}, ind: {}, setups: [], prio: 0, setupPrio: 0, best: null, seeded: false};
}
async function loadInstruments(){
  const all = []; let cursor = '';
  for(let g = 0; g < 10; g++){
    const p = {category:'linear', limit:1000}; if(cursor) p.cursor = cursor;
    const r = await api('/v5/market/instruments-info', p, P_TICK);
    all.push(...(r.list || [])); cursor = r.nextPageCursor; if(!cursor) break;
  }
  INST = new Map(all.filter(x => x.contractType === 'LinearPerpetual' && x.quoteCoin === 'USDT' && x.status === 'Trading').map(x => [x.symbol, x]));
  instAt = Date.now();
  for(const [sym, c] of COINS) if(!INST.has(sym)) COINS.delete(sym);       // skinut sa liste
}
let lastPoll = 0, polls = 0;
async function pollTickers(){
  const r = await api('/v5/market/tickers', {category:'linear'}, P_TICK);
  const t = Date.now(), gap = lastPoll ? t - lastPoll : 0;
  const excl = new Set(symList(S.exclude));
  for(const x of r.list || []){
    const ins = INST.get(x.symbol); if(!ins) continue;
    let c = COINS.get(x.symbol); if(!c){ c = newCoin(x.symbol, ins); COINS.set(x.symbol, c); }
    const p = +x.lastPrice; if(!(p > 0)) continue;
    c.prevPrice = c.price ?? p; c.price = p;
    c.ch24 = +x.price24hPcnt*100; c.p1h = +x.prevPrice1h || null;
    c.oiv = +x.openInterestValue; c.oi = +x.openInterest; c.turn = +x.turnover24h;
    const iv = +ins.fundingInterval || 480; c.f8 = (+x.fundingRate)*(480/iv)*100;
    c.excl = excl.has(c.sym);
    c.liquid = c.turn >= S.minTurnover && c.ageD >= S.minAgeDays && !c.delist && !c.excl;
    if(t - c.lastPush >= 20000){ c.ring.push(t, p); c.lastPush = t; }
    computeChanges(c, t);
  }
  lastPoll = t; polls++;
  return gap;
}
function computeChanges(c, t){
  const p = c.price, ch = c.chg, r = c.ring;
  if(!(p > 0)) return;
  const rel = ref => ref > 0 ? (p/ref - 1)*100 : null;
  ch.m5 = rel(r.priceAt(t - 5*60e3, 150e3));
  ch.m15 = rel(r.priceAt(t - 15*60e3, 300e3));
  ch.h1 = c.p1h > 0 ? rel(c.p1h) : rel(r.priceAt(t - 3600e3, 600e3));
  ch.h2 = rel(r.priceAt(t - 2*3600e3, 600e3));
  ch.h4 = rel(r.priceAt(t - 4*3600e3, 900e3));
  ch.d1 = isFinite(c.ch24) ? c.ch24 : null;
  if(c.refs){ ch.w1 = rel(c.refs.w1); ch.mo1 = rel(c.refs.mo1); ch.y1 = rel(c.refs.y1); }
  c.trueOI = c.oi4 != null && ch.h4 != null ? c.oi4 - ch.h4 : null;
}

/* 1m istorija za 5m, 15m, 2h i 4h (posle toga se dopunjuje iz živih cena) */
let seedDone = false, seedProg = 0, seedRun = null;
function seedAll(){
  if(SAFE) return Promise.resolve();
  if(seedRun) return seedRun;
  seedDone = false; seedProg = 0;
  const list = [...COINS.values()];
  let done = 0;
  seedRun = Promise.all(list.map(async c => {
    try{
      const m1 = c.liquid, k = await klines(c.sym, m1 ? '1' : '5', m1 ? 241 : 49, P_SEED);   // nelikvidni: manji paket
      const now = Date.now(), pts = [], len = m1 ? 59000 : 299000;
      for(const b of k){ pts.push([b.t, b.o]); pts.push([Math.min(b.t + len, now - 1000), b.c]); }
      const tail = c.ring.since(pts.length ? pts[pts.length-1][0] : 0);
      c.ring.clear(); for(const [t, p] of pts) c.ring.push(t, p); for(const [t, p] of tail) c.ring.push(t, p);
      c.seeded = true; computeChanges(c, Date.now());
    }catch(e){ if(e instanceof FatalErr) throw e; }
    done++; seedProg = done/list.length;
  })).then(() => { seedDone = true; moverArm(); renderStatus(); }).finally(() => { seedRun = null; });
  return seedRun;
}

/* 1W, 1M i 1Y: referentne cene iz dnevnih i nedeljnih sveća (keš 3 h) */
const REF_TTL = 3*3600e3;
let refsAt = 0, refsProg = 0, refsRun = null;
function refAt(k, target, period){
  if(!k.length || k[0].t > target) return null;
  for(let i = k.length - 1; i >= 0; i--) if(k[i].t <= target){
    const b = k[i], f = Math.min(1, Math.max(0, (target - b.t)/period)), end = i + 1 < k.length ? k[i+1].o : b.c;
    return b.o + (end - b.o)*f;
  }
  return null;
}
function loadRefsCache(){
  const c = LS.get('refs', null);
  if(!c || Date.now() - c.at > REF_TTL) return false;
  for(const [sym, v] of Object.entries(c.d || {})){ const coin = COINS.get(sym); if(coin) coin.refs = {w1: v[0], mo1: v[1], y1: v[2], at: c.at}; }
  refsAt = c.at;
  return true;
}
function refsAll(){
  if(SAFE) return Promise.resolve();
  if(refsRun) return refsRun;
  const list = [...COINS.values()], at = Date.now();
  let done = 0; refsProg = 0;
  refsRun = Promise.all(list.map(async c => {
    try{
      const [kd, kw] = await Promise.all([klines(c.sym, 'D', 32, P_REFS), klines(c.sym, 'W', 54, P_REFS)]);
      c.refs = {w1: refAt(kd, at - 7*864e5, 864e5), mo1: refAt(kd, at - 30*864e5, 864e5), y1: refAt(kw, at - 365*864e5, 7*864e5), at};
      computeChanges(c, Date.now());
    }catch(e){ if(e instanceof FatalErr) throw e; }
    done++; refsProg = done/list.length;
  })).then(() => {
    refsAt = at;
    const d = {}; for(const c of COINS.values()) if(c.refs) d[c.sym] = [c.refs.w1, c.refs.mo1, c.refs.y1];
    LS.set('refs', {at, d});
  }).finally(() => { refsRun = null; renderStatus(); });
  return refsRun;
}

/* OI 4h za likvidne coinove (tri filtera: Likvidnost, OI raste, OI pada) */
async function oiUpdate(list){
  const t4 = Date.now() - 4*3600e3;
  await Promise.all(list.map(async c => {
    try{
      const r = await api('/v5/market/open-interest', {category:'linear', symbol:c.sym, intervalTime:'1h', limit:6}, P_OI);
      const ol = r.list || [];
      if(ol.length){ const o = ol.reduce((a,b) => Math.abs(+b.timestamp - t4) < Math.abs(+a.timestamp - t4) ? b : a); if(+o.openInterest > 0) c.oi4 = (c.oi / +o.openInterest - 1)*100; }
      computeChanges(c, Date.now());
    }catch(e){ if(e instanceof FatalErr) throw e; }
  }));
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
  if(cache && Date.now() - cache.at < Math.max(10*60e3, lowMs) && cache.k.length > 300){
    if(c.price) formUpdate(cache.k, c.price);
    return cache.k;
  }
  const k = await klines(c.sym, TF[low].iv, 1000, P_EW);
  c.low[low] = {k, at: Date.now()};
  return k;
}
async function btcUpdate(){
  const [k4, k1] = await Promise.all([klines('BTCUSDT', '240', 300, P_EW), klines('BTCUSDT', '60', 300, P_EW)]);
  if(k1.length > 60 && k4.length > 60){ const prev = CTX.btc; CTX.btc = btcContext(k4, k1); alertBtc(prev, CTX.btc); }
}
async function ewCoin(c, force){
  const out = [];
  for(const tf of S.ewTfs){
    const T = TF[tf], ms = T.min*60e3;
    let k = c.k[tf];
    if(force || !k || k.length < 80 || Date.now() >= k[k.length-1].t + ms){ k = await klines(c.sym, T.iv, 300, P_EW); c.k[tf] = k; }
    else if(c.price) formUpdate(k, c.price);
    if(!k || k.length < 80) continue;
    const r = analyzeTF(k);
    const need = r.cands.filter(x => x.phase === 'A' || x.setup === 1);
    let lc = null, lat = null;
    if(need.length){
      lc = await lowerK(c, tf);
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
  if(!(c.setupPrio > 0)){ c.low = {}; c.ind = {}; }                    // memorija: čuva se samo za coinove sa setupom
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
    const oiP = oiUpdate(list);
    let done = 0, next = 0;
    const worker = async () => {                                     // nekoliko coinova odjednom: memorija ostaje mala
      while(next < list.length){
        const c = list[next++];
        try{ await ewCoin(c, force); }catch(e){ if(e instanceof FatalErr) throw e; }
        done++; ewProg = done/list.length; if(done % 10 === 0) renderStatus();
      }
    };
    await Promise.all(Array.from({length: Math.min(EW_POOL, list.length)}, worker));
    await oiP;
    ewAt = Date.now();
    for(const c of COINS.values()) rankCoin(c);
    renderBest(true); renderTable(); setupAlerts(); renderBtc();
    clearErr();
  }catch(e){ showErr(e); }
  finally{ ewBusy = false; scheduleEW(); renderStatus(); }
}
function scheduleEW(){
  clearTimeout(ewTimer);
  const minTf = Math.min(...S.ewTfs.map(t => TF[t].min)), ms = minTf*60e3, now = Date.now();
  ewNextAt = Math.floor(now/ms)*ms + ms + 20e3;                     // 20 s posle zatvaranja sveće
  ewTimer = setTimeout(() => { if(!document.hidden || S.bgRun) ewCycle(); }, ewNextAt - now);
}

/* Fokus: setupi 5W posle vrha proveravaju se svakog minuta (okidač, potvrda, poništenje) */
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
          const fresh = await klines(c.sym, TF[low].iv, 200, P_FOCUS);
          const cache = c.low[low], merged = mergeK(cache && cache.k, fresh);
          c.low[low] = {k: merged, at: cache ? cache.at : Date.now()};
          x.live = s1Live(x, c.k[x.tf], merged, atr(merged, 14), lowMin, c.price);
          triggerAlert(c, x);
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
const tvWeb = (s, tf) => `https://www.tradingview.com/chart/?symbol=${encodeURIComponent('BYBIT:' + s + '.P')}` + (tf && TV_IV[tf] ? `&interval=${TV_IV[tf]}` : '');
function tvLink(s, tf){
  const web = tvWeb(s, tf);
  if(!IS_ANDROID || S.tvMode === 'web') return web;
  return `intent://${web.replace(/^https:\/\//, '')}#Intent;scheme=https;package=com.tradingview.tradingviewapp;S.browser_fallback_url=${encodeURIComponent(web)};end`;
}
const tvTarget = () => (IS_ANDROID && S.tvMode !== 'web') ? '_self' : '_blank';
const bbLink = s => `https://www.bybit.com/trade/usdt/${encodeURIComponent(s)}`;
const tvA = (s, tf, txt, cls = '') => `<a class="${cls}" href="${esc(tvLink(s, tf))}" target="${tvTarget()}" rel="noopener">${txt}</a>`;

/* ====================== prikaz: status ====================== */
function setProg(f){ $('#prog').style.width = (Math.max(0, Math.min(1, f))*100).toFixed(1) + '%'; }
function renderStatus(){
  const live = $('#live'), age = lastPoll ? (Date.now() - lastPoll)/1000 : Infinity;
  const ok = age < Math.max(3*S.pollSec, 20);
  live.className = 'live ' + (pausedHidden || cooling() ? 'pause' : ok ? 'ok' : 'bad');
  const parts = [];
  if(cooling()) parts.push(`Pauza zbog Bybita do ${hhmm(coolUntil)}`);
  else parts.push(pausedHidden ? 'Pauza (u pozadini)' : lastPoll ? `Uživo · cene ${hhmmss(lastPoll)}` : 'Povezujem…');
  if(SAFE) parts.push('bezbedni režim');
  else {
    if(ewBusy) parts.push(`setupi ${Math.round(ewProg*100)}%`);
    else if(ewAt) parts.push(`setupi ${hhmm(ewAt)}, sledeće ${hhmm(ewNextAt)}`);
    if(!seedDone && COINS.size) parts.push(`istorija ${Math.round(seedProg*100)}%`);
    else if(refsRun) parts.push(`1W/1M/1Y ${Math.round(refsProg*100)}%`);
  }
  $('#liveTxt').textContent = parts.join(' · ');
  setProg(SAFE ? 0 : ewBusy ? ewProg : !seedDone ? seedProg : refsRun ? refsProg : 0);
  bootDone();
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
  const price = c && c.price ? c.price : b.price;
  $('#btc').innerHTML = `
    <div class="btcrow">
      ${tvA('BTCUSDT', '1h', '<b>BTCUSDT.P</b>', 'sym')} <b class="lpx" data-sym="BTCUSDT">${esc(fp(price))}</b>
      <span class="${cls(c && c.chg.h1)}">1h ${esc(fpc(c && c.chg.h1))}</span>
      <span class="${cls(c && c.chg.d1)}">1D ${esc(fpc(c && c.chg.d1))}</span>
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
      ${kv('Cena', `<span class="lpx" data-sym="${esc(c.sym)}">${esc(fp(c.price))}</span>`)}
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
    <div class="links">${tvA(c.sym, x.tf, 'TradingView ' + esc(x.tf))}${tvA(c.sym, low, esc(low))}<a href="${bbLink(c.sym)}" target="_blank" rel="noopener">Bybit</a></div>
  </article>`;
}
function moverCard(c){
  const hot = WINS.slice(0, 6).filter(w => c.chg[w.k] != null && Math.abs(c.chg[w.k]) >= S.thr[w.k]);
  const top = hot.sort((a,b) => Math.abs(c.chg[b.k])/S.thr[b.k] - Math.abs(c.chg[a.k])/S.thr[a.k])[0];
  const oi = !top && c.oi4 != null;
  const head = top ? `${c.chg[top.k] > 0 ? '▲' : '▼'} ${fpc(c.chg[top.k])} za ${top.l}` : `OI ${c.oi4 > 0 ? 'raste' : 'pada'} ${fpc(c.oi4)} (4h)`;
  const pump = top && c.chg[top.k] > 0;
  return `<article class="bc mover" data-sym="${esc(c.sym)}">
    <div class="bh">${tvA(c.sym, top ? (top.l === '1D' ? '1h' : top.l) : '15m', esc(c.sym) + '.P', 'sym')}
      <span class="badge ${pump ? 'up' : oi ? 'oi' : 'dn'}">${esc(head)}</span>
      <b class="lpx" data-sym="${esc(c.sym)}">${esc(fp(c.price))}</b></div>
    <div class="chgrow">${WINS.slice(0, 6).map(w => `<span class="${heat(c.chg[w.k], S.thr[w.k])}">${w.l} ${esc(fpc(c.chg[w.k]))}</span>`).join('')}</div>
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
  box.innerHTML = list.length ? list.map(c => c.best && c.setupPrio >= Math.max(moverPrio(c), oiPrio(c)) ? setupCard(c, c.best, true) : moverCard(c)).join('')
    : `<div class="empty">${ewAt ? 'Trenutno nema setupa ni velikih pomeranja. Skener nastavlja da prati.' : 'Skener traži setupe…'}</div>`;
}
function updateLive(){
  document.querySelectorAll('.lpx').forEach(el => { const c = COINS.get(el.dataset.sym); if(c && c.price) el.textContent = fp(c.price); });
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
    ROWS.set(c.sym, tr);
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
    pc.textContent = fp(c.price); tr._p = c.price;
  }
  let i = 2;
  for(const w of WINS){ const v = c.chg[w.k], cell = td[i++]; const txt = fpc(v), cl = 'num ' + heat(v, S.thr[w.k]); if(cell.textContent !== txt) cell.textContent = txt; if(cell.className !== cl) cell.className = cl; }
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
const WATCH = LS.get('watch', {});              // 5W setupi za koje je poslat alert: prati poništenje
const seen = (key, ttl = 12*3600e3) => SEEN[key] && Date.now() - SEEN[key] < ttl;
const mark = key => { SEEN[key] = Date.now(); };
function saveSeen(){ const now = Date.now(); for(const k in SEEN) if(now - SEEN[k] > 36*3600e3) delete SEEN[k]; LS.set('seen', SEEN); }
let SWREG = null;
async function initSW(){
  if('serviceWorker' in navigator && location.protocol === 'https:'){ try{ SWREG = await navigator.serviceWorker.register('sw.js'); }catch(e){} }
}
let audioCtx = null;
function beep(lvl){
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
  try{ navigator.vibrate && navigator.vibrate(lvl >= 3 ? [300, 100, 300, 100, 300] : lvl === 2 ? [200, 100, 200] : [120]); }catch(e){}
}
function browserNotify(item){
  if(!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = {body: item.body, tag: item.key || item.title, data: {url: item.url}, renotify: item.lvl >= 2, requireInteraction: item.lvl >= 3};
  try{ if(SWREG) SWREG.showNotification(item.title, opts); else new Notification(item.title, opts); }catch(e){}
}
/* ntfy.sh besplatno: 250 poruka dnevno; preteranim slanjem rizikuješ privremenu blokadu IP adrese */
const NTFY_MAX = 250;
function ntfyDay(){ const d = LS.get('ntfyDay', {d: '', n: 0}); return d.d === todayKey() ? d : {d: todayKey(), n: 0}; }
function ntfyAllowed(lvl){ const n = ntfyDay().n; return n < 200 || (n < 240 && lvl >= 2) || (n < NTFY_MAX && lvl >= 3); }
function ntfyCount(){ const d = ntfyDay(); d.n++; LS.set('ntfyDay', d); renderNtfyInfo(); }
function renderNtfyInfo(){
  const t = S.ntfy.topic, el = $('#ntfyInfo'); if(!el) return;
  const n = ntfyDay().n;
  const lim = n >= NTFY_MAX ? ' Dnevna granica je dostignuta: ntfy nastavlja sutra, ostali kanali rade.' : n >= 240 ? ' Sada šaljem samo okidače.' : n >= 200 ? ' Sada šaljem samo važne alerte, bez movera.' : '';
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
function lvlLine(x, c){
  const z = x.zone ? `Zona ${fp(Math.min(...x.zone))}–${fp(Math.max(...x.zone))} · ` : '';
  return `${z}Stop ${fp(x.stop)}${x.stopPct ? ` (${x.stopPct.toFixed(2)}%)` : ''} · C1 ${fp(x.t1)}${x.rr1 != null ? ` (${x.rr1.toFixed(1)}R)` : ''} · C2 ${fp(x.t2)}${x.rr2 != null ? ` (${x.rr2.toFixed(1)}R)` : ''}`;
}
function triggerAlert(c, x){
  const L = x.live;
  if(!S.al.trigger || !L || !L.trigger || c.excl) return;
  if(x.dir === 'LONG' && !S.al.s1long) return;
  const key = `T|${c.sym}|${x.tf}|${x.dir}|${x.pts[0].t}|${L.trigT}`;
  if(seen(key)) return; mark(key); saveSeen();
  notify(3, `🔴 OKIDAČ 5W ${x.dir} · ${c.sym}.P · ${x.tf}`,
    `Cena ${fp(c.price)} u zoni ulaza, Composite Index presekao proseke (${TF[x.tf].low}).\n${lvlLine(x, c)}\nOcena ${x.points}/5 → ${x.mult}R${x.size ? ` · pozicija ~${grp(x.size)} USDT` : ''}`,
    tvWeb(c.sym, TF[x.tf].low), key);
}
function setupAlerts(){
  for(const c of COINS.values()){
    if(c.excl || c.delist) continue;
    for(const x of c.setups){
      if(!x.prio) continue;
      const id = `${c.sym}|${x.tf}|${x.setup}|${x.dir}|${x.pts[0].t}`;
      const p5 = x.pts[x.pts.length-1];
      if(x.setup === 1){
        if(x.dir === 'LONG' && !S.al.s1long) continue;
        if(x.phase === 'A' && x.isA && S.al.s1A && !seen('A|' + id + '|' + p5.t)){
          mark('A|' + id + '|' + p5.t);
          WATCH[id] = {sym: c.sym, tf: x.tf, dir: x.dir, inval: x.inval, sgn: x.sgn, t: Date.now()};
          notify(2, `${x.dir === 'SHORT' ? '🔻' : '🔺'} 5W ${x.dir} u zoni · ${c.sym}.P · ${x.tf}`,
            `${x.status}\n${lvlLine(x, c)}\nOcena ${x.points}/5 → ${x.mult}R · EWO W5 ${Math.round((x.ewoRatio || 0)*100)}% W3${x.live && x.live.confirm5 ? ` · 5 talasa protiv na ${TF[x.tf].low} ✓` : ''}${x.multiTf && x.multiTf.length ? ` · isto na ${x.multiTf.join(', ')}` : ''}`,
            tvWeb(c.sym, x.tf), id);
        }
        if(x.phase === 'A') triggerAlert(c, x);
        if(x.phase === 'B' && x.inZone && S.al.s1B && !x.blocks.length && !seen('B|' + id)){
          mark('B|' + id);
          notify(2, `🟡 Priprema 5W ${x.dir} · ${c.sym}.P · ${x.tf}`,
            `Talas 5 je u zoni završetka ${fp(Math.min(...x.zone))}–${fp(Math.max(...x.zone))} (${(x.ratio5 || 0).toFixed(2)} × W1), EWO W5 ${Math.round((x.ewoRatio || 0)*100)}% W3.\nČekaj vrh, 5 talasa protiv i povratak u zonu 50–61.8%. Cena ${fp(c.price)}.`,
            tvWeb(c.sym, x.tf), id);
        }
      } else if(x.isA && S.al.s23 && !seen('A|' + id)){
        mark('A|' + id);
        notify(2, `🟢 ${SETUP_SHORT[x.setup]} ${x.dir} · ${c.sym}.P · ${x.tf}`, `${x.status}\n${lvlLine(x, c)}\nOcena ${x.points}/5 → ${x.mult}R`, tvWeb(c.sym, x.tf), id);
      }
    }
  }
  saveSeen(); LS.set('watch', WATCH);
}
function watchAlerts(){
  let ch = false;
  for(const [id, w] of Object.entries(WATCH)){
    if(Date.now() - w.t > 24*3600e3){ delete WATCH[id]; ch = true; continue; }
    const c = COINS.get(w.sym); if(!c || !c.price) continue;
    if(w.sgn*c.price > w.sgn*w.inval){
      delete WATCH[id]; ch = true;
      if(S.al.invalid) notify(2, `⚪ Poništeno: 5W ${w.dir} · ${w.sym}.P · ${w.tf}`, `Cena ${fp(c.price)} je prešla vrh talasa 5 (${fp(w.inval)}). Izađi ili ne ulazi; prebrojavanje tek posle izlaska.`, tvWeb(w.sym, w.tf), 'I|' + id);
    }
  }
  if(ch) LS.set('watch', WATCH);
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
        if(!st || lvl > st.lvl || sign !== st.sign){ MSTATE[key] = {lvl, sign, t: now}; if(fire) fired.push({c, w, v}); }
        else st.t = now;
      } else if(st && now - st.t > 30*60e3) delete MSTATE[key];
    }
  }
  return fired;
}
function moverArm(){ moverPass(false); moverArmed = true; LS.set('mstate', MSTATE); }
function moverAlerts(){
  if(!moverArmed) return;
  const fired = moverPass(S.al.movers);
  LS.set('mstate', MSTATE);
  if(!fired.length) return;
  fired.sort((a,b) => Math.abs(b.v)/S.thr[b.w.k] - Math.abs(a.v)/S.thr[a.w.k]);
  const top = fired[0];
  const lines = fired.slice(0, 10).map(f => `${f.c.sym}.P ${fpc(f.v)} za ${f.w.l}${f.v > 0 ? ' (pump: prati talas 5)' : ' (dump)'}`);
  if(fired.length > 10) lines.push(`…i još ${fired.length - 10}`);
  notify(1, `⚡ Moveri (${fired.length})`, lines.join('\n'), tvWeb(top.c.sym, top.w.l === '1D' ? '1h' : top.w.l), 'M|' + top.c.sym + '|' + top.w.k);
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
  if(!S.al.digest || !ewAt) return;
  const now = nowMin();
  for(const t of parseTimes(S.digestTimes)){
    const diff = now - (t.h*60 + t.m), key = 'D|' + todayKey() + '|' + t.s;
    if(diff >= 0 && diff <= 30 && !seen(key, 24*3600e3)){ mark(key); saveSeen(); sendDigest(t.s); }
  }
}
function sendDigest(label){
  const b = CTX.btc, btc = COINS.get('BTCUSDT');
  const list = [...COINS.values()].filter(c => c.prio > 0).sort((a,b) => b.prio - a.prio).slice(0, 6);
  const lines = [];
  if(b) lines.push(`BTC ${fp(btc ? btc.price : b.price)} · 1D ${fpc(btc && btc.chg.d1)} · prednost ${b.bias}${b.strong ? ' · jak impuls' : ''}`);
  const s1s = [...COINS.values()].filter(c => c.setups.some(x => x.setup === 1 && x.dir === 'SHORT' && x.prio > 0)).length;
  lines.push(`5W short: ${s1s} coinova u zoni ili pripremi`);
  for(const c of list) lines.push(c.best && c.setupPrio >= moverPrio(c) ? `• ${c.sym}.P ${setupTag(c.best)} (${c.best.points}/5)` : `• ${c.sym}.P 1h ${fpc(c.chg.h1)} · 4h ${fpc(c.chg.h4)} · 1D ${fpc(c.chg.d1)}`);
  notify(2, `📋 Pregled ${label}`, lines.join('\n'), location.href.split('#')[0], 'DIG');
}

/* ====================== UI: alerti i podešavanja ====================== */
const AL_ITEMS = [
  ['trigger', 'Okidač 5W: Composite Index preseče proseke u zoni ulaza (najvažnije)'],
  ['s1A', '5W setup u zoni ulaza (posle vrha W5, ocena 4/5 ili 5/5)'],
  ['s1B', 'Priprema: talas 5 ušao u zonu završetka (0.618–1.0 × W1)'],
  ['s1long', '5W i za long (impuls nadole, u ogledalu)'],
  ['s23', 'Setup 2 i Setup 3 u zoni'],
  ['invalid', 'Poništenje: cena pređe vrh talasa 5 posle alerta'],
  ['movers', 'Moveri: promena veća od praga za izabrane TF-ove'],
  ['btc', 'BTC: promena prednosti (EWO 1h) i jak impuls'],
  ['news', 'Vesti: 30 min pre vremena koje upišeš'],
  ['digest', 'Pregled u zadato vreme'],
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
  {k:'pollSec', l:'Osvežavanje cena', t:'sel', opts:[[5,'svakih 5 s'],[10,'svakih 10 s'],[30,'svakih 30 s'],[60,'svakog minuta']]},
  {k:'bgRun', l:'Radi i kad je kartica u pozadini (za alerte na računaru)', t:'chk'},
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
  $('#settings').innerHTML = SET_FIELDS.map(f => {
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
  $('#resetSettings').onclick = () => { const keep = {tg: S.tg, ntfy: S.ntfy, wa: S.wa}; S = merge(DEF, keep); saveS(); renderSettings(); renderAlertsUI(); renderTable(); };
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
let pollTimer = null, pausedHidden = false;
async function pollLoop(){
  clearTimeout(pollTimer);
  if(pausedHidden) return;
  if(cooling()){                                                     // ništa ne šalji dok traje pauza
    showErr(new FatalErr(coolMsg())); renderStatus();
    pollTimer = setTimeout(pollLoop, coolUntil - Date.now() + 2000);
    return;
  }
  try{
    const gap = await pollTickers();
    if(!ewBusy && (!ewAt || Date.now() - ewAt > 16*60e3)) ewCycle();                // nadoknadi propušten ciklus
    if(gap > 150e3 && seedDone){ moverArmed = false; seedAll().catch(showErr); }      // rupa u praćenju: nova istorija
    else if(!seedDone && !seedRun && polls % 30 === 0) seedAll().catch(showErr);     // prethodni pokušaj nije uspeo
    for(const c of COINS.values()){ liveUpdate(c); rankCoin(c); }
    moverAlerts(); watchAlerts(); newsAlerts(); digestCheck();
    updateTable(); renderBest(); renderBtc();
    clearErr();
  }catch(e){ showErr(e); }
  renderStatus();
  pollTimer = setTimeout(pollLoop, (document.hidden ? Math.max(30, S.pollSec) : S.pollSec)*1000);
}
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ if(!S.bgRun){ pausedHidden = true; clearTimeout(pollTimer); renderStatus(); } }
  else {
    if(pausedHidden){ pausedHidden = false; pollLoop(); }
    if(Date.now() >= ewNextAt && !ewBusy) ewCycle();
  }
});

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
  $('#xferIron').hidden = !(IS_ANDROID && !IS_GECKO);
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
  renderSettings(); renderAlertsUI(); renderAlog(); bindAlertsUI(); bindSettings(); bindTable(); buildHead(); bindXfer();
  initSW();
  $('#refreshBtn').onclick = () => { if(SAFE) return; if(cooling()){ showErr(new FatalErr(coolMsg())); return; } if(!ewBusy) ewCycle(true); };
  setInterval(() => { if((!document.hidden || S.bgRun) && !cooling()){ if(refsAt && Date.now() - refsAt > REF_TTL) refsAll().catch(showErr); if(instAt && Date.now() - instAt > 6*3600e3) loadInstruments().catch(() => {}); } }, 10*60e3);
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
    await loadInstruments();
    await pollTickers();
    clearErr();
    const fresh = loadRefsCache();
    for(const c of COINS.values()){ computeChanges(c, Date.now()); rankCoin(c); }
    renderTable(); renderStatus();
    pollTimer = setTimeout(pollLoop, S.pollSec*1000);
    if(SAFE){ moverArm(); return; }                                  // bezbedni režim: samo cene
    ewCycle(true);
    seedAll().catch(showErr);
    if(!fresh) refsAll().catch(showErr);
    setTimeout(focusLoop, 90e3);
  }catch(e){
    showErr(e); renderStatus();
    setTimeout(start, cooling() ? coolUntil - Date.now() + 3000 : 30e3);   // ponovni pokušaj posle pauze
  }
}
init();
