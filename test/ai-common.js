import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../js/engine.js'; import { choose, sampleWorlds } from '../js/ai.js'; import { popcount } from '../js/solver.js';
export const run = (name, i) => test('боты доигрывают партию: ' + name, () => {
  const sets = [{}, { convention: 'piter', progression: 3, exit: '677' }, { stalingrad: false, tenCheck: false, exit: '678' }];
  { const s = sets[i]; const st = E.newGame({ pool: 4, ...s }); let g = 0;
    while (g++ < 60) { while (st.phase !== 'done') { const seat = E.controller(st), v = E.viewFor(st, seat);
        if (st.phase === 'play') for (const w of sampleWorlds(v, 3)) { assert.deepEqual(w.map(popcount), v.counts); assert.equal((w[0] & w[1]) | (w[1] & w[2]) | (w[0] & w[2]), 0); }
        E.act(st, choose(v, 5)); }
      assert.ok(Math.abs(E.net(st).reduce((a, b) => a + b)) < 1e-6); if (st.over) break; E.nextDeal(st); }
  }
});
