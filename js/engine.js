'use strict';
/* =========================================================================
   EW Skener: indikatori i prepoznavanje setupa (Setup 1, 2, 3).
   Bez DOM-a i bez mreže; app.js poziva ove funkcije.
   ========================================================================= */

/* ---------- formatiranje i pomoćne funkcije ---------- */
function fp(x){
  if(x == null || !isFinite(x)) return '–';
  const a = Math.abs(x);
  return x.toFixed(a >= 1000 ? 2 : a >= 100 ? 3 : a >= 1 ? 4 : a >= 0.01 ? 5 : a >= 0.0001 ? 7 : 9);
}
const fpc = (x, d = 1) => { if(x == null || !isFinite(x)) return '–'; const v = +x.toFixed(d); return (v > 0 ? '+' : '') + v.toFixed(d) + '%'; };   // bez „+0.00%“ i „-0.00%“
const fm = x => x == null || !isFinite(x) ? '–' : x >= 1e9 ? (x/1e9).toFixed(2) + 'B' : x >= 1e6 ? (x/1e6).toFixed(1) + 'M' : (x/1e3).toFixed(0) + 'K';
const maxIn = (a, i0, i1) => { let m = -Infinity; for(let i = Math.max(0,i0); i <= i1 && i < a.length; i++) if(a[i] != null && a[i] > m) m = a[i]; return m === -Infinity ? null : m; };
const minIn = (a, i0, i1) => { let m = Infinity; for(let i = Math.max(0,i0); i <= i1 && i < a.length; i++) if(a[i] != null && a[i] < m) m = a[i]; return m === Infinity ? null : m; };
const avgIn = (a, i0, i1) => { let s = 0, n = 0; for(let i = Math.max(0,i0); i <= i1 && i < a.length; i++){ s += a[i]; n++; } return n ? s/n : null; };
const inR = (x, a, b) => x >= a && x <= b;
const pct = x => (x*100).toFixed(1) + '%';

/* ---------- indikatori ---------- */
function ema(x, n){ const o = Array(x.length).fill(null); if(x.length < n) return o; let s = 0; for(let i = 0; i < n; i++) s += x[i]; let e = s/n; o[n-1] = e; const a = 2/(n+1); for(let i = n; i < x.length; i++){ e = a*x[i] + (1-a)*e; o[i] = e; } return o; }
function sma(x, n){ const o = Array(x.length).fill(null); for(let i = n-1; i < x.length; i++){ let s = 0, ok = true; for(let j = i-n+1; j <= i; j++){ if(x[j] == null){ ok = false; break; } s += x[j]; } if(ok) o[i] = s/n; } return o; }
function rsi(x, n){
  const o = Array(x.length).fill(null); if(x.length <= n) return o;
  let g = 0, l = 0;
  for(let i = 1; i <= n; i++){ const d = x[i]-x[i-1]; if(d > 0) g += d; else l -= d; }
  g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100/(1+g/l);
  for(let i = n+1; i < x.length; i++){ const d = x[i]-x[i-1]; g = (g*(n-1) + Math.max(d,0))/n; l = (l*(n-1) + Math.max(-d,0))/n; o[i] = l === 0 ? 100 : 100 - 100/(1+g/l); }
  return o;
}
function atr(c, n){
  const tr = c.map((b,i) => i === 0 ? b.h-b.l : Math.max(b.h-b.l, Math.abs(b.h-c[i-1].c), Math.abs(b.l-c[i-1].c)));
  const o = Array(c.length).fill(null); if(c.length < n) return o;
  let a = 0; for(let i = 0; i < n; i++) a += tr[i]; a /= n; o[n-1] = a;
  for(let i = n; i < c.length; i++){ a = (a*(n-1) + tr[i])/n; o[i] = a; }
  return o;
}
/* EWO_LB kao na TradingView-u: EMA(5) − EMA(35) od cene zatvaranja (bez deljenja cenom). */
function indicators(c){
  const close = c.map(b => b.c);
  const e5 = ema(close, 5), e35 = ema(close, 35);
  const ewo = close.map((x,i) => e35[i] == null ? null : e5[i] - e35[i]);
  const r14 = rsi(close, 14), r3 = rsi(close, 3);
  const mom = r14.map((v,i) => (i >= 9 && v != null && r14[i-9] != null) ? v - r14[i-9] : null);
  const s3 = sma(r3, 3);
  const ci = mom.map((v,i) => (v != null && s3[i] != null) ? v + s3[i] : null);   // Composite Index (Brown) 14/9/3/3
  return {ewo, rsi: r14, ci, ciF: sma(ci, 13), ciS: sma(ci, 33), atr: atr(c, 14)};
}

/* ZigZag: preokret kad cena ode k × ATR od ekstrema. Poslednji pivot je privremen (tent). */
function zigzag(c, at, k){
  const piv = []; let dir = 0, hi = 0, lo = 0;
  for(let i = 1; i < c.length; i++){
    const th = k * (at[i] != null ? at[i] : (c[i].h - c[i].l));
    if(dir === 0){
      if(c[i].h > c[hi].h) hi = i;
      if(c[i].l < c[lo].l) lo = i;
      if(c[hi].h - c[lo].l >= th){
        if(hi > lo){ piv.push({i:lo, p:c[lo].l, t:'L'}); dir = 1; }
        else { piv.push({i:hi, p:c[hi].h, t:'H'}); dir = -1; }
      }
    } else if(dir === 1){
      if(c[i].h >= c[hi].h) hi = i;
      else if(c[hi].h - c[i].l >= th){ piv.push({i:hi, p:c[hi].h, t:'H'}); dir = -1; lo = i; }
    } else {
      if(c[i].l <= c[lo].l) lo = i;
      else if(c[i].h - c[lo].l >= th){ piv.push({i:lo, p:c[lo].l, t:'L'}); dir = 1; hi = i; }
    }
  }
  if(dir === 1) piv.push({i:hi, p:c[hi].h, t:'H', tent:true});
  else if(dir === -1) piv.push({i:lo, p:c[lo].l, t:'L', tent:true});
  return piv;
}

/* ====================== Elliott detekcija ======================
   Sve se računa u "orijentisanom" prostoru: za silazni impuls cene se negiraju,
   RSI postaje 100−RSI, a EWO i CI menjaju znak. Logika je zato pisana samo za rast. */
function orient(c, ind, piv, fine, sgn){
  const flip = p => ({...p, p: p.p*sgn, t: sgn > 0 ? p.t : (p.t === 'H' ? 'L' : 'H')});
  return {
    sgn, c,
    h: c.map(b => sgn > 0 ? b.h : -b.l), l: c.map(b => sgn > 0 ? b.l : -b.h),
    cl: c.map(b => sgn*b.c), v: c.map(b => b.v),
    ewo: ind.ewo.map(x => x == null ? null : x*sgn),
    rsi: ind.rsi.map(x => x == null ? null : (sgn > 0 ? x : 100-x)),
    ci: ind.ci.map(x => x == null ? null : x*sgn),
    atr: ind.atr, P: piv.map(flip), F: fine.map(flip), last: c.length-1
  };
}

function mkCand(O, o){
  // o: setup, up (smer trejda u orijentisanom prostoru), phase, pts, nivoi (orijentisani), checks...
  const s = O.sgn, real = y => y == null ? null : y*s;
  const dir = (o.up === (s > 0)) ? 'LONG' : 'SHORT';
  const c = {
    setup: o.setup, dir, phase: o.phase, status: o.status, checks: o.checks || [], blocks: o.blocks || [],
    notes: o.notes || [], alt: o.alt || '', pts: o.pts.map((p, idx) => ({n: (o.labels || '012345')[idx], i: p.i, t: O.c[p.i].t, p: real(p.p)})),
    sgn: s, trunc: !!o.trunc, t3x: o.t3x != null ? real(o.t3x) : null, subs: [],
    entry: real(o.entry), stop: real(o.stop), inval: real(o.inval), t1: real(o.t1), t2: real(o.t2), t2alt: o.t2alt != null ? real(o.t2alt) : null,
    zone: o.zone ? o.zone.map(real) : null, startI: o.pts[0].i,
    ratio5: o.ratio5 ?? null, ewoRatio: o.ewoRatio ?? null, inZone: !!o.inZone, ext: o.ext ?? null
  };
  if(o.entry != null && o.stop != null){
    const ts = o.up ? 1 : -1, risk = ts*(o.entry - o.stop);
    c.stopPct = Math.abs(o.entry - o.stop) / Math.abs(o.entry) * 100;
    c.rr1 = risk > 0 ? ts*(o.t1 - o.entry)/risk : null;
    c.rr2 = risk > 0 ? ts*(o.t2 - o.entry)/risk : null;
  }
  return c;
}

/* Lanci pivota unazad: svaka noga mora imati svoje krajeve kao ekstreme segmenta,
   pa se unutrašnji podtalasi (npr. abc u talasu 2) preskaču. */
function backChains(O, P, endJ, types, minLeg, branch){
  const res = [];
  (function rec(j, k, acc){
    if(k === 0){ res.push(acc.slice().reverse()); return; }
    const cur = P[j], want = types[k-1];
    let found = 0;
    for(let q = j-1; q >= 0 && found < branch; q--){
      const pq = P[q];
      if(cur.t === 'H' ? maxIn(O.h, pq.i, cur.i) > cur.p + 1e-12 : minIn(O.l, pq.i, cur.i) < cur.p - 1e-12) break;
      if(pq.t !== want) continue;
      if(want === 'L' ? minIn(O.l, pq.i, cur.i) < pq.p - 1e-12 : maxIn(O.h, pq.i, cur.i) > pq.p + 1e-12) continue;
      if(Math.abs(cur.p - pq.p) < minLeg) continue;
      found++; acc.push(pq); rec(q, k-1, acc); acc.pop();
    }
  })(endJ, types.length-1, [P[endJ]]);
  return res;
}
/* Sidra: skorašnji pivot tipa t koji je ostao ekstrem do danas. */
function anchors(O, t, maxAge){
  const P = O.P, L = O.last, out = [];
  for(let j = P.length-1; j >= 0 && (P[j].i >= L - maxAge || j === P.length-1); j--){   // privremeni pivot važi bez obzira na starost
    const p = P[j]; if(p.t !== t) continue;
    if(t === 'H' ? maxIn(O.h, p.i, L) <= p.p + 1e-12 : minIn(O.l, p.i, L) >= p.p - 1e-12) out.push(j);
  }
  return out;
}
function finePivotsBetween(O, a, b, type){ return O.F.filter(f => f.i > a && f.i < b && (!type || f.t === type)); }

/* ---------- Setup 1: kraj impulsa (5W short posle impulsa nagore; long u ogledalu) ----------
   Pravilo EWO divergencije: W3 ima najveći EWO u impulsu, W5 ima veću cenu od W3 i manji EWO od W3. */
function evalS1(O, pts, isLast){
  const L = O.last, close = O.cl[L], buf = 0.3*(O.atr[L] || 0), sg = O.sgn;
  const [p0,p1,p2,p3,p4,p5] = pts;
  const len1 = p1.p-p0.p, len3 = p3.p-p2.p, len5 = p5.p-p4.p;
  if(!(p2.p > p0.p && p3.p > p1.p && p4.p > p1.p)) return null;         // 2 ne ispod 0, 4 ne ulazi u 1
  if(!(p5.p > p3.p)) return null;                                          // W5: cena iznad W3
  if(len3 < len1 && len3 < len5) return null;                              // 3 nije najkraći
  const e1 = maxIn(O.ewo, p0.i, p1.i), e3 = maxIn(O.ewo, p2.i, p3.i), e5 = maxIn(O.ewo, p4.i, p5.i);
  if(e3 == null || e5 == null || !(e3 > 0) || !(e3 > e5)) return null;     // bez EWO divergencije nema trejda
  const e3top = e1 == null || e3 >= e1;                                    // W3 ima najveći EWO u celom impulsu
  const e4 = minIn(O.ewo, p3.i, p4.i), ewo4 = e4 != null && e4 <= 0.25*e3;  // W4: EWO se vratio blizu nule
  const ewoRatio = e5/e3, ratio5 = len5/len1;
  const slope = (p4.p-p2.p)/(p4.i-p2.i), chTop = p3.p + slope*(p5.i-p3.i);
  const atCh = p5.p >= chTop - 0.1*len5;
  const fib = inR(ratio5, 0.6, 1.03) || atCh;
  const vol3 = avgIn(O.v, p2.i, p3.i), vol5 = avgIn(O.v, p4.i, p5.i);
  const ci3 = maxIn(O.ci, p2.i, p3.i), ci5 = maxIn(O.ci, p4.i, p5.i);
  const r3 = maxIn(O.rsi, p2.i, p3.i), r5 = maxIn(O.rsi, p4.i, p5.i);
  const ciDiv = ci3 != null && ci5 != null && ci5 < ci3, rsiDiv = r5 < r3;
  const blocks = []; if(vol5 >= vol3) blocks.push('Volumen u talasu 5 je ≥ talasa 3: peta se verovatno produžava.');
  const checks = [
    {k:'uslov', ok:true, t:'5 talasa bez prekršenog pravila (2 ne ispod 0, 3 nije najkraći, 4 ne ulazi u 1)'},
    {k:'uslov', ok:true, t:`EWO divergencija: cena W5 iznad W3, EWO W5 = ${Math.round(ewoRatio*100)}% EWO-a W3 (${fp(e5*sg)} prema ${fp(e3*sg)})`},
    {k:'uslov', ok:e3top, t:`W3 ima najveći EWO u impulsu${e1 != null ? ` (W1 ${fp(e1*sg)})` : ''}`},
    {k:'uslov', id:'fib', ok:fib, t:`Talas 5 = ${ratio5.toFixed(2)} × talas 1${atCh ? ', na gornjoj liniji kanala' : ''} (zona 0.618–1.0)`},
    // dok talas 5 traje, 5 podtalasa ne mora još da postoji: tada je provera samo informativna
    {k:'uslov', id:'sub', w:[4,5,5], ok:null, soft:isLast, t: isLast ? 'Talas 5 ima 5 podtalasa (talas još traje, provera nije konačna)' : 'Talas 5 ima 5 podtalasa ili je završna dijagonala'},
    {k:'uslov', ok:null, t:'Znam šta je ovaj impuls u većem stepenu (od toga zavisi cilj 2)'},
    {k:'bod', ok:fib, t:'Fibonacci zona'},
    {k:'bod', ok:e3top, t:'EWO se ponaša kako setup traži (W3 najveći, W5 niži)'},
    {k:'bod', ok:ciDiv, t:`Composite Index niži vrh u 5${ciDiv && !rsiDiv ? ' (RSI ga nema – najjače)' : ''}`},
    {k:'bod', ok:r3 >= 70 && rsiDiv, t:`RSI: talas 3 u gornjoj zoni (${r3.toFixed(0)}), talas 5 niže (${r5.toFixed(0)})`},
    {k:'info', ok:ewo4 ? true : null, t: ewo4 ? 'EWO se u talasu 4 vratio blizu nule (klasičan obrazac)' : 'EWO se u talasu 4 nije vratio do nule: proveri count'},
  ];
  const big = Math.max(len1, len3, len5), ext = len3 === big && len3 >= 1.618*Math.max(len1, len5) ? 3
    : len5 === big && len5 >= 1.618*Math.max(len1, len3) ? 5 : len1 === big && len1 >= 1.618*Math.max(len3, len5) ? 1 : null;
  if(ext === 3) checks.push({k:'info', ok:true, t:`Produžen je talas 3 (${(len3/len1).toFixed(2)} × talas 1): talas 5 je obično ≈ talas 1.`});
  if(ext === 5) checks.push({k:'info', ok:true, t:'Produžen je talas 5: posle njega cena se često brzo vraća do dna podtalasa ii unutar pete (cilj 2 iz tabele).'});
  if(ext === 1) checks.push({k:'info', ok:true, t:'Produžen je talas 1: talasi 3 i 5 su obično kraći i slični po dužini.'});
  const t1 = p4.p, t2 = p5.p - 0.618*(p5.p-p0.p);
  const zEnd = [p4.p + 0.618*len1, p4.p + 1.0*len1];                       // zona završetka talasa 5
  if(isLast){
    const inZone = p5.p >= zEnd[0] || atCh;
    return {setup:1, up:false, phase:'B', pts, checks, blocks, ratio5, ewoRatio, inZone, ext,
      status: inZone ? `Talas 5 je u zoni završetka (${ratio5.toFixed(2)} × talas 1), EWO je ${Math.round(ewoRatio*100)}% W3. Pripremi se: čekaj vrh i 5 talasa protiv.`
                     : `Talas 5 je u toku (${ratio5.toFixed(2)} × talas 1), EWO je ${Math.round(ewoRatio*100)}% W3. Zona završetka je ispred.`,
      zone: zEnd, stop: p5.p + buf, inval: p5.p, t1, t2};
  }
  if(close >= p5.p || close <= t1) return null;                           // probijeno ili već kasno
  const lowAfter = minIn(O.l, p5.i+1, L); if(lowAfter == null) return null;
  const drop = p5.p - lowAfter, z1 = lowAfter + 0.5*drop, z2 = lowAfter + 0.618*drop;
  const line24 = p2.p + slope*(L - p2.i), broke = close < line24;
  const status = close < z1 ? 'Posle vrha: čekam 5 talasa protiv pa 3 nazad u zonu 50–61.8%.'
               : close <= z2 ? 'Cena je u zoni ulaza 50–61.8%. Okidač: Composite Index preseče proseke.'
               : 'Cena je iznad zone ulaza, blizu vrha talasa 5.';
  checks.push({k:'info', ok:broke, t: broke ? 'Linija 2–4 probijena zatvaranjem sveće: agresivni ulaz uz pola rizika' : 'Linija 2–4 još nije probijena'});
  return {setup:1, up:false, phase:'A', pts, checks, blocks, status, ext, ratio5, ewoRatio, inZone: true,
    entry:(z1+z2)/2, zone:[z1,z2], stop:p5.p+buf, inval:p5.p, t1, t2,
    alt:'Talas 5 se produžava (nov vrh iznad 5 sa EWO iznad vrha talasa 3).',
    notes:['Cilj 2 je ovde 61.8% impulsa. Izaberi ga po tabeli većeg stepena (talas 1 → 50–61.8%, talas 3 → samo cilj 1).']};
}

/* ---------- Setup 2: ulaz u talas 3 ---------- */
function evalS2(O, pts, caseA, minW1){
  const L = O.last, close = O.cl[L], buf = 0.3*(O.atr[L] || 0), sg = O.sgn;
  const [p0,p1,p2] = pts;
  if(p2.p <= p0.p) return null;
  const len1 = p1.p - p0.p; if(len1 < minW1) return null;
  const r2 = (p1.p - p2.p)/len1;
  const w2end = caseA ? L : p2.i;
  const rsi1 = maxIn(O.rsi, p0.i, p1.i), ewo1 = maxIn(O.ewo, p0.i, p1.i), ewo2 = minIn(O.ewo, p1.i, w2end);
  if(rsi1 == null || ewo1 == null || ewo2 == null || ewo1 <= 0) return null;
  const ewoOk = ewo2 <= 0.1*ewo1;
  if(rsi1 <= 60 || !ewoOk) return null;
  const lows = finePivotsBetween(O, p1.i, p2.i, 'L').concat([p2]);
  let ciDiv = false;
  if(lows.length >= 2){ const A = lows[lows.length-2], C = lows[lows.length-1]; ciDiv = C.p < A.p && O.ci[C.i] != null && O.ci[A.i] != null && O.ci[C.i] > O.ci[A.i]; }
  const rsi2 = minIn(O.rsi, p1.i, w2end);
  const fib = inR(r2, 0.48, 0.80);
  const checks = [
    {k:'uslov', id:'sub', w:[0,1,5], ok:null, t:'Talas 1 ima 5 podtalasa (impuls ili vodeća dijagonala)'},
    {k:'uslov', id:'sub', w:[1,2,3], ok:null, t:'Talas 2 ima 3 podtalasa (zigzag ili flat)'},
    {k:'uslov', id:'fib', ok: fib, t:`Talas 2 je vratio ${pct(r2)} talasa 1 (zona 50–78.6%) i nije ispod početka`},
    {k:'uslov', ok: true, t:`RSI u talasu 1 je prešao 60 (max ${rsi1.toFixed(0)})`},
    {k:'uslov', ok: true, t:`EWO se u talasu 2 vratio do nule (${fp(ewo2*sg)})`},
    {k:'bod', ok: fib, t:'Fibonacci zona'},
    {k:'bod', ok: true, t:'EWO se ponaša kako setup traži'},
    {k:'bod', ok: ciDiv, t:'Obična divergencija na kraju talasa 2 (C niže od A, Composite Index više)'},
    {k:'bod', ok: rsi2 != null && rsi2 >= 35, t:`RSI u Brownovoj zoni: korekcija staje oko 40 (min ${rsi2 != null ? rsi2.toFixed(0) : '–'})`},
  ];
  const t1 = p2.p + len1, t2 = p2.p + 1.618*len1;
  const notes = ['Zamka: ako cena pređe vrh talasa 1, a EWO ne pređe svoj vrh iz talasa 1, može biti talas B proširenog flata. Uzmi cilj 1 i stop pomeri na ulaz.'];
  const alt = 'Ovo je talas C korekcije (C = A). Cilj 1 važi u oba scenarija.';
  checks.push({k:'info', ok:true, t:'Talas 3 je najčešće produženi talas: ostatak drži dok EWO pravi nove vrhove (cilj 2.618 × talas 1).'});
  const base = {setup:2, up:true, pts, labels:'012', checks, notes, alt, inval:p0.p, t3x: p2.p + 2.618*len1};
  if(caseA){
    if(r2 < 0.236 || r2 > 0.80) return null;
    if(r2 < 0.45){
      const z1 = p1.p - 0.5*len1, z2 = p1.p - 0.786*len1, e = p1.p - 0.618*len1;
      return {...base, phase:'B', status:`Talas 2 je u toku (${pct(r2)}). Zona ulaza je niže.`, zone:[z1,z2], entry:e, stop:z2-buf, t1:e+len1, t2:e+1.618*len1};
    }
    return {...base, phase:'A', status:'Talas 2 je u zoni 50–78.6%. Čekam podtalase i–ii na nižem TF-u i presek Composite Index-a.',
      zone:[p1.p-0.5*len1, p1.p-0.786*len1], entry:close, stop:Math.min(p2.p, close)-buf, t1, t2};
  }
  if(!inR(r2, 0.45, 0.80) || close >= p1.p) return null;
  return {...base, phase:'A', status:'Talas 2 je verovatno završen. Ulaz je na kraju podtalasa ii, uz presek Composite Index-a.',
    entry:close, stop:p2.p-buf, t1, t2};
}

/* ---------- Setup 3: ulaz u talas 5 ---------- */
function evalS3(O, pts, caseA){
  const L = O.last, close = O.cl[L], buf = 0.3*(O.atr[L] || 0), sg = O.sgn;
  const [p0,p1,p2,p3,p4] = pts;
  if(!(p2.p > p0.p && p3.p > p1.p && p4.p > p1.p)) return null;
  const len1 = p1.p-p0.p, len3 = p3.p-p2.p, r2 = (p1.p-p2.p)/len1, r4 = (p3.p-p4.p)/len3;
  const w4end = caseA ? L : p4.i;
  const e1 = maxIn(O.ewo, p0.i, p1.i), e3 = maxIn(O.ewo, p2.i, p3.i), e4 = minIn(O.ewo, p3.i, w4end);
  if(e1 == null || e3 == null || e4 == null || e3 <= 0) return null;
  const proj = p4.p + len1;
  const ewoBig = e3 > e1, ewoZero = e4 <= 0.25*e3 && e4 >= -0.35*e3, projOk = proj > p3.p;
  if(!ewoBig) return null;
  const fib = inR(r4, 0.22, 0.40);
  const ci2 = minIn(O.ci, p1.i, p2.i), ci4 = minIn(O.ci, p3.i, w4end);
  const hidden = p4.p > p2.p && ci2 != null && ci4 != null && ci4 < ci2;
  const rsi4 = minIn(O.rsi, p3.i, w4end);
  const checks = [
    {k:'uslov', ok: true, t:`Talas 3 ima najveći EWO (${fp(e3*sg)} prema ${fp(e1*sg)} u talasu 1)`},
    {k:'uslov', id:'fib', ok: inR(r4, 0.2, 0.45), t:`Talas 4 je plitak: ${pct(r4)} talasa 3 (zona 23.6–38.2%), ne ulazi u talas 1`},
    {k:'uslov', ok: r2 >= 0.5 && r4 <= 0.45 ? true : null, t:`Alternacija: talas 2 ${pct(r2)}, talas 4 ${pct(r4)} (proveri i oblik)`},
    {k:'uslov', ok: ewoZero, t:`EWO se u talasu 4 vratio do nule, ne duboko ispod (${fp(e4*sg)})`},
    {k:'uslov', ok: projOk, t: projOk ? 'Projekcija 1.0 × talas 1 od kraja 4 je iznad vrha talasa 3 (nema rizika skraćenja)' : 'Projekcija 1.0 × talas 1 od kraja 4 je ispod vrha talasa 3: rizik skraćene pete, preskačem'},
    {k:'uslov', id:'sub', w:[2,3,5], ok:null, t:'Talas 3 ima 5 podtalasa'},
    {k:'uslov', id:'sub', w:[3,4,3], ok:null, soft:true, t:'Talas 4 ima 3 podtalasa (ili je trougao)'},
    {k:'bod', ok: fib, t:'Fibonacci zona'},
    {k:'bod', ok: ewoZero, t:'EWO se ponaša kako setup traži'},
    {k:'bod', ok: hidden, t:'Skrivena divergencija (dno 4 iznad dna 2, Composite Index niže)'},
    {k:'bod', ok: rsi4 != null && rsi4 > 40, t:`RSI u talasu 4 iznad 40 (min ${rsi4 != null ? rsi4.toFixed(0) : '–'})`},
  ];
  const cap = len3 < len1 ? p4.p + len3 : Infinity;                       // 3 ne sme biti najkraći → 5 < 3
  const t1 = Math.min(p4.p + 0.618*len1, p3.p), t2 = Math.min(proj, cap), t2alt = Math.min(p4.p + 0.618*(p3.p-p0.p), cap);
  if(len3 >= 1.618*len1) checks.push({k:'info', ok:true, t:`Talas 3 je produžen (${(len3/len1).toFixed(2)} × talas 1): talas 5 je obično ≈ talas 1 (cilj 2).`});
  if(len3 < len1) checks.push({k:'info', ok:true, t:'Talas 3 je kraći od talasa 1, pa talas 5 mora biti kraći od talasa 3: cilj 2 je ograničen na dužinu talasa 3.'});
  const base = {setup:3, up:true, pts, labels:'01234', checks, inval:p1.p,
    alt:'Talas 4 se razvija u složeniju korekciju (trougao ili kombinacija). Tada čekaj kraj e ili proboj linije b–d.'};
  if(caseA){
    if(r4 < 0.1 || r4 > 0.45) return null;
    if(r4 < 0.2) return {...base, phase:'B', status:`Talas 4 je u toku (${pct(r4)}). Zona 23.6–38.2% je niže.`, zone:[p3.p-0.236*len3, p3.p-0.382*len3], t1, t2};
    return {...base, phase:'A', status:'Talas 4 je u zoni. Čekam kraj talasa C, pa 5–3 u smeru trenda na nižem TF-u.',
      zone:[p3.p-0.236*len3, p3.p-0.382*len3], entry:close, stop:Math.min(p4.p, close)-buf, t1, t2, t2alt};
  }
  if(!inR(r4, 0.2, 0.45)) return null;
  if(close < p3.p) return {...base, phase:'A', status:'Talas 4 je verovatno završen. Ulaz posle 5–3 na nižem TF-u.', entry:close, stop:p4.p-buf, t1, t2, t2alt};
  return {...base, phase:'B', status:'Talas 5 je u toku. Setup 1 dolazi kad se završi.', t1, t2};
}

const MAX_AGE = 40, BRANCH = 3, SCALES = [1, 2, 3.5, 6];
function detectAll(O){
  const out = [], P = O.P, n = P.length, L = O.last;
  const atrs = O.atr.slice(-100).filter(x => x != null).sort((a,b) => a-b);
  const atrMed = atrs[atrs.length >> 1] || 0, minLeg = 2*atrMed;
  const push = r => { if(r) out.push(mkCand(O, r)); };
  for(const j of anchors(O, 'H', MAX_AGE)){
    for(const pts of backChains(O, P, j, ['L','H','L','H','L','H'], minLeg, BRANCH)) push(evalS1(O, pts, j === n-1));
  }
  for(const j of anchors(O, 'L', MAX_AGE)){
    const caseA = j === n-1;
    for(const pts of backChains(O, P, j, ['L','H','L'], minLeg, BRANCH)){
      if(maxIn(O.h, pts[1].i, L) > pts[1].p + 1e-12) continue;          // vrh talasa 1 već probijen
      push(evalS2(O, pts, caseA, 5*atrMed));
    }
    for(const pts of backChains(O, P, j, ['L','H','L','H','L'], minLeg, BRANCH)) push(evalS3(O, pts, caseA));
  }
  return out;
}

function analyzeTF(c){
  if(!c || c.length < 80) return {cands: [], ind: null};
  const ind = indicators(c);
  const all = [];
  for(const k of SCALES){                                  // više skala ZigZag-a = više stepena talasa
    const piv = zigzag(c, ind.atr, k), fine = zigzag(c, ind.atr, Math.max(0.75, k/2));
    for(const sgn of [1, -1]) for(const cand of detectAll(orient(c, ind, piv, fine, sgn))){ cand.k = k; all.push(cand); }
  }
  // isti setup/smer → zadrži do 3 različita counta; konačan izbor tek posle provere podtalasa (pickBest)
  const groups = {};
  for(const c2 of all){
    const key = c2.setup + c2.dir;
    c2._key = key; c2._sc = candScore(c2);
    const sig = c2.pts.map(p => p.i).join(',');
    const g = groups[key] || (groups[key] = []);
    if(!g.some(x => x._sig === sig)){ c2._sig = sig; g.push(c2); }
  }
  const cands = Object.values(groups).flatMap(g => g.sort((a,b) => b._sc - a._sc).slice(0, 3));
  return {cands, ind};
}
function candScore(c2){
  const size = Math.abs(c2.pts[c2.pts.length-1].i - c2.pts[0].i);
  const failed = c2.checks.filter(x => x.k === 'uslov' && x.ok === false && !(c2.phase === 'B' && x.id === 'fib')).length;
  return (c2.phase === 'A' ? 1000 : 0) - failed*400 + c2.checks.filter(x => x.k === 'bod' && x.ok).length*100 + Math.min(size, 99);
}
function pickBest(r){
  const best = {};
  for(const c2 of r.cands){ c2._sc = candScore(c2); if(!best[c2._key] || c2._sc > best[c2._key]._sc) best[c2._key] = c2; }
  r.cands = Object.values(best);
  return r;
}

/* ====================== timeframe i niži stepen ====================== */
const TF = {'1m':{iv:'1m',min:1}, '5m':{iv:'5m',min:5,low:'1m'}, '15m':{iv:'15m',min:15,low:'5m'}, '30m':{iv:'30m',min:30,low:'5m'},
            '1h':{iv:'1h',min:60,low:'15m'}, '2h':{iv:'2h',min:120,low:'30m'}, '4h':{iv:'4h',min:240,low:'1h'}};   // iv = Binance interval

function zzHL(h, l, at, k, s, e){
  const piv = []; let dir = 0, hi = s, lo = s;
  for(let i = s+1; i <= e; i++){
    const th = k * (at[i] != null ? at[i] : (h[i] - l[i]));
    if(dir === 0){
      if(h[i] > h[hi]) hi = i;
      if(l[i] < l[lo]) lo = i;
      if(h[hi] - l[lo] >= th){ if(hi > lo){ piv.push({i:lo, p:l[lo], t:'L'}); dir = 1; } else { piv.push({i:hi, p:h[hi], t:'H'}); dir = -1; } }
    } else if(dir === 1){
      if(h[i] >= h[hi]) hi = i;
      else if(h[hi] - l[i] >= th){ piv.push({i:hi, p:h[hi], t:'H'}); dir = -1; lo = i; }
    } else {
      if(l[i] <= l[lo]) lo = i;
      else if(h[i] - l[lo] >= th){ piv.push({i:lo, p:l[lo], t:'L'}); dir = 1; hi = i; }
    }
  }
  return piv;
}

/* Podtalasi pokreta NAGORE od s (dno) do e (vrh) u nizovima h/l.
   want = 5 → impuls ili dijagonala, want = 3 → zigzag ili flat. */
function subWaves(h, l, at, s, e, want){
  if(e - s < (want === 5 ? 8 : 4)) return {kind:null, why:'premalo sveća na nižem TF-u'};
  const S = {i:s, p:l[s]}, E = {i:e, p:h[e]}, total = E.p - S.p;
  if(!(total > 0)) return {kind:null, why:'nema pokreta'};
  const up = (a, b) => minIn(l, a.i, b.i) >= a.p - 1e-12 && maxIn(h, a.i, b.i) <= b.p + 1e-12;   // a dno, b vrh
  const dn = (a, b) => maxIn(h, a.i, b.i) <= a.p + 1e-12 && minIn(l, a.i, b.i) >= b.p - 1e-12;   // a vrh, b dno
  let diag = null, sawInterior = false;
  for(const k of [3, 1.5, 0.75]){
    const P = zzHL(h, l, at, k, s, e).filter(p => p.i > s && p.i < e);
    if(P.length) sawInterior = true;
    if(P.length > 48) continue;
    const Hs = P.filter(p => p.t === 'H'), Ls = P.filter(p => p.t === 'L');
    if(want === 5){
      for(const H1 of Hs){ if(!up(S, H1)) continue; const len1 = H1.p - S.p; if(len1 < 0.1*total) continue;
        for(const L2 of Ls){ if(L2.i <= H1.i || L2.p <= S.p || !dn(H1, L2) || (H1.p - L2.p) < 0.15*len1) continue;
          for(const H3 of Hs){ if(H3.i <= L2.i || H3.p <= H1.p || !up(L2, H3)) continue; const len3 = H3.p - L2.p;
            for(const L4 of Ls){ if(L4.i <= H3.i || !dn(H3, L4) || !up(L4, E) || E.p <= H3.p || (H3.p - L4.p) < 0.1*len3) continue;
              const len5 = E.p - L4.p;
              if(len3 < len1 && len3 < len5) continue;
              if(Math.min(len3, len5) < 0.1*total) continue;
              const pts = [S, H1, L2, H3, L4, E];
              if(L4.p > H1.p) return {kind:'impuls', pts, labels:['','i','ii','iii','iv','v'], len:[len1, len3, len5]};
              const conv = len1 > len3 && len3 > len5, expd = len1 < len3 && len3 < len5;
              if(!diag && L4.p > L2.p && (conv || expd)) diag = {kind: conv ? 'dijagonala (sužava se)' : 'dijagonala (širi se)', pts, labels:['','i','ii','iii','iv','v'], len:[len1, len3, len5]};
            }
          }
        }
      }
    } else {
      for(const A of Hs){ if(!up(S, A)) continue; const lenA = A.p - S.p; if(lenA < 0.236*total) continue;
        for(const B of Ls){ if(B.i <= A.i || !dn(A, B) || !up(B, E)) continue;
          const rB = (A.p - B.p)/lenA; if(rB < 0.236 || B.p < S.p - 0.382*lenA) continue;
          const pts = [S, A, B, E], labels = ['','a','b','c'];
          if(rB >= 0.9) return {kind: B.p < S.p ? 'prošireni flat' : 'flat', pts, labels};
          if(E.p > A.p) return {kind:'zigzag', pts, labels};
        }
      }
    }
  }
  if(diag) return diag;
  if(want === 3 && !sawInterior) return {kind:null, why:'korekcija u jednom potezu: možda je gotov samo talas a'};
  return {kind:null, why: want === 5 ? 'nije nađeno 5 podtalasa po pravilima' : 'nije nađena jasna a–b–c struktura'};
}

/* Talas cand.pts[a] → cand.pts[b] na nižem TF-u (lc). */
function subFor(cand, lc, lat, tfMin, a, b, want){
  const pa = cand.pts[a], pb = cand.pts[b], sg = cand.sgn, ms = tfMin*60e3;
  if(!lc || !lc.length || lc[0].t > pa.t) return {kind:null, nodata:true, why:'niži TF nema dovoljno istorije'};
  let h = lc.map(x => sg > 0 ? x.h : -x.l), l = lc.map(x => sg > 0 ? x.l : -x.h);
  const upMove = pb.p*sg > pa.p*sg;
  if(!upMove){ const h2 = l.map(v => -v), l2 = h.map(v => -v); h = h2; l = l2; }
  // prozor ±1 sveća višeg TF-a oko pivota, da se nađe pravi ekstrem na nižem TF-u
  const win = (t, toEnd) => { let i0 = lc.findIndex(x => x.t >= t - ms); if(i0 < 0) i0 = lc.length-1; let i1 = i0; while(i1+1 < lc.length && (toEnd || lc[i1+1].t < t + 2*ms)) i1++; return [i0, i1]; };
  const [a0, a1] = win(pa.t, false), [, b1] = win(pb.t, b === cand.pts.length-1);
  let s = a0; for(let i = a0; i <= a1; i++) if(l[i] < l[s]) s = i;
  let e = s+1; for(let i = s+1; i <= b1; i++) if(h[i] > h[e]) e = i;      // kraj = pravi ekstrem celog pokreta
  for(let i = a0; i < e; i++) if(l[i] < l[s]) s = i;
  if(e <= s || e >= lc.length) return {kind:null, why:'premalo sveća na nižem TF-u'};
  const r = subWaves(h, l, lat, s, e, want);
  if(r.pts){
    const back = v => (upMove ? v : -v) * sg;
    r.real = r.pts.map((p, k) => ({t: lc[p.i].t, p: back(p.p), n: r.labels[k]}));
  }
  return r;
}

function applySub(cand, lc, lat, tf){
  const low = TF[tf].low, tfMin = TF[tf].min;
  for(const ch of cand.checks){
    if(ch.id !== 'sub' || ch.done) continue;
    const [a, b, want] = ch.w, r = subFor(cand, lc, lat, tfMin, a, b, want);
    ch.done = true;
    if(r.kind){
      ch.ok = true; ch.t += ` → ${low}: ${r.kind}`;
      if(r.real) cand.subs.push(r.real);
      if(cand.setup === 1 && want === 5 && /dijagonala/.test(r.kind)) cand.notes.push(`Završna dijagonala: cilj 2 je početak dijagonale (${fp(cand.pts[4].p)}), a preokret je obično brz.`);
      if(cand.setup === 1 && want === 5 && r.kind === 'impuls' && r.real && cand.ext === 5) cand.t2alt = r.real[2].p;
    } else {
      ch.ok = r.nodata || ch.soft ? null : false;
      ch.t += ` → ${low}: ${r.why}`;
    }
  }
}

/* ---------- Setup 1 posle vrha: potvrda 5 talasa protiv, zona ulaza i okidač ----------
   c: sveće višeg TF-a, lc: sveće nižeg TF-a, price: živa cena. */
function s1Live(cand, c, lc, lat, lowMin, price){
  const sg = cand.sgn, p5 = cand.pts[5], out = {confirm5: null, trigger: false, ciCross: false, inEntry: false, invalid: false, trigT: null};
  if(price != null && cand.inval != null && sg*price > sg*cand.inval) out.invalid = true;
  // najniža (za short) tačka posle vrha W5 na višem TF-u
  let ext = null;
  for(const b of c) if(b.t > p5.t){ const v = sg > 0 ? b.l : b.h; if(ext == null || sg*v < sg*ext.p) ext = {t: b.t, p: v}; }
  if(ext && lc && lc.length){
    const r = subFor({pts:[p5, ext], sgn: sg}, lc, lat, lowMin, 0, 1, 5);
    out.confirm5 = r.kind ? r.kind : (r.nodata ? null : false);
    if(r.real) out.sub = r.real;
  }
  if(cand.zone && price != null){
    const lo = Math.min(...cand.zone), hi = Math.max(...cand.zone), w = hi - lo;
    out.inEntry = price >= lo - 0.15*w && price <= hi + 0.15*w;
  }
  // okidač: Composite Index preseče oba svoja proseka u smeru trejda (poslednje 2 zatvorene sveće nižeg TF-a)
  if(lc && lc.length > 60){
    const ind = indicators(lc), ci = ind.ci, f = ind.ciF, s2 = ind.ciS;
    const beyond = k => ci[k] != null && f[k] != null && s2[k] != null && -sg*ci[k] > -sg*f[k] && -sg*ci[k] > -sg*s2[k];
    for(const j of [lc.length-2, lc.length-3]){
      if(j < 1) continue;
      if(beyond(j) && !beyond(j-1)){ out.ciCross = true; out.trigT = lc[j].t; break; }
    }
    out.trigger = out.ciCross && out.inEntry && !out.invalid;
  }
  return out;
}

/* ====================== kontekst i ocena ====================== */
function finalize(cand, coin, ctx, cfg){
  const alt = coin.sym !== 'BTCUSDT';
  const ext = cfg.fundingExt, f = coin.f8;
  let ok = true; const why = [];
  if(alt && ctx && ctx.btc){
    if(ctx.btc.bias !== cand.dir){ ok = false; why.push('BTC prednost je ' + ctx.btc.bias); }
    if(ctx.btc.strong && ctx.btc.strongDir !== cand.dir) cand.blocks.push('BTC je u jakom impulsu protiv ovog smera (EWO i RSI na 1h).');
  }
  if(f != null){
    if(cand.dir === 'LONG' && f >= ext){ ok = false; why.push('funding ekstremno pozitivan'); }
    if(cand.dir === 'SHORT' && f <= -ext){ ok = false; why.push('funding ekstremno negativan'); }
  }
  cand.checks.push({k:'bod', ok, t:'Kontekst: BTC, OI i funding nisu protiv' + (why.length ? ' (' + why.join(', ') + ')' : '')});
  if(cand.setup === 1 && f != null && ((cand.dir === 'SHORT' && f >= ext) || (cand.dir === 'LONG' && f <= -ext))) cand.checks.push({k:'info', ok:true, t:`Potvrda: ekstreman funding (${f.toFixed(3)}% / 8h)`});
  if(cand.setup === 1 && coin.px4 != null && coin.trueOI != null && ((cand.dir === 'SHORT' && coin.px4 > 0 && coin.trueOI < 0) || (cand.dir === 'LONG' && coin.px4 < 0 && coin.trueOI < 0))) cand.checks.push({k:'info', ok:true, t:'Potvrda: cena ide u smeru impulsa, a pravi OI pada'});
  if(cand.setup === 2 && coin.oi4 != null && coin.oi4 <= -cfg.oiThr) cand.checks.push({k:'info', ok:true, t:'Potvrda: nagli pad OI na kraju talasa 2'});
  cand.points = cand.checks.filter(x => x.k === 'bod' && x.ok).length;
  cand.mand = [];
  if(cand.entry != null && cand.phase === 'A'){
    if(!(cand.rr1 >= 1)) cand.mand.push(`Do cilja 1 je ${cand.rr1 != null ? cand.rr1.toFixed(2) : '–'}:1, a treba bar 1:1`);
    if(!(cand.rr2 >= 2)) cand.mand.push(`Do cilja 2 je ${cand.rr2 != null ? cand.rr2.toFixed(2) : '–'}:1, a treba bar 2:1`);
    if(cand.stopPct < cfg.minStopPct) cand.mand.push(`Stop je ${cand.stopPct.toFixed(2)}%, bliži od ${cfg.minStopPct}%: preskoči ili pređi na veći TF`);
  }
  // u fazi B cena još nije u zoni, pa neispunjena Fibonacci zona tu nije razlog za odbacivanje
  cand.failedCond = cand.checks.filter(x => x.k === 'uslov' && x.ok === false && !(cand.phase === 'B' && x.id === 'fib')).map(x => x.t);
  if(cand.phase === 'A' && cand.points < 4) cand.mand.push(`Ocena ${cand.points}/5: sa 3 ili manje nema trejda`);
  cand.isA = cand.phase === 'A' && !cand.blocks.length && !cand.mand.length && !cand.failedCond.length;
  cand.mult = cand.points >= 5 ? 1 : cand.points === 4 ? 0.5 : 0;
  if(cand.entry != null && cand.mult && cand.stopPct){
    cand.riskUsd = cfg.balance * cfg.riskPct/100 * cand.mult;
    cand.size = cand.riskUsd / ((cand.stopPct + cfg.feesPct)/100);
    cand.lev = cand.size / cfg.balance;
  }
  return cand;
}

function btcContext(k4, k1){
  const i1 = indicators(k1), i4 = indicators(k4);
  const L1 = k1.length-1, L4 = k4.length-1;
  const e1 = i1.ewo[L1], e4 = i4.ewo[L4], r1 = i1.rsi[L1];
  const absE = i1.ewo.filter(x => x != null).map(Math.abs).sort((a,b) => a-b);
  const p90 = absE[Math.floor(absE.length*0.9)] || Infinity;
  const strong = Math.abs(e1) >= p90 && (r1 >= 65 || r1 <= 35);
  return {price: k1[L1].c, e1, e4, r1, bias: e1 > 0 ? 'LONG' : 'SHORT', strong, strongDir: e1 > 0 ? 'LONG' : 'SHORT', at: Date.now()};
}
