import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../js/engine.js'; import { choose, sampleWorlds } from '../js/ai.js'; import { popcount } from '../js/solver.js';
const OPT = { poolType: ['each', 'sum', 'none'], poolValue: [10, 20], mountMult: [1, 2], whistMult: [1, 2], whistMode: ['choice', 'open', 'closed'], reveal: ['after', 'before'], resp: [0, 0.5, 1], resp8: ['second', 'both'], consolation: ['both', 'whisters', 'none'], raspProg: ['none', 'arith', 'geom'], raspZero: ['pool', 'mount', 'none'], raspTo: ['mount', 'whists'], exit: [[6, 6, 6], [7, 8, 9], [10, 10, 10]] };
const randomRules = () => { const r = {}; for (const k in E.DEFAULTS) { const o = OPT[k] || (typeof E.DEFAULTS[k] === 'boolean' ? [true, false] : null); if (o) r[k] = o[Math.floor(Math.random() * o.length)]; } return r; };
export const run = (name, i) => test('боты доигрывают партию: ' + name, () => {
  const sets = [{}, E.PRESETS.piter.set, { stalingrad: false, tenCheck: false, exit: [7, 8, 8] }, E.PRESETS.rostov.set, null, null];
  { const s = sets[i] || randomRules(); const st = E.newGame({ pool: 4, ...s }); let g = 0;
    while (g++ < (sets[i] ? 60 : 12)) { if (!sets[i]) st.nextSettings = { ...randomRules(), pool: 30, dealLimit: 0 }; while (st.phase !== 'done') { const seat = E.controller(st), v = E.viewFor(st, seat);
        if (st.phase === 'play') for (const w of sampleWorlds(v, 3)) { assert.deepEqual(w.map(popcount), v.counts); assert.equal((w[0] & w[1]) | (w[1] & w[2]) | (w[0] & w[2]), 0); }
        E.act(st, choose(v, 5, { skill: i % 2, bold: g % 3 - 1 })); }
      assert.ok(Math.abs(E.net(st).reduce((a, b) => a + b)) < 1e-6); if (st.over) break; E.nextDeal(st); }
  }
});
