import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../js/engine.js'; import { judge, canClaim, remaining } from '../js/claim.js'; import { choose } from '../js/ai.js';
const C = s => s.split(' ').map(x => '♠♣♦♥'.indexOf(x.at(-1)) * 8 + E.RANKS.indexOf(x.slice(0, -1)));
const mk = (o, hands, taken) => { const s = E.newGame({}, () => 0.99); Object.assign(s, { phase: 'play', open: false, turn: 0, trick: [], taken, whist: [null, 'whist', 'whist'] }, o); s.hands = hands.map(C); s.tricks = Array(10 - s.hands[0].length).fill({ cards: [], winner: 0, ls: 0 }); return s; };
test('своя игра: лишнего не дают, меньше можно', () => {
  const s = mk({ declarer: 0, contract: 5 }, ['Т♠ К♠ 7♣', 'Д♠ 8♣ Т♦', '7♥ 9♣ К♦'], [4, 2, 1]);
  assert.equal(judge(s, 3).ok, false); const r = judge(s, 2); assert.ok(r.ok); assert.equal(r.taken[0], 2); assert.ok(judge(s, 0).ok);
  E.act(s, { type: 'claim', taken: r.taken }); assert.equal(s.phase, 'done'); assert.deepEqual(s.taken.reduce((a, b) => a + b), 10); assert.equal(s.taken[0], 6); assert.equal(s.log[0].played, true); });
test('мизер: моих больше нет', () => {
  assert.ok(judge(mk({ declarer: 0, contract: E.MISERE, whist: [null, null, null], open: true }, ['7♠ 7♣', '8♠ 8♣', '9♠ 9♣'], [0, 5, 3]), 0).ok);
  assert.equal(judge(mk({ declarer: 0, contract: E.MISERE, whist: [null, null, null], open: true }, ['Т♠ 7♣', '8♠ 8♣', '9♠ 9♣'], [0, 5, 3]), 0).ok, false); });
test('ловля мизера и вист', () => {
  const m = mk({ declarer: 1, contract: E.MISERE, whist: [null, null, null], open: true }, ['7♠ 8♣', 'Т♠ 7♣', '9♠ 9♣'], [5, 0, 3]); // Т♠ берёт одну
  assert.ok(judge(m, 1).ok); assert.ok(judge(m, 2).ok); assert.equal(judge(m, 0).ok, false);
  const w = mk({ declarer: 1, contract: 5 }, ['Т♣ 7♥', '7♣ К♥', '8♣ 8♥'], [2, 5, 1]);
  assert.equal(judge(w, 2).ok, false); assert.ok(judge(w, 1).ok); assert.equal(judge(w, 0).ok, false); // партнёр не согласен отдавать
});
test('распасы и запреты', () => {
  const r = mk({ declarer: -1, contract: 'rasp', whist: [null, null, null] }, ['7♠ 7♣', '8♠ 8♣', '9♠ 9♣'], [3, 3, 2]); assert.ok(judge(r, 0).ok); assert.ok(judge(r, 2).ok);
  const e = mk({ declarer: -1, contract: 'rasp', whist: [null, null, null] }, ['7♠ 7♣ 8♦ 9♦ 10♦ В♦ Д♦ К♦ Т♦', '8♠ 8♣ 7♥ 8♥ 9♥ 10♥ В♥ Д♥ К♥', '9♠ 9♣ 10♠ В♠ Д♠ К♠ Т♠ 10♣ В♣'], [1, 0, 0]); assert.equal(canClaim(e), false);
  assert.throws(() => E.act(r, { type: 'claim', taken: [1, 1, 1] })); });
test('случайные раздачи: сумма верна, расчёт быстрый', () => {
  let max = 0, n = 0; const end = performance.now() + 8000;
  while (performance.now() < end) { const st = E.newGame({}); while (st.phase !== 'done') { const seat = E.controller(st);
      if (seat === 0 && canClaim(st) && Math.random() < 0.3) { const t = performance.now(); let any = false; for (let x = 0; x <= remaining(st); x++) { const r = judge(st, x); if (r.ok) { any = true; n++; assert.equal(r.taken.reduce((a, b) => a + b), remaining(st)); assert.ok(r.taken.every(v => v >= 0)); } } assert.ok(any, 'какое-то число всегда приемлемо'); max = Math.max(max, (performance.now() - t) / (remaining(st) + 1)); }
      E.act(st, choose(E.viewFor(st, seat), 3, { skill: 0 })); } }
  console.log('предложений', n, 'худшее среднее мс', max | 0); });
