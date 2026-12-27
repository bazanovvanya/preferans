// Правила преферанса на троих. Чистая логика: состояние — обычный JSON.
// Карта = масть*8 + ранг; масти: 0♠ 1♣ 2♦ 3♥, ранги: 0=7 … 7=туз.
export const SUITS = ['♠', '♣', '♦', '♥', 'БК'];
export const RANKS = ['7', '8', '9', '10', 'В', 'Д', 'К', 'Т'];
export const MISERE = 14.5; // старше 8БК, младше 9♠
export const suitOf = c => c >> 3;
export const rankOf = c => c & 7;
export const level = b => 6 + Math.floor(b / 5);
export const trumpOf = b => b % 5;
export const priceOf = lvl => (lvl - 5) * 2;
export const quotaOf = lvl => (lvl === 6 ? 4 : lvl === 7 ? 2 : 1);
export const next = s => (s + 1) % 3;
export const bidName = b => (b === MISERE ? 'мизер' : level(b) + SUITS[trumpOf(b)]);

// Каждое правило — отдельный параметр; конвенции — лишь готовые наборы.
export const DEFAULTS = {
  poolType: 'each',      // each — каждый закрывает свою, sum — общая сумма, none — без ограничения
  pool: 10, dealLimit: 0, // 0 — сдачи не ограничены
  poolValue: 10, mountMult: 1, whistMult: 1,
  elderHold: true, misereFree: false,
  stalingrad: true, tenCheck: true,
  half: true, halfReturn: true, whistMode: 'choice', // choice | open | closed
  reveal: 'after',       // карты лёжа открываются: after — после первого хода, before — до него
  resp: 1,               // вист: 1 — ответственный, 0.5 — полуответственный, 0 — безответственный
  resp8: 'second',       // кто отвечает на 8–10 при двух вистах: second | both
  greedy: true,          // при подсаде висты: true — вистующему, false — пополам
  consolation: 'both',   // both | whisters | none
  talonBonus: false,     // висты за тузов и марьяж в прикупе
  rasp: true,            // false — при трёх пасах пересдача
  raspBase: 1, raspProg: 'none', raspSteps: 2, // none | arith | geom, сколько раз растёт
  raspReset: 3,          // после скольких распасов подряд всё сначала (0 — никогда)
  raspTalon: true, raspZero: 'pool', // pool | mount | none
  raspTo: 'mount',       // mount — в гору, whists — вистами тому, кто взял меньше всех
  raspWhist: 5, raspSameDealer: false,
  exit: [6, 6, 6], exitByFail: false,
};
export const PRESETS = {
  sochi: { name: 'Сочи', set: {} },
  sochiProg: { name: 'Сочи с прогрессией', set: { raspProg: 'arith', exit: [7, 7, 7] } },
  piter: { name: 'Питер', set: { poolType: 'sum', poolValue: 20, mountMult: 2, whistMult: 2, resp: 0.5, greedy: false, raspProg: 'arith', raspReset: 0, exit: [7, 7, 7] } },
  rostov: { name: 'Ростов', set: { resp: 0.5, greedy: false, raspTalon: false, raspTo: 'whists', raspReset: 0 } },
};
// Привести сохранённые настройки (в том числе из первой версии) к полному набору
export function normalize(s = {}) {
  s = { ...s };
  if (s.convention) {
    const old = s; s = { ...PRESETS[old.convention === 'piter' ? 'piter' : 'sochi'].set };
    for (const k of ['pool', 'stalingrad', 'tenCheck']) if (k in old) s[k] = old[k];
    if ('consolation' in old) s.consolation = old.consolation ? 'both' : 'none';
    if ('progression' in old) { s.raspProg = old.progression > 1 ? 'arith' : 'none'; s.raspSteps = Math.max(1, old.progression - 1); }
    if ('exit' in old) { const e = [...old.exit].map(Number); s.exit = [e[1], e[2], e[2]]; }
  }
  const r = {};
  for (const k in DEFAULTS) r[k] = k in s && typeof s[k] === typeof DEFAULTS[k] ? s[k] : DEFAULTS[k];
  r.exit = [0, 1, 2].map(i => Math.min(10, Math.max(6, Number(r.exit[i]) || 6)));
  for (const [k, a, b] of [['pool', 1, 1000], ['dealLimit', 0, 1000], ['raspBase', 1, 100], ['raspSteps', 1, 99], ['raspReset', 0, 100], ['raspWhist', 1, 100]]) r[k] = Math.min(b, Math.max(a, Math.round(r[k]) || a));
  return r;
}
export const presetOf = s => Object.keys(PRESETS).find(p => { const t = normalize(PRESETS[p].set); return Object.keys(t).every(k => k === 'pool' || k === 'dealLimit' || String(t[k]) === String(s[k])); }) || '';

export function newGame(settings = {}, rnd = Math.random) {
  const st = {
    v: 1, settings: normalize(settings),
    pool: [0, 0, 0], mount: [0, 0, 0],
    whists: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
    dealer: Math.floor(rnd() * 3), raspRow: 0, dealNo: 0, log: [],
  };
  deal(st, rnd);
  return st;
}

export function shuffled(rnd = Math.random) {
  const d = Array.from({ length: 32 }, (_, i) => i);
  for (let i = 31; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

export function deal(st, rnd = Math.random, deck = shuffled(rnd)) {
  st.dealNo++;
  st.hands = [deck.slice(0, 10), deck.slice(10, 20), deck.slice(20, 30)];
  st.dealt = st.hands.map(h => h.slice());
  st.talon = deck.slice(30);
  st.elder = next(st.dealer);
  st.phase = 'bid';
  st.turn = st.elder;
  st.bids = [];                 // [{seat, bid}] bid: null = пас
  st.cur = null; st.curBy = -1;
  st.passed = [false, false, false];
  st.declarer = -1; st.contract = null; st.discard = [];
  st.whist = [null, null, null]; // pass | whist | half | check
  st.open = false; st.claimed = false;
  st.trick = []; st.tricks = []; st.taken = [0, 0, 0];
  st.result = null;
}

export function minBid(st) {
  if (!st.raspRow) return 0;
  return (st.settings.exit[Math.min(st.raspRow, 3) - 1] - 6) * 5;
}
export function raspPrice(st) {
  const s = st.settings, r = Math.min(st.raspRow, s.raspSteps);
  return s.raspBase * (s.raspProg === 'arith' ? 1 + r : s.raspProg === 'geom' ? 2 ** Math.min(r, 10) : 1);
}

export function legalBids(st) {
  const s = st.turn, out = [null], free = st.settings.misereFree;
  const mine = st.bids.filter(b => b.seat === s && b.bid !== null).map(b => b.bid);
  if (mine.includes(MISERE) && !free) return out;
  for (let b = minBid(st); b < 25; b++) {
    if (st.cur === null || b > st.cur || (st.settings.elderHold && b === st.cur && s === st.elder && st.curBy !== s)) out.push(b);
  }
  if ((!mine.length || (free && !mine.includes(MISERE))) && (st.cur === null || st.cur < MISERE)) out.push(MISERE);
  return out;
}

export const isRasp = st => st.contract === 'rasp';
export const isMisere = st => st.contract === MISERE;
export const trump = st => (isRasp(st) || isMisere(st) ? 4 : trumpOf(st.contract));
export const defenders = st => [next(st.declarer), next(next(st.declarer))];

export function legalWhist(st) {
  const [d1, d2] = defenders(st), s = st.turn, lvl = level(st.contract);
  if (st.settings.half && s === d2 && st.whist[d1] === 'pass' && lvl <= 7) return ['pass', 'half', 'whist'];
  return ['pass', 'whist'];
}

export const talonLeads = st => isRasp(st) && st.settings.raspTalon;
// масть, в которую надо ходить (на распасах первые две взятки её задаёт прикуп)
export function leadSuit(st) {
  if (talonLeads(st) && st.tricks.length < 2) return suitOf(st.talon[st.tricks.length]);
  return st.trick.length ? suitOf(st.trick[0].card) : -1;
}
export function legalCards(st, seat = st.turn) {
  const h = st.hands[seat], ls = leadSuit(st);
  if (ls < 0) return h.slice();
  let m = h.filter(c => suitOf(c) === ls);
  if (m.length) return m;
  const t = trump(st);
  m = h.filter(c => suitOf(c) === t);
  return m.length ? m : h.slice();
}
export function trickWinner(trick, tr, ls = suitOf(trick[0].card)) {
  let best = null;
  for (const p of trick) {
    const s = suitOf(p.card);
    if (s !== ls && s !== tr) continue;
    if (!best || (s === suitOf(best.card) ? p.card > best.card : s === tr)) best = p;
  }
  return (best || trick[0]).seat;
}

// Кто принимает решение за руку, чья очередь (лёжа вистующий играет за двоих)
export function controller(st) {
  if (st.phase !== 'play' || !revealed(st) || st.turn === st.declarer) return st.turn;
  const w = defenders(st).filter(s => st.whist[s] === 'whist');
  if (w.length === 1) return w[0];
  // мизер и проверка десятерной: человек (место 0) ловит за двоих
  return st.declarer !== 0 ? 0 : st.turn;
}
// На мизере бота человек ловит за двоих с первого хода, если первым ходит не сам играющий
const catching = st => isMisere(st) && st.declarer !== 0 && st.elder !== st.declarer;
export const revealed = st => st.open && (st.settings.reveal === 'before' || catching(st) || st.tricks.length > 0 || st.trick.length > 0);

function startPlay(st) { st.phase = 'play'; st.turn = st.elder; }

const must = (ok, msg) => { if (!ok) throw new Error('Недопустимое действие: ' + msg); };

export function act(st, a) {
  switch (st.phase) {
    case 'bid': {
      must(a.type === 'bid' && legalBids(st).includes(a.bid), 'заявка');
      const s = st.turn;
      st.bids.push({ seat: s, bid: a.bid });
      if (a.bid === null) st.passed[s] = true; else { st.cur = a.bid; st.curBy = s; }
      const left = [0, 1, 2].filter(i => !st.passed[i]);
      if (!left.length) {
        if (!st.settings.rasp) { st.contract = 'pass'; return finish(st); }
        st.contract = 'rasp'; startPlay(st); return;
      }
      if (left.length === 1 && st.curBy === left[0]) {
        st.declarer = left[0]; st.turn = left[0]; st.phase = 'talon'; return;
      }
      do st.turn = next(st.turn); while (st.passed[st.turn]);
      return;
    }
    case 'talon':
      must(a.type === 'take', 'прикуп');
      st.hands[st.declarer].push(...st.talon); st.phase = 'discard'; return;
    case 'discard': {
      const h = st.hands[st.declarer];
      must(a.type === 'discard' && a.cards.length === 2 && a.cards[0] !== a.cards[1] && a.cards.every(c => h.includes(c)), 'снос');
      st.discard = a.cards.slice();
      st.hands[st.declarer] = h.filter(c => !a.cards.includes(c));
      if (st.cur === MISERE) { st.contract = MISERE; st.open = true; startPlay(st); } else st.phase = 'contract';
      return;
    }
    case 'contract': {
      must(a.type === 'contract' && Number.isInteger(a.bid) && a.bid >= st.cur && a.bid < 25, 'заказ');
      st.contract = a.bid;
      const [d1, d2] = defenders(st);
      if (a.bid === 0 && st.settings.stalingrad) { st.whist[d1] = st.whist[d2] = 'whist'; startPlay(st); return; }
      if (level(a.bid) === 10 && st.settings.tenCheck) { st.whist[d1] = st.whist[d2] = 'check'; st.open = true; startPlay(st); return; }
      st.phase = 'whist'; st.turn = d1; return;
    }
    case 'whist': {
      must(a.type === 'whist' && legalWhist(st).includes(a.what), 'вист');
      const [d1, d2] = defenders(st), s = st.turn, back = s === d1 && st.whist[d2] === 'half';
      st.whist[s] = a.what;
      if (s === d1 && !back) { st.turn = d2; return; }
      if (a.what === 'half' && st.settings.halfReturn) { st.turn = d1; return; }
      if (back && a.what === 'whist') st.whist[d2] = 'pass';
      const w = [d1, d2].filter(x => st.whist[x] === 'whist');
      if (!w.length) return finish(st);
      if (w.length === 2) return startPlay(st);
      if (st.settings.whistMode !== 'choice') { st.open = st.settings.whistMode === 'open'; return startPlay(st); }
      st.phase = 'openclose'; st.turn = w[0]; return;
    }
    case 'openclose':
      must(a.type === 'openclose', 'стоя/лёжа');
      st.open = !!a.open; startPlay(st); return;
    case 'play': {
      if (a.type === 'claim') { // договорились об остатке
        must(a.taken.length === 3 && a.taken.every(x => Number.isInteger(x) && x >= 0) && a.taken.reduce((x, y) => x + y) === 10 - st.tricks.length, 'предложение');
        st.taken = st.taken.map((x, i) => x + a.taken[i]); st.claimed = true; st.trick = []; finish(st); return;
      }
      must(a.type === 'play' && legalCards(st).includes(a.card), 'ход');
      const s = st.turn, ls0 = leadSuit(st);
      st.hands[s] = st.hands[s].filter(c => c !== a.card);
      st.trick.push({ seat: s, card: a.card });
      if (st.trick.length < 3) { st.turn = next(s); return; }
      const ls = ls0 < 0 ? suitOf(st.trick[0].card) : ls0;
      const w = trickWinner(st.trick, trump(st), ls);
      st.taken[w]++;
      st.tricks.push({ cards: st.trick, winner: w, ls });
      st.trick = [];
      // на распасах первые три хода делает первая рука
      st.turn = talonLeads(st) && st.tricks.length < 3 ? st.elder : w;
      if (st.tricks.length === 10) finish(st);
      return;
    }
    default: must(false, st.phase);
  }
}

function addPool(st, seat, pts, d) {
  d.pool[seat] += pts;
  const N = st.settings.pool;
  if (st.settings.poolType !== 'each') { st.pool[seat] += pts; return; }
  let rest = pts;
  const own = Math.min(rest, Math.max(0, N - st.pool[seat]));
  st.pool[seat] += own; rest -= own;
  while (rest > 0) { // американская помощь
    const c = [next(seat), next(next(seat))].filter(i => st.pool[i] < N).sort((a, b) => st.pool[b] - st.pool[a]);
    if (!c.length) { rest *= st.settings.poolValue / 10; st.mount[seat] -= rest; d.notes.push(`${rest} списано с горы`); return; }
    const to = c[0], g = Math.min(rest, N - st.pool[to]);
    st.pool[to] += g; st.whists[seat][to] += st.settings.poolValue * g; rest -= g;
    d.help.push({ from: seat, to, pts: g });
  }
}

// Расчёт сдачи
function finish(st) {
  const S = st.settings, k = S.mountMult, before = net(st);
  const d = { pool: [0, 0, 0], mount: [0, 0, 0], whists: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], help: [], notes: [] };
  const D = st.declarer, t = st.taken;
  if (st.contract === 'pass') { /* пересдача */ } else if (isRasp(st)) {
    const pr = raspPrice(st), mn = Math.min(...t);
    for (let i = 0; i < 3; i++) {
      if (S.raspTo === 'mount') d.mount[i] += (t[i] - mn) * pr * k; // сразу с амнистией
      else {
        const low = [0, 1, 2].filter(j => t[j] === mn);
        if (t[i] > mn) for (const j of low) d.whists[j][i] += t[i] * pr * S.raspWhist / low.length;
      }
      if (t[i] === 0 && S.raspZero === 'pool') addPool(st, i, pr, d);
      if (t[i] === 0 && S.raspZero === 'mount') d.mount[i] -= pr * k;
    }
    st.raspRow++;
    if (S.raspReset && st.raspRow >= S.raspReset) st.raspRow = 0;
  } else if (isMisere(st)) {
    if (t[D] === 0) { addPool(st, D, 10, d); st.raspRow = 0; } else { d.mount[D] += 10 * k * t[D]; if (S.exitByFail) st.raspRow = 0; }
  } else {
    const lvl = level(st.contract), p = priceOf(lvl), v = p * S.whistMult, m = p * k, q = quotaOf(lvl);
    const [a, b] = defenders(st), W = [a, b].filter(s => st.whist[s] === 'whist' || st.whist[s] === 'check');
    if (!W.length) {
      addPool(st, D, p, d); st.raspRow = 0;
      for (const s of [a, b]) if (st.whist[s] === 'half') d.whists[s][D] += v * q / 2;
    } else {
      const under = lvl - t[D], def = t[a] + t[b];
      if (under <= 0) { addPool(st, D, p, d); st.raspRow = 0; } else { d.mount[D] += m * under; if (S.exitByFail) st.raspRow = 0; }
      if (W.length === 2) for (const s of W) d.whists[s][D] += v * t[s];
      else {
        const w = W[0], o = w === a ? b : a;
        if (under > 0 && !S.greedy) { d.whists[w][D] += v * def / 2; d.whists[o][D] += v * def / 2; } // джентльменский
        else d.whists[w][D] += v * def;                                                                             // жлобский
      }
      if (under > 0 && S.consolation !== 'none') for (const s of S.consolation === 'both' ? [a, b] : W) d.whists[s][D] += v * under;
      const short = q - def;
      if (short > 0 && st.whist[a] !== 'check') {
        const g = m * S.resp;
        if (W.length === 1) d.mount[W[0]] += g * short;
        else if (q === 1) { if (S.resp8 === 'second') d.mount[b] += g * short; else for (const s of W) d.mount[s] += g * short / 2; }
        else for (const s of W) d.mount[s] += g * Math.min(short, Math.max(0, q / 2 - t[s]));
      }
    }
    if (S.talonBonus) { // «быстрые взятки» прикупа: защитники делят поровну
      const [x, y] = st.talon.slice().sort((c, e) => rankOf(e) - rankOf(c)), same = suitOf(x) === suitOf(y);
      const n = rankOf(x) === 7 ? (rankOf(y) === 7 ? 3 : same && rankOf(y) === 6 ? 2 : 1) : same && rankOf(x) === 6 && rankOf(y) === 5 ? 1 : 0;
      if (n) { for (const s of [a, b]) d.whists[s][D] += v * n / 2; d.notes.push('Висты за прикуп: ' + v * n / 2 + ' каждому'); }
    }
  }
  for (let i = 0; i < 3; i++) {
    st.mount[i] += d.mount[i];
    for (let j = 0; j < 3; j++) st.whists[i][j] += d.whists[i][j];
  }
  st.result = d;
  st.log.push({ n: st.dealNo, declarer: D, contract: st.contract, taken: t.slice(), whist: st.whist.slice(), played: st.tricks.length > 0 || !!st.claimed, d, net: net(st), delta: net(st).map((x, i) => x - before[i]),
    after: { pool: st.pool.slice(), mount: st.mount.slice(), whists: st.whists.map(w => w.slice()) } });
  const N = S.pool;
  st.over = (S.dealLimit > 0 && st.dealNo >= S.dealLimit) ||
    (S.poolType === 'sum' ? st.pool[0] + st.pool[1] + st.pool[2] >= 3 * N : S.poolType === 'each' && st.pool.every(p => p >= N));
  st.phase = 'done';
}

export function nextDeal(st, rnd = Math.random) {
  must(st.phase === 'done' && !st.over, 'сдача');
  if (!(st.settings.raspSameDealer && (st.contract === 'rasp' || st.contract === 'pass'))) st.dealer = next(st.dealer);
  if (st.nextSettings) { st.settings = normalize(st.nextSettings); delete st.nextSettings; if (!st.settings.rasp) st.raspRow = 0; }
  deal(st, rnd);
}

// Итог в вистах; сумма по столу всегда ноль
export function net(st) {
  const pv = st.settings.poolValue;
  const ap = (st.pool[0] + st.pool[1] + st.pool[2]) / 3, am = (st.mount[0] + st.mount[1] + st.mount[2]) / 3;
  return [0, 1, 2].map(i => {
    let r = pv * (st.pool[i] - ap) - 10 * (st.mount[i] - am);
    for (let j = 0; j < 3; j++) r += st.whists[i][j] - st.whists[j][i];
    return r;
  });
}

// Что видит игрок. Боты получают только это — подглядеть им нечего.
export function viewFor(st, seat) {
  const rev = revealed(st), v = {
    seat, settings: st.settings, phase: st.phase, turn: st.turn, elder: st.elder,
    bids: st.bids, cur: st.cur, curBy: st.curBy, passed: st.passed, declarer: st.declarer, contract: st.contract,
    whist: st.whist, open: st.open, trick: st.trick, tricks: st.tricks, taken: st.taken, raspPrice: raspPrice(st),
    counts: st.hands.map(h => h.length),
    hands: st.hands.map((h, i) => (i === seat || (rev && i !== st.declarer) ? h : null)),
    talon: null, discard: seat === st.declarer ? st.discard : null, legal: null,
  };
  if (st.declarer >= 0) v.talon = st.talon;
  else if (isRasp(st)) v.talon = !st.settings.raspTalon ? [] : st.talon.slice(0, Math.min(2, st.tricks.length + 1));
  if (st.phase === 'bid') v.legal = legalBids(st);
  if (st.phase === 'whist') v.legal = legalWhist(st);
  if (st.phase === 'play' && v.hands[st.turn]) v.legal = legalCards(st);
  return JSON.parse(JSON.stringify(v));
}
