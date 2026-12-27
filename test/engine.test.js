import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../js/engine.js'; import * as S from '../js/solver.js';
const C = s => s.split(' ').map(x => '♠♣♦♥'.indexOf(x.at(-1)) * 8 + E.RANKS.indexOf(x.slice(0, -1)));
function game(set = {}) { const st = E.newGame({ stalingrad: false, ...set }, () => 0.99); return st; } // dealer=2, elder=0
// Подставить готовый результат розыгрыша и дойти до расчёта последней взяткой
function settle(set, contract, whist, taken, decl = 0) {
  const st = game(set); Object.assign(st, { phase: 'play', declarer: decl, contract, whist, open: false });
  const w = taken.findIndex(x => x > 0), t = taken.slice(); t[w]--;
  st.taken = t; st.tricks = Array(9).fill({ cards: [], winner: 0, ls: 0 });
  // w берёт последнюю: ходит с туза пик, остальные кладут пики
  st.turn = w; st.hands = [[], [], []]; st.hands[w] = [7]; st.hands[E.next(w)] = [0]; st.hands[E.next(E.next(w))] = [1];
  for (let i = 0; i < 3; i++) E.act(st, { type: 'play', card: st.hands[st.turn][0] });
  assert.equal(st.phase, 'done'); assert.ok(Math.abs(E.net(st).reduce((a, b) => a + b)) < 1e-9); return st;
}
test('шестерная сыграна, один вист', () => { const s = settle({}, 1, [null, 'whist', 'pass'], [6, 3, 1]); assert.deepEqual(s.pool, [2, 0, 0]); assert.equal(s.whists[1][0], 8); assert.equal(s.whists[2][0], 0); });
test('подсад: гора, висты и консоляция', () => { const s = settle({}, 6, [null, 'whist', 'pass'], [5, 4, 1]); assert.equal(s.mount[0], 8); assert.equal(s.whists[1][0], 5 * 4 + 8); assert.equal(s.whists[2][0], 8); });
test('недобор вистующих на шестерной', () => {
  assert.deepEqual(settle({}, 1, [null, 'whist', 'pass'], [8, 1, 1]).mount, [0, 4, 0]);
  assert.deepEqual(settle({}, 1, [null, 'whist', 'whist'], [7, 3, 0]).mount, [0, 0, 2]);
  assert.deepEqual(settle({}, 1, [null, 'whist', 'whist'], [9, 0, 1]).mount, [0, 4, 2]); });
test('на восьмерной отвечает второй вистующий', () => assert.deepEqual(settle({}, 11, [null, 'whist', 'whist'], [10, 0, 0]).mount, [0, 0, 6]));
test('мизер', () => { assert.deepEqual(settle({}, E.MISERE, [null, null, null], [0, 6, 4]).pool, [10, 0, 0]); assert.equal(settle({}, E.MISERE, [null, null, null], [2, 4, 4]).mount[0], 20); });
test('распасы с амнистией', () => { const s = settle({}, 'rasp', [null, null, null], [3, 5, 2], -1); assert.deepEqual(s.mount, [1, 3, 0]); assert.deepEqual(settle({}, 'rasp', [null, null, null], [0, 5, 5], -1).pool, [1, 0, 0]); });
test('питер: гора и висты двойные, полуответственный вист', () => { assert.deepEqual(settle({ convention: 'piter' }, 1, [null, 'whist', 'pass'], [8, 1, 1]).mount, [0, 4, 0]); const s = settle({ convention: 'piter' }, 1, [null, 'whist', 'pass'], [5, 5, 0]); assert.equal(s.mount[0], 4); assert.equal(s.whists[1][0], 14); assert.equal(s.whists[2][0], 14); });
test('американская помощь', () => {
  const s = game(); s.pool = [9, 4, 7]; Object.assign(s, { phase: 'whist', declarer: 0, contract: 1, turn: 1 });
  E.act(s, { type: 'whist', what: 'pass' }); E.act(s, { type: 'whist', what: 'pass' });
  assert.deepEqual(s.pool, [10, 4, 8]); assert.equal(s.whists[0][2], 10); assert.ok(Math.abs(E.net(s).reduce((a, b) => a + b)) < 1e-9); });
test('полвиста и возврат первого', () => {
  const mk = () => { const s = game(); Object.assign(s, { phase: 'whist', declarer: 0, contract: 1, turn: 1 }); E.act(s, { type: 'whist', what: 'pass' }); assert.ok(E.legalWhist(s).includes('half')); E.act(s, { type: 'whist', what: 'half' }); assert.equal(s.turn, 1); return s; };
  const a = mk(); E.act(a, { type: 'whist', what: 'pass' }); assert.equal(a.whists[2][0], 4); assert.equal(a.pool[0], 2);
  const b = mk(); E.act(b, { type: 'whist', what: 'whist' }); assert.equal(b.phase, 'openclose'); assert.equal(b.turn, 1); assert.equal(b.whist[2], 'pass'); });
test('торговля: старшая рука держит, мизер кабальный', () => {
  const s = game(); assert.equal(s.elder, 0);
  E.act(s, { type: 'bid', bid: 0 }); assert.ok(!E.legalBids(s).includes(0)); assert.ok(E.legalBids(s).includes(E.MISERE)); E.act(s, { type: 'bid', bid: 1 }); E.act(s, { type: 'bid', bid: null });
  assert.ok(E.legalBids(s).includes(1)); assert.ok(!E.legalBids(s).includes(E.MISERE));
  E.act(s, { type: 'bid', bid: 1 }); assert.ok(!E.legalBids(s).includes(1));
  const m = game(); E.act(m, { type: 'bid', bid: E.MISERE }); assert.equal(E.legalBids(m).filter(x => x !== null)[0], 15); E.act(m, { type: 'bid', bid: 15 }); E.act(m, { type: 'bid', bid: null }); assert.deepEqual(E.legalBids(m), [null]); });
test('распасы: масть задаёт прикуп, три хода за первой рукой', () => {
  const s = game(); for (let i = 0; i < 3; i++) E.act(s, { type: 'bid', bid: null });
  for (let t = 0; t < 3; t++) { assert.equal(s.turn, s.elder); if (t < 2) { const ls = E.suitOf(s.talon[t]); if (s.hands[s.turn].some(c => E.suitOf(c) === ls)) assert.ok(E.legalCards(s).every(c => E.suitOf(c) === ls)); } for (let i = 0; i < 3; i++) E.act(s, { type: 'play', card: E.legalCards(s)[0] }); } });
test('обязаловка: масть, потом козырь', () => { const s = game(); Object.assign(s, { phase: 'play', contract: 3, declarer: 1, turn: 0, trick: [{ seat: 2, card: C('Т♠')[0] }] }); s.hands[0] = C('7♥ Т♣'); assert.deepEqual(E.legalCards(s), C('7♥')); s.hands[0] = C('7♥ 8♠'); assert.deepEqual(E.legalCards(s), C('8♠')); });
test('чужие карты в view скрыты', () => { const s = game(), v = E.viewFor(s, 1); assert.equal(v.hands[0], null); assert.equal(v.talon, null); assert.ok(!('dealt' in v)); });
test('решатель совпадает с полным перебором', () => {
  const brute = (h, trick, turn, tr, D, mis) => { if (!trick.length && !h[0].length) return 0; const ls = trick.length ? trick[0].card >> 3 : -1; let m = h[turn].filter(c => c >> 3 === ls); if (!m.length) m = ls < 0 ? h[turn] : h[turn].filter(c => c >> 3 === tr); if (!m.length) m = h[turn]; let best = null;
    for (const c of m) { const g = h.map((x, i) => i === turn ? x.filter(y => y !== c) : x), t = trick.concat({ seat: turn, card: c }); let v; if (t.length === 3) { const w = E.trickWinner(t, tr); v = (w === D) + brute(g, [], w, tr, D, mis); } else v = brute(g, t, (turn + 1) % 3, tr, D, mis); if (best === null || ((turn === D) !== mis ? v > best : v < best)) best = v; } return best; };
  for (let i = 0; i < 300; i++) { const d = E.shuffled(), h = [0, 4, 8].map(k => d.slice(k, k + 4)), tr = i % 5, D = i % 3, mis = i % 5 === 4 && i % 2 === 0, turn = (i >> 2) % 3; S.setup(tr, D, mis); assert.equal(S.solve(h.map(S.mask), [], turn), brute(h, [], turn, tr, D, mis)); } });
