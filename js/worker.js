import { choose } from './ai.js';
import { judge } from './claim.js';
onmessage = e => {
  const { id, view, ms, skill, claim } = e.data;
  try { postMessage({ id, action: claim ? judge(claim.st, claim.x) : choose(view, ms, skill) }); } catch (err) { postMessage({ id, error: String(err && err.stack || err) }); }
};
