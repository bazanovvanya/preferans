import { choose } from './ai.js';
onmessage = e => {
  const { id, view, ms } = e.data;
  try { postMessage({ id, action: choose(view, ms) }); } catch (err) { postMessage({ id, error: String(err && err.stack || err) }); }
};
