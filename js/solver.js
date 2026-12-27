// Точный перебор «в открытую»: играющий против двоих. Руки — 32-битные маски.
const H = new Int32Array(3);
let TR = 4, DE = 0, MX = true; // MX: играющий берёт (игра) или отдаёт (мизер)
const N = 1 << 18, K0 = new Int32Array(N), K1 = new Int32Array(N), K2 = new Int32Array(N), K3 = new Int32Array(N);
const LO = new Int8Array(N), HI = new Int8Array(N);
let gen = 1;
export let nodes = 0;
const SM = [0xff, 0xff00, 0xff0000, 0xff000000 | 0, 0];

function legal(seat, ls) {
  const h = H[seat];
  if (ls < 0) return h;
  let m = h & SM[ls]; if (m) return m;
  m = h & SM[TR]; return m || h;
}
// убрать равноценные карты: из соседних (среди оставшихся) хватит одной
function prune(m, all) {
  let r = 0;
  for (let s = 0; s < 32; s += 8) {
    let x = (m >>> s) & 255; if (!x) continue;
    const a = (all >>> s) & 255; let prevMine = false;
    for (let b = 128, i = 7; b; b >>= 1, i--) {
      if (!(a & b)) continue;
      if (x & b) { if (!prevMine) r |= 1 << (s + i); prevMine = true; } else prevMine = false;
    }
  }
  return r;
}
const beats = (c, b) => ((c >> 3) === (b >> 3) ? c > b : (c >> 3) === TR);

function pick(m, high) { return high ? 31 - Math.clz32(m) : 31 - Math.clz32(m & -m); }

function lead(l, left, a, b) {
  if (left === 0) return 0;
  nodes++;
  const h0 = H[0], h1 = H[1], h2 = H[2], k3 = gen * 4 + l;
  let x = Math.imul(h0, 0x9e3779b1) ^ Math.imul(h1, 0x85ebca6b) ^ Math.imul(h2, 0xc2b2ae35) ^ Math.imul(k3, 0x27d4eb2f);
  x = (x ^ (x >>> 15)) & (N - 1);
  let lo = 0, hi = left;
  if (K0[x] === h0 && K1[x] === h1 && K2[x] === h2 && K3[x] === k3) {
    lo = LO[x]; hi = HI[x];
    if (lo >= b || lo === hi) return lo;
    if (hi <= a) return hi;
  }
  const a0 = a = Math.max(a, lo), b0 = b = Math.min(b, hi);
  const max = (l === DE) === MX, all = h0 | h1 | h2;
  let m = prune(H[l], all), best = max ? -1 : 99;
  while (m) {
    const c = pick(m, MX); m &= ~(1 << c);
    H[l] &= ~(1 << c);
    const v = second(l, left, c, all, a, b);
    H[l] |= 1 << c;
    if (max) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; }
    if (a >= b) break;
  }
  if (best <= a0) hi = Math.min(hi, best); else if (best >= b0) lo = Math.max(lo, best); else lo = hi = best;
  K0[x] = h0; K1[x] = h1; K2[x] = h2; K3[x] = k3; LO[x] = lo; HI[x] = hi;
  return best;
}
function second(l, left, c1, all, a, b) {
  const s = l === 2 ? 0 : l + 1, max = (s === DE) === MX;
  let m = prune(legal(s, c1 >> 3), all), best = max ? -1 : 99;
  while (m) {
    const c = pick(m, MX); m &= ~(1 << c);
    H[s] &= ~(1 << c);
    const w = beats(c, c1);
    const v = third(s, left, c1 >> 3, w ? c : c1, w ? s : l, all, a, b);
    H[s] |= 1 << c;
    if (max) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; }
    if (a >= b) break;
  }
  return best;
}
function third(p, left, ls, bc, bs, all, a, b) {
  const s = p === 2 ? 0 : p + 1, max = (s === DE) === MX;
  let m = prune(legal(s, ls), all), best = max ? -1 : 99;
  while (m) {
    const c = pick(m, MX); m &= ~(1 << c);
    H[s] &= ~(1 << c);
    const w = beats(c, bc) ? s : bs, g = w === DE ? 1 : 0;
    const v = g + lead(w, left - 1, a - g, b - g);
    H[s] |= 1 << c;
    if (max) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; }
    if (a >= b) break;
  }
  return best;
}

export function setup(trump, decl, misere) {
  if (TR !== trump || DE !== decl || MX === misere) { TR = trump; DE = decl; MX = !misere; gen = (gen + 1) & 0xffffff; }
}
export const mask = cards => cards.reduce((m, c) => m | (1 << c), 0);

// Сколько взяток ещё возьмёт играющий. trick — уже лежащие карты [{seat,card}], ход за turn.
// cap: точность нужна только до cap взяток (на мизере больше трёх уже неважно)
export function solve(h, trick, turn, cap = 10) {
  H[0] = h[0]; H[1] = h[1]; H[2] = h[2];
  let all = h[0] | h[1] | h[2];
  for (const p of trick) all |= 1 << p.card;
  const cnt = popcount(h[turn]), top = Math.max(1, Math.min(cnt, cap));
  if (!trick.length) return lead(turn, cnt, 0, top);
  if (trick.length === 1) return second(trick[0].seat, cnt, trick[0].card, all, 0, top);
  const [x, y] = trick, w = beats(y.card, x.card);
  return third(y.seat, cnt, x.card >> 3, w ? y.card : x.card, w ? y.seat : x.seat, all, 0, top);
}
// То же после хода картой card
export function solveMove(h, trick, turn, card, cap = 10) {
  const g = [h[0], h[1], h[2]]; g[turn] &= ~(1 << card);
  const t = trick.concat({ seat: turn, card });
  if (t.length < 3) return solve(g, t, turn === 2 ? 0 : turn + 1, cap);
  let bc = t[0].card, bs = t[0].seat;
  for (const p of t.slice(1)) if (beats(p.card, bc)) { bc = p.card; bs = p.seat; }
  return (bs === DE ? 1 : 0) + solve(g, [], bs, cap);
}
export function popcount(x) {
  x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
