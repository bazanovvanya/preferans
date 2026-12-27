// Бот. Видит только viewFor(): раскладывает неизвестные карты случайно, но в согласии
// с заявками и ренонсами, каждый расклад доигрывает точно и берёт лучшее в среднем.
import { suitOf, rankOf, level, trumpOf, priceOf, quotaOf, next, MISERE, trickWinner } from './engine.js';
import * as S from './solver.js';

const now = () => performance.now();
// Цены в вистах для самого игрока по правилам партии: пуля, гора, вист, консоляция
let R = { P: 20 / 3, M: 20 / 3, W: 1, C: 2 }, SK = { m: 1, noise: 0, bold: 0 };
const rules = s => { R = { P: s.poolValue * 2 / 3, M: s.mountMult * 20 / 3, W: s.whistMult, C: { both: 2, whisters: 1.4, none: 0 }[s.consolation], resp: s.resp }; };
const byteOf = (m, s) => (m >>> (s * 8)) & 255;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const low = x => 31 - Math.clz32(x & -x), high = x => 31 - Math.clz32(x);

// ---- быстрые оценки масти: таблицы [мои карты][карты противников] ----
let LOSE = null, DANG = null;
function loseSplit(my, a, b) {
  let l = 0;
  while (my && (a || b)) {
    const top = Math.max(a ? high(a) : -1, b ? high(b) : -1);
    if (high(my) > top) { my ^= 1 << high(my); if (a) a ^= 1 << low(a); if (b) b ^= 1 << low(b); continue; }
    const c = low(my); my ^= 1 << c; l++;
    const x = a && high(a) === top, up = (x ? a : b) & ~((2 << c) - 1), w = low(up);
    if (x) { a ^= 1 << w; if (b) b ^= 1 << low(b); } else { b ^= 1 << w; if (a) a ^= 1 << low(a); }
  }
  return l;
}
function tables() {
  if (LOSE) return;
  LOSE = new Float32Array(65536); DANG = new Float32Array(65536);
  for (let my = 1; my < 256; my++) for (let out = 255 & ~my; ; out = (out - 1) & ~my & 255) {
    let sum = 0, n = 0;
    for (let a = out; ; a = (a - 1) & out) { sum += loseSplit(my, a, out ^ a); n++; if (!a) break; }
    LOSE[my << 8 | out] = sum / n;
    let d = 0, i = 0;
    for (let x = my; x; x &= x - 1, i++) d += Math.max(0, S.popcount(out & ((1 << low(x)) - 1)) - i);
    DANG[my << 8 | out] = out ? d : 0;
    if (!out) break;
  }
}
const sumT = (T, h, gone) => { let r = 0; for (let s = 0; s < 4; s++) { const b = byteOf(h, s); if (b) r += T[b << 8 | (255 & ~b & ~byteOf(gone, s))]; } return r; };
const estTricks = (h, gone) => 10 - sumT(LOSE, h, gone);
const danger = (h, gone) => sumT(DANG, h, gone);
const trumpBonus = (h, t) => (t === 4 ? -0.4 : (S.popcount(byteOf(h, t)) - 4) * 0.45);

// лучшие варианты «снос + козырь» по быстрой оценке
function plans(cards12, trumps, n) {
  const all = S.mask(cards12), out = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
    const g = (1 << cards12[i]) | (1 << cards12[j]), h = all & ~g, e = estTricks(h, g);
    for (const t of trumps) out.push({ d: [cards12[i], cards12[j]], h, t, e: e + trumpBonus(h, t) });
  }
  return out.sort((a, b) => b.e - a.e).slice(0, n);
}
function miserePlans(cards12, n) {
  const all = S.mask(cards12), out = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
    const g = (1 << cards12[i]) | (1 << cards12[j]), h = all & ~g;
    out.push({ d: [cards12[i], cards12[j]], h, e: danger(h, g) });
  }
  return out.sort((a, b) => a.e - b.e).slice(0, n);
}
const deckWithout = m => { const r = []; for (let c = 0; c < 32; c++) if (!(m & (1 << c))) r.push(c); return r; };

function hands3(decl, h, a, b) { const r = [0, 0, 0]; r[decl] = h; r[next(decl)] = a; r[next(next(decl))] = b; return r; }

function uDecl(t, L) { // выгода играющего в вистах
  const p = priceOf(L), u = L - t;
  return u <= 0 ? R.P * p - p * R.W * (10 - t) * (L === 10 ? 0 : 0.8) : -(R.M * p * u + p * R.W * (10 - t) + R.C * p * R.W * u);
}

// ---- торговля ----
function raspValue(v, me) {
  const u = deckWithout(me); let sum = 0; const n = 60;
  for (let i = 0; i < n; i++) {
    shuffle(u);
    const h = [0, 0, 0]; h[v.seat] = me; h[next(v.seat)] = S.mask(u.slice(0, 10)); h[next(next(v.seat))] = S.mask(u.slice(10, 20));
    sum += playoutRasp(h, [], v.elder, 0, u.slice(20), v.elder, v.settings.raspTalon)[v.seat];
  }
  const s = v.settings;
  if (!s.rasp) return 0;
  return -(s.raspTo === 'mount' ? 10 * s.mountMult : 1.5 * s.raspWhist) * v.raspPrice * (sum / n - 10 / 3);
}
function chooseBid(v, ms) {
  const legal = v.legal, me = S.mask(v.hands[v.seat]), end = now() + ms;
  const games = legal.filter(b => b !== null && b !== MISERE), cap = 40 * SK.m;
  const u = deckWithout(me), deal = () => { shuffle(u); return { tal: u.slice(0, 2), a: S.mask(u.slice(2, 12)), b: S.mask(u.slice(12, 22)) }; };
  const isElder = v.elder === v.seat;
  if (legal.includes(MISERE) && danger(me, 0) <= 6) {
    let sum = 0, n = 0;
    while (n < cap && (n < 5 || now() < end)) {
      const { tal, a, b } = deal(), pl = miserePlans(v.hands[v.seat].concat(tal), 2);
      let best = 99;
      for (const p of pl) { S.setup(4, v.seat, true); best = Math.min(best, S.solve(hands3(v.seat, p.h, a, b), [], v.elder, 3)); if (!best) break; }
      sum += best ? -R.M * 10 * best : R.P * 10; n++;
      if (n >= 5 && sum / n < -40) break;
    }
    if (sum / n > 14 - SK.bold * 14) return MISERE;
  }
  if (!games.length) return null;
  const bid = games[0], minL = level(bid), minT = trumpOf(bid);
  let sum = 0, n = 0;
  while (n < cap && (n < 12 || now() < end)) {
    const { tal, a, b } = deal(), pl = plans(v.hands[v.seat].concat(tal), [0, 1, 2, 3, 4], 1);
    const alt = plans(v.hands[v.seat].concat(tal), [0, 1, 2, 3, 4].filter(t => t !== pl[0].t), 1);
    let best = -999;
    for (const p of [pl[0], alt[0]]) {
      S.setup(p.t, v.seat, false);
      const t = S.solve(hands3(v.seat, p.h, a, b), [], v.elder), lo = p.t >= minT ? minL : minL + 1;
      if (lo > 10) continue;
      best = Math.max(best, uDecl(t, Math.max(lo, Math.min(t, 10))) - (t > lo ? priceOf(t) * 3 : 0)); // не знаем расклад заранее
    }
    sum += best; n++;
    if (n === 12 && sum / n < -60) break;
  }
  const alone = v.cur === null, pass = alone ? Math.min(0, raspValue(v, me) * (v.bids.length === 2 ? 0.8 : 0.4)) : 0;
  return sum / n + (Math.random() - 0.5) * SK.noise > pass + (isElder ? 0 : 2) - SK.bold * 10 ? bid : null;
}

// ---- снос и заказ ----
function chooseDiscard(v, ms) {
  const c = v.hands[v.seat], mine = S.mask(c), u = deckWithout(mine), end = now() + ms;
  const opp = () => { shuffle(u); return [S.mask(u.slice(0, 10)), S.mask(u.slice(10, 20))]; };
  if (v.cur === MISERE) {
    const pl = miserePlans(c, 8).map(p => ({ ...p, s: 0 })); let n = 0;
    while (n < 40 && (n < 3 || now() < end)) {
      const [a, b] = opp(); S.setup(4, v.seat, true); n++;
      for (const p of pl) { const t = S.solve(hands3(v.seat, p.h, a, b), [], v.elder, 3); p.s += t ? 1 + t : 0; }
    }
    pl.sort((x, y) => x.s - y.s || x.e - y.e);
    return { cards: pl[0].d };
  }
  const minL = level(v.cur), minT = trumpOf(v.cur), pl = [];
  const byT = [0, 1, 2, 3, 4].map(t => plans(c, [t], 5)).sort((a, b) => b[0].e - a[0].e).slice(0, 3);
  for (const x of byT) pl.push(...x);
  for (const p of pl) p.hist = new Array(11).fill(0);
  let n = 0;
  while (n < 50 * SK.m && (n < 10 || now() < end)) {
    const [a, b] = opp(); n++;
    for (const p of pl) { S.setup(p.t, v.seat, false); p.hist[S.solve(hands3(v.seat, p.h, a, b), [], v.elder)]++; }
  }
  let best = null;
  for (const p of pl) for (let L = p.t >= minT ? minL : minL + 1; L <= 10; L++) {
    let e = 0; for (let t = 0; t <= 10; t++) e += p.hist[t] * uDecl(t, L);
    e = e / n + p.e * 0.3;
    if (!best || e > best.e) best = { e, cards: p.d, bid: (L - 6) * 5 + p.t };
  }
  return { cards: best.cards, bid: best.bid };
}

// ---- согласованные расклады ----
function knowledge(v) {
  const voids = [0, 0, 0], played = [0, 0, 0], tr = v.contract === 'rasp' || v.contract === MISERE ? 4 : trumpOf(v.contract);
  const scan = (cards, ls) => { for (const { seat, card } of cards) {
    played[seat] |= 1 << card;
    if (ls >= 0 && suitOf(card) !== ls) { voids[seat] |= 1 << ls; if (tr < 4 && suitOf(card) !== tr) voids[seat] |= 1 << tr; }
  } };
  for (const t of v.tricks) scan(t.cards, t.ls);
  if (v.trick.length) scan(v.trick, v.contract === 'rasp' && v.settings.raspTalon && v.tricks.length < 2 ? suitOf(v.talon[v.tricks.length]) : suitOf(v.trick[0].card));
  return { voids, played, tr };
}
// раздать неизвестные карты: slots — места по рукам (3 = снос), ограничения can(card, slot)
function assign(cards, slots, can) {
  for (let tries = 0; tries < 60; tries++) {
    const left = slots.slice(), got = [0, 0, 0, 0]; let ok = true;
    const list = shuffle(cards.slice()).map(c => ({ c, o: [0, 1, 2, 3].filter(i => slots[i] && can(c, i)) })).sort((a, b) => a.o.length - b.o.length);
    for (const { c, o } of list) {
      let tot = 0; for (const i of o) tot += left[i];
      if (!tot) { ok = false; break; }
      let r = Math.random() * tot, i = 0; for (; i < o.length - 1; i++) { r -= left[o[i]]; if (r < 0) break; }
      while (!left[o[i]]) i = (i + 1) % o.length;
      left[o[i]]--; got[o[i]] |= 1 << c;
    }
    if (ok) return got;
  }
  return null;
}
const bits = m => { const r = []; while (m) { const c = low(m); r.push(c); m &= ~(1 << c); } return r; };

export function sampleWorlds(v, want) {
  tables();
  const { voids, played, tr } = knowledge(v), D = v.declarer, rasp = v.contract === 'rasp';
  let known = played[0] | played[1] | played[2];
  const base = [0, 0, 0];
  for (let i = 0; i < 3; i++) if (v.hands[i]) { base[i] = S.mask(v.hands[i]); known |= base[i]; }
  if (v.discard && v.discard.length) known |= S.mask(v.discard);
  if (rasp) known |= S.mask(v.talon);
  const slots = [0, 1, 2].map(i => (v.hands[i] ? 0 : v.counts[i]));
  const unk = deckWithout(known);
  slots.push(unk.length - slots[0] - slots[1] - slots[2]);
  const tal = v.talon ? S.mask(v.talon) : 0, declHidden = !rasp && D !== v.seat;
  const can = (c, i) => i === 3 || (!(voids[i] & (1 << suitOf(c))) && !(!rasp && (tal & (1 << c)) && i !== D));
  if (!declHidden) {
    const r = [];
    for (let i = 0; i < want; i++) { const g = assign(unk, slots, can) || assign(unk, slots, () => true); r.push([0, 1, 2].map(j => base[j] | g[j])); if (!slots[0] && !slots[1] && !slots[2]) break; }
    return r;
  }
  // карты играющего скрыты: перебираем кандидатов и оставляем похожих на его заказ
  const cand = [], mis = v.contract === MISERE, L = mis ? 0 : level(v.contract), pl = played[D];
  for (let i = 0; i < want * 5; i++) {
    const s2 = slots.slice(); s2[D] += s2[3]; s2[3] = 0; // 12 карт играющего вместе со сносом
    const g = assign(unk, s2, (c, j) => (j === D ? true : can(c, j))) || assign(unk, s2, () => true);
    const free = bits(g[D]), must = m => { for (let s = 0; s < 4; s++) if ((voids[D] >> s) & 1 && byteOf(m, s)) return false; return true; };
    const opts = [];
    if (slots[3] === 2) {
      for (let a = 0; a < free.length; a++) for (let b = a + 1; b < free.length; b++) {
        const gone = (1 << free[a]) | (1 << free[b]), rest = g[D] & ~gone;
        if (!must(rest)) continue;
        const h = rest | pl; opts.push({ rest, e: mis ? -danger(h, gone) : estTricks(h, gone) + trumpBonus(h, tr) });
      }
    } else opts.push({ rest: g[D], e: 0 });
    if (!opts.length) continue;
    opts.sort((x, y) => y.e - x.e);
    const o = opts[Math.min(opts.length - 1, Math.floor(Math.random() * Math.random() * (mis ? 5 : 3)))];
    const w = [base[0] | g[0], base[1] | g[1], base[2] | g[2]]; w[D] = o.rest;
    cand.push({ w, q: (mis ? Math.max(0, -o.e - 1) : Math.abs(o.e - (L + 0.4))) + Math.random() * 0.8 });
  }
  if (!cand.length) { const g = assign(unk, slots, () => true); return [[0, 1, 2].map(j => base[j] | g[j])]; }
  return cand.sort((a, b) => a.q - b.q).slice(0, want).map(c => c.w);
}

// ---- вист ----
function chooseWhist(v, ms) {
  const D = v.declarer, L = level(v.contract), pr = priceOf(L), p = pr * R.W, G = R.M * pr * R.resp, q = quotaOf(L), end = now() + ms;
  const [d1, d2] = [next(D), next(next(D))], partner = v.seat === d1 ? d2 : d1, both = v.whist[partner] === 'whist';
  const ws = sampleWorlds(v, Math.round(24 * SK.m)); let e = 0, n = 0;
  S.setup(trumpOf(v.contract), D, false);
  for (const w of ws) {
    const t = S.solve(w, [], v.elder), def = 10 - t, sh = Math.max(0, q - def), u = Math.max(0, L - t);
    if (both) e += p * def / 2 - G * sh * (q > 1 || v.settings.resp8 === 'both' ? 0.5 : 1);
    else e += p * def * (u && !v.settings.greedy ? 0.5 : 1) - G * sh + (v.settings.consolation === 'none' ? 0 : p * u);
    n++; if (now() > end && n >= 8) break;
  }
  e = e / n + SK.bold * p * 0.7 + (Math.random() - 0.5) * SK.noise;
  if (both) return e > p * 0.5 ? 'whist' : 'pass';
  const alt = v.legal.includes('half') ? p * q / 2 : v.whist[partner] === 'half' ? -p * q / 4 : 0;
  return e > alt + p * 0.25 ? 'whist' : v.legal.includes('half') ? 'half' : 'pass';
}

// ---- розыгрыш ----
function trimMoves(legal, others) { // из соседних карт рассматриваем одну, младшую
  const s = legal.slice().sort((a, b) => a - b), r = [];
  for (const c of s) { const p = r[r.length - 1]; let adj = p !== undefined && suitOf(p) === suitOf(c); if (adj) for (let x = p + 1; x < c; x++) if (others & (1 << x)) adj = false; if (!adj) r.push(c); }
  return r;
}
function choosePlay(v, ms) {
  const me = v.turn, legal = v.legal; // me — чья рука ходит (лёжа вистующий ходит и за партнёра)
  if (legal.length === 1) return legal[0];
  const gone = v.tricks.reduce((m, t) => m | S.mask(t.cards.map(x => x.card)), 0), moves = trimMoves(legal, ~gone & ~S.mask(v.hands[me]));
  if (moves.length === 1) return moves[0];
  if (v.contract === 'rasp') return playRasp(v, moves, ms);
  const mis = v.contract === MISERE, D = v.declarer, tr = mis ? 4 : trumpOf(v.contract), L = mis ? 0 : level(v.contract), end = now() + ms;
  const p = mis ? 10 : priceOf(L), w1 = p * R.W, q = mis ? 0 : quotaOf(L), sc = moves.map(() => 0);
  const val = t => { // с точки зрения играющего
    if (mis) return -t * 10 - (t ? 10 : 0);
    const u = L - t, mk = u <= 0 ? R.P * p : -(R.M * p * u + R.C * w1 * u);
    return me === D ? mk - w1 * (10 - t) : mk * 0.6 - w1 * (10 - t) + R.M * p * R.resp * Math.max(0, q - (10 - t));
  };
  S.setup(tr, D, mis);
  const ws = sampleWorlds(v, Math.max(3, Math.round(SK.m * Math.min(60, 20 + v.tricks.length * 8)))); let n = 0;
  for (const w of ws) {
    for (let i = 0; i < moves.length; i++) sc[i] += val(v.taken[D] + S.solveMove(w, v.trick, me, moves[i], mis ? 3 : 10));
    n++; if (now() > end && n >= 4) break;
  }
  const sg = me === D ? 1 : -1; let bi = 0, bv = -1e9;
  for (let i = 0; i < moves.length; i++) {
    // при равенстве: младшая карта, козыри беречь; на мизере защита и играющий сбрасывают старшие
    const tie = (mis ? 1 : -1) * rankOf(moves[i]) * 0.01 - (!mis && suitOf(moves[i]) === tr && me !== D ? 0.05 : 0);
    const x = sg * sc[i] / n + tie + (Math.random() - 0.5) * SK.noise; if (x > bv) { bv = x; bi = i; }
  }
  return moves[bi];
}

// ---- распасы ----
function raspMove(h, s, trick, ls, all) {
  let m = ls >= 0 ? h[s] & (255 << (ls * 8)) : 0;
  if (m) {
    let top = -1; for (const p of trick) if (suitOf(p.card) === ls && p.card > top) top = p.card;
    const under = top < 0 ? 0 : m & ((1 << top) - 1);
    if (under) return high(under);
    return trick.length === 2 ? high(m) : low(m);
  }
  let best = -1, bv = -99;
  if (ls >= 0) { // ренонс: сбросить самое опасное
    for (let x = h[s]; x;) { const c = low(x); x &= ~(1 << c); const o = suitOf(c), out = byteOf(all & ~h[s], o); const d = S.popcount(out & ((1 << rankOf(c)) - 1)) - S.popcount(byteOf(h[s], o)) * 0.5 + (out ? 0 : -5) + Math.random(); if (d > bv) { bv = d; best = c; } }
    return best;
  }
  for (let o = 0; o < 4; o++) { const b = byteOf(h[s], o); if (!b) continue; const out = byteOf(all & ~h[s], o), c = low(b), d = S.popcount(out & ~((1 << c) - 1)) - 2 * S.popcount(out & ((1 << c) - 1)) + Math.random(); if (d > bv) { bv = d; best = o * 8 + c; } }
  return best;
}
function playoutRasp(h0, trick0, turn, done, tal, elder, open) {
  const h = h0.slice(), t = [0, 0, 0]; let trick = trick0.slice(), s = turn;
  while (h[0] | h[1] | h[2] || trick.length) {
    const ls = open && done < 2 ? suitOf(tal[done]) : trick.length ? suitOf(trick[0].card) : -1;
    const c = raspMove(h, s, trick, ls, h[0] | h[1] | h[2]);
    h[s] &= ~(1 << c); trick.push({ seat: s, card: c }); s = next(s);
    if (trick.length === 3) { const w = trickWinner(trick, 4, ls < 0 ? suitOf(trick[0].card) : ls); t[w]++; done++; trick = []; s = open && done < 3 ? elder : w; }
  }
  return t;
}
function playRasp(v, moves, ms) {
  const me = v.turn, end = now() + ms, sc = moves.map(() => 0), par = moves.map(() => 0), left = v.hands[me].length, done = v.tricks.length;
  let n = 0, np = 0;
  const open = v.settings.raspTalon, cap = 400 * SK.m, known = v.talon.slice(), exact = left <= 6;
  while (n < cap && (n < 30 || now() < end)) {
    for (const w of sampleWorlds(v, 8)) {
      const tal = known.slice(); if (open && tal.length < 2) { const r = deckWithout(w[0] | w[1] | w[2] | S.mask(known) | v.tricks.reduce((m, t) => m | S.mask(t.cards.map(x => x.card)), S.mask(v.trick.map(x => x.card)))); tal.push(r[0] ?? known[0]); }
      for (let i = 0; i < moves.length; i++) {
        const h = w.slice(); h[me] &= ~(1 << moves[i]);
        const trick = v.trick.concat({ seat: me, card: moves[i] }); let g = 0, d = done, turn = next(me), tk = trick;
        if (trick.length === 3) { const ls = open && done < 2 ? suitOf(tal[done]) : suitOf(trick[0].card), wn = trickWinner(trick, 4, ls); g = wn === me ? 1 : 0; d++; tk = []; turn = open && d < 3 ? v.elder : wn; }
        const t = playoutRasp(h, tk, turn, d, tal, v.elder, open)[me] + g;
        sc[i] += t - (t + v.taken[me] === 0 ? 1 : 0);
        if (exact && np < 60) { S.setup(4, me, true); par[i] += S.solveMove(w, v.trick, me, moves[i]); }
      }
      n++; if (exact && np < 60) np++;
    }
  }
  let bi = 0, bv = 1e9;
  moves.forEach((c, i) => { const x = sc[i] / n + (np ? 0.4 * par[i] / np : 0) - rankOf(c) * 0.004 + (Math.random() - 0.5) * SK.noise * 0.04; if (x < bv) { bv = x; bi = i; } });
  return moves[bi];
}

let plan = null;
// skill: 0 — новичок, 1 — обычный, 2 — сильный; bold: −1 осторожный … 1 рисковый
export function choose(v, ms = 500, { skill = 1, bold = 0 } = {}) {
  tables(); rules(v.settings);
  SK = { m: [0.2, 1, 3][skill], noise: [30, 0, 0][skill], bold }; ms *= [0.5, 1, 2.5][skill];
  switch (v.phase) {
    case 'bid': return { type: 'bid', bid: chooseBid(v, ms) };
    case 'talon': return { type: 'take' };
    case 'discard': { const r = chooseDiscard(v, ms); plan = r.bid === undefined ? null : { key: String(r.cards), bid: r.bid }; return { type: 'discard', cards: r.cards }; }
    case 'contract': {
      if (plan && plan.key === String(v.discard)) return { type: 'contract', bid: plan.bid };
      // план считался вместе со сносом; если его нет — оценить заново
      const h = S.mask(v.hands[v.seat]), g = S.mask(v.discard), u = deckWithout(h | g); let best = null;
      const wl = Array.from({ length: 24 }, () => { shuffle(u); return hands3(v.seat, h, S.mask(u.slice(0, 10)), S.mask(u.slice(10))); });
      for (let t = 0; t < 5; t++) {
        if (t < 4 && S.popcount(byteOf(h, t)) < 3) continue;
        S.setup(t, v.seat, false); const r = wl.map(w => S.solve(w, [], v.elder));
        for (let L = t >= trumpOf(v.cur) ? level(v.cur) : level(v.cur) + 1; L <= 10; L++) { const e = r.reduce((a, x) => a + uDecl(x, L), 0) / r.length; if (!best || e > best.e) best = { e, bid: (L - 6) * 5 + t }; }
      }
      return { type: 'contract', bid: best ? best.bid : v.cur };
    }
    case 'whist': return { type: 'whist', what: chooseWhist(v, ms) };
    case 'openclose': return { type: 'openclose', open: true };
    case 'play': return { type: 'play', card: choosePlay(v, ms) };
  }
  throw new Error('phase ' + v.phase);
}
