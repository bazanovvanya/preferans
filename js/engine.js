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

export const DEFAULTS = {
  convention: 'sochi',      // sochi | piter
  pool: 10,
  stalingrad: true,         // 6♠ вистуют оба
  tenCheck: true,           // десятерная проверяется (иначе вистуется)
  consolation: true,        // висты за подсад играющего пишут оба защитника
  progression: 1,           // предел цены распасов: 1 — нет роста, 3 — 1-2-3
  exit: '666',              // минимальная заявка после распасов
};

export function newGame(settings = {}, rnd = Math.random) {
  const st = {
    v: 1, settings: { ...DEFAULTS, ...settings },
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
  st.open = false;
  st.trick = []; st.tricks = []; st.taken = [0, 0, 0];
  st.result = null;
}

export function minBid(st) {
  if (!st.raspRow) return 0;
  const e = st.settings.exit;
  return (Number(e[Math.min(st.raspRow, e.length - 1)]) - 6) * 5;
}
export function raspPrice(st) { return Math.min(st.raspRow + 1, st.settings.progression); }

export function legalBids(st) {
  const s = st.turn, out = [null];
  const mine = st.bids.filter(b => b.seat === s && b.bid !== null).map(b => b.bid);
  if (mine.includes(MISERE)) return out;
  for (let b = minBid(st); b < 25; b++) {
    if (st.cur === null || b > st.cur || (b === st.cur && s === st.elder && st.curBy !== s)) out.push(b);
  }
  if (!mine.length && (st.cur === null || st.cur < MISERE)) out.push(MISERE);
  return out;
}

export const isRasp = st => st.contract === 'rasp';
export const isMisere = st => st.contract === MISERE;
export const trump = st => (isRasp(st) || isMisere(st) ? 4 : trumpOf(st.contract));
export const defenders = st => [next(st.declarer), next(next(st.declarer))];

export function legalWhist(st) {
  const [d1, d2] = defenders(st), s = st.turn, lvl = level(st.contract);
  if (s === d2 && st.whist[d1] === 'pass' && lvl <= 7) return ['pass', 'half', 'whist'];
  return ['pass', 'whist'];
}

// масть, в которую надо ходить (на распасах первые две взятки её задаёт прикуп)
export function leadSuit(st) {
  if (isRasp(st) && st.tricks.length < 2) return suitOf(st.talon[st.tricks.length]);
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
export const revealed = st => st.open && (st.tricks.length > 0 || st.trick.length > 0);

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
      if (!left.length) { st.contract = 'rasp'; startPlay(st); return; }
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
      if (a.what === 'half') { st.turn = d1; return; }
      if (back && a.what === 'whist') st.whist[d2] = 'pass';
      const w = [d1, d2].filter(x => st.whist[x] === 'whist');
      if (!w.length) return finish(st);
      if (w.length === 2) return startPlay(st);
      st.phase = 'openclose'; st.turn = w[0]; return;
    }
    case 'openclose':
      must(a.type === 'openclose', 'стоя/лёжа');
      st.open = !!a.open; startPlay(st); return;
    case 'play': {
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
      st.turn = isRasp(st) && st.tricks.length < 3 ? st.elder : w;
      if (st.tricks.length === 10) finish(st);
      return;
    }
    default: must(false, st.phase);
  }
}

function addPool(st, seat, pts, d) {
  d.pool[seat] += pts;
  const N = st.settings.pool;
  if (st.settings.convention === 'piter') { st.pool[seat] += pts; return; }
  let rest = pts;
  const own = Math.min(rest, N - st.pool[seat]);
  st.pool[seat] += own; rest -= own;
  while (rest > 0) { // американская помощь
    const c = [next(seat), next(next(seat))].filter(i => st.pool[i] < N).sort((a, b) => st.pool[b] - st.pool[a]);
    if (!c.length) { st.mount[seat] -= rest; d.notes.push(`${rest} списано с горы`); return; }
    const to = c[0], g = Math.min(rest, N - st.pool[to]);
    st.pool[to] += g; st.whists[seat][to] += 10 * g; rest -= g;
    d.help.push({ from: seat, to, pts: g });
  }
}

// Расчёт сдачи
function finish(st) {
  const S = st.settings, k = S.convention === 'piter' ? 2 : 1;
  const d = { pool: [0, 0, 0], mount: [0, 0, 0], whists: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], help: [], notes: [] };
  const D = st.declarer, t = st.taken;
  if (isRasp(st)) {
    const pr = raspPrice(st), mn = Math.min(...t);
    for (let i = 0; i < 3; i++) {
      d.mount[i] += (t[i] - mn) * pr * k; // сразу с амнистией
      if (t[i] === 0) addPool(st, i, pr, d);
    }
    st.raspRow++;
    // в сочинке после трёх распасов подряд всё начинается заново
    if (S.convention === 'sochi' && st.raspRow >= 3) st.raspRow = 0;
  } else if (isMisere(st)) {
    if (t[D] === 0) { addPool(st, D, 10, d); st.raspRow = 0; } else d.mount[D] += 10 * k * t[D];
  } else {
    const lvl = level(st.contract), p = priceOf(lvl), v = p * k, q = quotaOf(lvl);
    const [a, b] = defenders(st), W = [a, b].filter(s => st.whist[s] === 'whist' || st.whist[s] === 'check');
    if (!W.length) {
      addPool(st, D, p, d); st.raspRow = 0;
      for (const s of [a, b]) if (st.whist[s] === 'half') d.whists[s][D] += v * q / 2;
    } else {
      const under = lvl - t[D], def = t[a] + t[b];
      if (under <= 0) { addPool(st, D, p, d); st.raspRow = 0; } else d.mount[D] += v * under;
      if (W.length === 2) for (const s of W) d.whists[s][D] += v * t[s];
      else {
        const w = W[0], o = w === a ? b : a;
        if (under > 0 && S.convention === 'piter') { d.whists[w][D] += v * def / 2; d.whists[o][D] += v * def / 2; } // джентльменский
        else d.whists[w][D] += v * def;                                                                             // жлобский
      }
      if (under > 0 && S.consolation) for (const s of [a, b]) d.whists[s][D] += v * under;
      const short = q - def;
      if (short > 0 && st.whist[a] !== 'check') {
        const half = S.convention === 'piter' ? 0.5 : 1; // полуответственный вист
        if (W.length === 1) d.mount[W[0]] += v * short * half;
        else if (q === 1) d.mount[b] += v * short * half; // отвечает второй вистующий
        else for (const s of W) d.mount[s] += v * half * Math.min(short, Math.max(0, q / 2 - t[s]));
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    st.mount[i] += d.mount[i];
    for (let j = 0; j < 3; j++) st.whists[i][j] += d.whists[i][j];
  }
  st.result = d;
  st.log.push({ n: st.dealNo, declarer: D, contract: st.contract, taken: t.slice(), whist: st.whist.slice(), played: st.tricks.length > 0, d, net: net(st) });
  const N = S.pool;
  st.over = S.convention === 'piter' ? st.pool[0] + st.pool[1] + st.pool[2] >= 3 * N : st.pool.every(p => p >= N);
  st.phase = 'done';
}

export function nextDeal(st, rnd = Math.random) {
  must(st.phase === 'done' && !st.over, 'сдача');
  st.dealer = next(st.dealer);
  deal(st, rnd);
}

// Итог в вистах; сумма по столу всегда ноль
export function net(st) {
  const pv = st.settings.convention === 'piter' ? 20 : 10;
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
  else if (isRasp(st)) v.talon = st.talon.slice(0, Math.min(2, st.tricks.length + 1));
  if (st.phase === 'bid') v.legal = legalBids(st);
  if (st.phase === 'whist') v.legal = legalWhist(st);
  if (st.phase === 'play' && v.hands[st.turn]) v.legal = legalCards(st);
  return JSON.parse(JSON.stringify(v));
}
