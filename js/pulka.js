// Классическая пуля на троих: у центра гора, дальше пуля, по краю висты.
// Висты на соседа пишутся в той части полосы, которая ближе к нему.
const C = [180, 172], W = 176, T = 168, B = 160, S1 = .72, S2 = .42;
const COL = ['#ffffff', '#e8734a', '#6c6be0'];
const pt = (x, y, s = 1) => `${(C[0] + x * s).toFixed(1)},${(C[1] + y * s).toFixed(1)}`;
const rect = s => `<path d="M${pt(-W, -T, s)}L${pt(W, -T, s)}L${pt(W, B, s)}L${pt(-W, B, s)}Z"/>`;
const n = x => String(Math.round(x * 10) / 10).replace('-', '−').replace('.', ',');

// история одной клетки: только изменения, последнее значение — текущее
function trail(log, now, pick) {
  const r = [];
  for (const x of log) if (x.after) { const v = pick(x.after); if (v !== (r.length ? r[r.length - 1] : 0)) r.push(v); }
  if (now !== (r.length ? r[r.length - 1] : 0)) r.push(now);
  return r.map(n);
}
function column(v, x, y0, y1) { // записи сверху вниз
  const max = Math.floor((y1 - y0) / 16), a = v.length > max ? ['…', ...v.slice(1 - max)] : v, top = (y0 + y1) / 2 - (a.length - 1) * 8 + 5;
  return a.map((t, i) => `<text x="${x}" y="${top + i * 16}" ${i === a.length - 1 ? 'class="now"' : ''}>${t}</text>`).join('');
}
function line(v, x0, x1, y) { // записи слева направо
  const w = t => t.length * 8.5 + 9; let a = [], sum = 0, i = v.length - 1;
  for (; i >= 0 && sum + w(v[i]) < x1 - x0 - (i ? 14 : 0); i--) { a.unshift(v[i]); sum += w(v[i]); }
  if (i >= 0) { a.unshift('…'); sum += 14; }
  let x = (x0 + x1) / 2 - sum / 2;
  return a.map((t, j) => { const q = t === '…' ? 14 : w(t), s = `<text x="${(x + q / 2).toFixed(1)}" y="${y + 5}" ${j === a.length - 1 ? 'class="now"' : ''}>${t}</text>`; x += q; return s; }).join('');
}
const dot = (i, x, y) => `<circle class="dot" cx="${x}" cy="${y}" r="4.5" fill="${COL[i]}"/>`;

// места: 0 — снизу, 1 — слева, 2 — справа
export function pulka(st) {
  const P = i => trail(st.log, st.pool[i], a => a.pool[i]), M = i => trail(st.log, st.mount[i], a => a.mount[i]), V = (i, j) => trail(st.log, st.whists[i][j], a => a.whists[i][j]);
  const wm = (1 + S1) / 2, pm = (S1 + S2) / 2, yT = C[1] - T, yB = C[1] + B;
  const lim = st.settings.poolType === 'none' ? '∞' : st.settings.pool;
  let s = `<svg class="pulka" viewBox="0 0 360 336" role="img" aria-label="Пуля"><g class="ln">${rect(1)}${rect(S1)}${rect(S2)}`;
  s += `<path d="M${pt(0, 0)}L${pt(0, -T)}M${pt(0, 0)}L${pt(-W, B)}M${pt(0, 0)}L${pt(W, B)}"/>`; // границы игроков
  s += `<path d="M${pt(0, B, S1)}L${pt(0, B)}M${pt(-W, -T, S1)}L${pt(-W, -T)}M${pt(W, -T, S1)}L${pt(W, -T)}"/>`; // деление вистов
  s += `<circle cx="${C[0]}" cy="${C[1]}" r="21"/></g><text class="lim" x="${C[0]}" y="${C[1] + 6}">${lim}</text>`;
  // снизу
  const yw = C[1] + B * wm, x1 = C[0] - W * S1, x2 = C[0] + W * S1;
  s += dot(1, x1 - 12, yw + 10) + dot(2, x2 + 12, yw + 10) + line(V(0, 1), x1, C[0] - 4, yw) + line(V(0, 2), C[0] + 4, x2, yw);
  s += line(P(0), C[0] - W * S2, C[0] + W * S2, C[1] + B * pm) + line(M(0), C[0] - 40, C[0] + 40, C[1] + 47);
  // по бокам
  for (const [i, k, o] of [[1, -1, 2], [2, 1, 1]]) {
    s += dot(0, C[0] + k * W * wm, yB - 58) + column(V(i, 0), C[0] + k * W * wm, yT + 52, yB - 66);
    const a = C[0] + k * 6, b = C[0] + k * W * S1;
    s += dot(o, C[0] + k * 12, yT + 24) + line(V(i, o), Math.min(a, b) + (k > 0 ? 12 : 0), Math.max(a, b) - (k < 0 ? 12 : 0), yT + 24);
    s += column(P(i), C[0] + k * W * pm, C[1] - T * S2, C[1] + B * S2 - 8) + column(M(i), C[0] + k * 48, C[1] - T * S2 + 4, C[1] + 30);
  }
  return s + '</svg>';
}
