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
test('питер: гора и висты двойные, полуответственный вист', () => { assert.deepEqual(settle(E.PRESETS.piter.set, 1, [null, 'whist', 'pass'], [8, 1, 1]).mount, [0, 4, 0]); const s = settle(E.PRESETS.piter.set, 1, [null, 'whist', 'pass'], [5, 5, 0]); assert.equal(s.mount[0], 4); assert.equal(s.whists[1][0], 14); assert.equal(s.whists[2][0], 14); });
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

const rasp = (set, t) => settle({ stalingrad: false, ...set }, 'rasp', [null, null, null], t, -1);
test('распасы: ростовские висты, 0 взяток, цена и прогрессия', () => {
  const r = rasp(E.PRESETS.rostov.set, [1, 6, 3]); assert.deepEqual(r.mount, [0, 0, 0]); assert.deepEqual(r.whists[0], [0, 30, 15]);
  assert.deepEqual(rasp({ raspZero: 'mount' }, [0, 5, 5]).mount, [-1, 5, 5]); assert.deepEqual(rasp({ raspZero: 'none' }, [0, 5, 5]).pool, [0, 0, 0]);
  assert.deepEqual(rasp({ raspBase: 3 }, [2, 3, 5]).mount, [0, 3, 9]);
  const p = (o, row) => E.raspPrice({ settings: E.normalize(o), raspRow: row });
  assert.deepEqual([0, 1, 2, 3].map(x => p({ raspProg: 'arith' }, x)), [1, 2, 3, 3]); assert.deepEqual([0, 1, 2, 3].map(x => p({ raspProg: 'geom', raspSteps: 9 }, x)), [1, 2, 4, 8]); });
test('распасы: прикуп закрыт', () => { const s = game({ raspTalon: false }); for (let i = 0; i < 3; i++) E.act(s, { type: 'bid', bid: null }); assert.equal(E.legalCards(s).length, 10); assert.deepEqual(E.viewFor(s, 1).talon, []); for (let i = 0; i < 3; i++) E.act(s, { type: 'play', card: E.legalCards(s)[0] }); assert.equal(s.turn, s.tricks[0].winner); });
test('пересдача вместо распасов, тот же сдающий', () => { const s = game({ rasp: false, raspSameDealer: true }); for (let i = 0; i < 3; i++) E.act(s, { type: 'bid', bid: null }); assert.equal(s.phase, 'done'); assert.deepEqual(E.net(s), [0, 0, 0]); const d = s.dealer; E.nextDeal(s); assert.equal(s.dealer, d); });
test('выход из распасов по ступеням', () => { const s = game({ exit: [7, 8, 6], raspReset: 0 }); assert.deepEqual([0, 1, 2, 3, 4].map(r => { s.raspRow = r; return E.minBid(s); }), [0, 5, 10, 0, 0]); });
test('ответственность, консоляция, делёж вистов', () => {
  assert.deepEqual(settle({ resp: 0 }, 1, [null, 'whist', 'pass'], [8, 1, 1]).mount, [0, 0, 0]);
  assert.deepEqual(settle({ resp8: 'both' }, 11, [null, 'whist', 'whist'], [10, 0, 0]).mount, [0, 3, 3]);
  assert.equal(settle({ consolation: 'none' }, 6, [null, 'whist', 'pass'], [5, 4, 1]).whists[1][0], 20);
  const w = settle({ consolation: 'whisters', greedy: false }, 6, [null, 'whist', 'pass'], [5, 4, 1]).whists; assert.equal(w[1][0], 18); assert.equal(w[2][0], 10); });
test('торговля: без старшей руки, свободный мизер', () => {
  const s = game({ elderHold: false }); E.act(s, { type: 'bid', bid: 0 }); E.act(s, { type: 'bid', bid: 1 }); E.act(s, { type: 'bid', bid: null }); assert.ok(!E.legalBids(s).includes(1));
  const m = game({ misereFree: true }); E.act(m, { type: 'bid', bid: 0 }); E.act(m, { type: 'bid', bid: 1 }); E.act(m, { type: 'bid', bid: null }); assert.ok(E.legalBids(m).includes(E.MISERE)); });
test('полвиста выключено или без возврата; лёжа без вопроса', () => {
  const mk = o => { const s = game(o); Object.assign(s, { phase: 'whist', declarer: 0, contract: 1, turn: 1 }); E.act(s, { type: 'whist', what: 'pass' }); return s; };
  assert.ok(!E.legalWhist(mk({ half: false })).includes('half')); const a = mk({ halfReturn: false }); E.act(a, { type: 'whist', what: 'half' }); assert.equal(a.phase, 'done'); assert.equal(a.whists[2][0], 4);
  const b = mk({ whistMode: 'open', reveal: 'before' }); E.act(b, { type: 'whist', what: 'whist' }); assert.equal(b.phase, 'play'); assert.ok(E.revealed(b)); });
test('висты за прикуп', () => { const s = game({ talonBonus: true }); s.talon = C('Т♠ К♠'); Object.assign(s, { phase: 'whist', declarer: 0, contract: 1, turn: 1 }); E.act(s, { type: 'whist', what: 'pass' }); E.act(s, { type: 'whist', what: 'pass' }); assert.equal(s.whists[1][0], 2); assert.equal(s.whists[2][0], 2); });
test('лимит сдач, смена правил со следующей сдачи, без лимита пули', () => {
  const s = game({ rasp: false, dealLimit: 2 }); const pass = () => { for (let i = 0; i < 3; i++) E.act(s, { type: 'bid', bid: null }); }; pass(); assert.ok(!s.over); s.nextSettings = { ...s.settings, pool: 33 }; assert.equal(s.settings.pool, 10); E.nextDeal(s); assert.equal(s.settings.pool, 33); pass(); assert.ok(s.over);
  const n = game({ poolType: 'none' }); n.pool = [50, 50, 50]; Object.assign(n, { phase: 'whist', declarer: 0, contract: 1, turn: 1 }); E.act(n, { type: 'whist', what: 'pass' }); E.act(n, { type: 'whist', what: 'pass' }); assert.equal(n.pool[0], 52); assert.ok(!n.over); });
test('помощь по цене пули', () => { const s = game({ poolValue: 20 }); s.pool = [10, 4, 7]; Object.assign(s, { phase: 'whist', declarer: 0, contract: 1, turn: 1 }); E.act(s, { type: 'whist', what: 'pass' }); E.act(s, { type: 'whist', what: 'pass' }); assert.equal(s.whists[0][2], 40); });
test('старые сохранения и мусор в настройках', () => {
  const o = E.normalize({ convention: 'piter', pool: 20, progression: 3, exit: '677', consolation: false, tenCheck: false }); assert.equal(o.pool, 20); assert.equal(o.mountMult, 2); assert.equal(o.consolation, 'none'); assert.deepEqual(o.exit, [7, 7, 7]); assert.equal(o.tenCheck, false);
  assert.equal(E.normalize({ pool: NaN }).pool, 1); assert.equal(E.normalize({ raspSteps: 'x' }).raspSteps, 2); for (const p in E.PRESETS) assert.equal(E.presetOf(E.normalize({ ...E.PRESETS[p].set, pool: 7 })), p); assert.equal(E.presetOf(E.normalize({ raspBase: 9 })), ''); });

test('мизер бота: человек ловит за двоих с первого хода', () => {
  const mk = decl => { const s = game(); Object.assign(s, { phase: 'play', declarer: decl, contract: E.MISERE, open: true, turn: s.elder }); return s; };
  const s = game(); s.dealer = 1; E.deal(s); // первая рука — 2
  Object.assign(s, { phase: 'play', declarer: 1, contract: E.MISERE, open: true, turn: 2 }); assert.equal(E.controller(s), 0); assert.ok(E.viewFor(s, 0).hands[2]); assert.equal(E.viewFor(s, 0).hands[1], null);
  s.elder = s.turn = 1; assert.equal(E.controller(s), 1); assert.equal(E.viewFor(s, 1).hands[0], null); // играющий ходит, не видя защиты
  E.act(s, { type: 'play', card: E.legalCards(s)[0] }); assert.equal(E.controller(s), 0); assert.ok(E.viewFor(s, 0).hands[2]);
  const m = mk(0); m.elder = m.turn = 1; assert.equal(E.controller(m), 1); assert.ok(!E.revealed(m)); });

test('изменения за сдачу для пули', async () => {
  const { changes, pulka } = await import('../js/pulka.js');
  const s = game(); s.pool = [9, 4, 7]; s.log.push({ after: { pool: [9, 4, 7], mount: [0, 0, 0], whists: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] } });
  Object.assign(s, { phase: 'whist', declarer: 0, contract: 1, turn: 1 }); E.act(s, { type: 'whist', what: 'pass' }); E.act(s, { type: 'whist', what: 'pass' });
  const c = changes(s); assert.deepEqual(c.pool, [1, 0, 1]); assert.equal(c.whists[0][2], 10); assert.equal((pulka(s, true).match(/class="mark"/g) || []).length, 3); assert.ok(!pulka(s).includes('mark')); });
