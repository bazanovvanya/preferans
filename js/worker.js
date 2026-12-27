import { choose } from './ai.js';
onmessage = e => {
  const { id, view, ms, skill } = e.data;
  try { postMessage({ id, action: choose(view, ms, skill) }); } catch (err) { postMessage({ id, error: String(err && err.stack || err) }); }
};
