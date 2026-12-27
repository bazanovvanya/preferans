// Предложение закончить розыгрыш. x — сколько из оставшихся взяток берёт сторона человека:
// на своей игре и распасах он сам, на висте — оба защитника вместе.
// Проверяется точным перебором по всем картам: соперник согласен, если игрой не получит больше.
import * as E from './engine.js';
import * as S from './solver.js';

export const remaining = st => 10 - st.tricks.length;
export const ourSide = st => !E.isRasp(st) && st.declarer !== 0;
export const canClaim = st => st.phase === 'play' && remaining(st) > 1 && !(E.talonLeads(st) && st.tricks.length < 2);

const masks = st => st.hands.map(S.mask);
// Примерный ход игры при точных ответах: нужен, чтобы поделить взятки внутри стороны
function playOut(st) {
  const s = structuredClone(st), D = s.declarer, rasp = E.isRasp(s), mis = E.isMisere(s), from = st.taken;
  while (s.phase === 'play') {
    const t = s.turn, legal = E.legalCards(s).sort((a, b) => E.rankOf(a) - E.rankOf(b)); let best = legal[0];
    if (legal.length > 1) {
      S.setup(rasp || mis ? 4 : E.trump(s), rasp ? t : D, rasp || mis);
      const up = !rasp && (t === D) !== mis; let bv = null; // up — ходящий хочет больше взяток играющему
      for (const c of legal) { const v = S.solveMove(masks(s), s.trick, t, c); if (bv === null || (up ? v > bv : v < bv)) { bv = v; best = c; } }
    }
    E.act(s, { type: 'play', card: best });
  }
  return s.taken.map((x, i) => x - from[i]);
}
function fit(a, b, total) { // подогнать две доли под нужную сумму
  while (a + b < total) a >= b ? a++ : b++;
  while (a + b > total) a >= b ? a-- : b--;
  return [a, b];
}
export function judge(st, x) {
  const R = remaining(st), rasp = E.isRasp(st), mis = E.isMisere(st), D = rasp ? 0 : st.declarer, side = ourSide(st);
  if (!canClaim(st) || !(x >= 0 && x <= R)) return { ok: false };
  S.setup(rasp || mis ? 4 : E.trump(st), D, rasp || mis);
  const v = S.solve(masks(st), st.trick, st.turn), d = side ? R - x : x; // взятки играющего: по расчёту и по предложению
  let ok;
  if (rasp || (mis && !side)) ok = d >= v;      // человек избегает взяток
  else if (!side) ok = d <= v;                  // человек играет
  else if (mis) ok = d <= v;                    // ловит мизер за двоих
  else ok = d >= v && (d === v || alone(st));   // вистует; партнёр-бот не даст отдать лишнее
  if (!ok) return { ok };
  const l = playOut(st), t = [0, 0, 0];
  if (side) { const o = 3 - D; t[D] = d; [t[0], t[o]] = fit(l[0], l[o], x); } else { t[0] = x; [t[1], t[2]] = fit(l[1], l[2], R - x); }
  return { ok, taken: t };
}
// человек распоряжается обеими руками защиты
const alone = st => { const p = 3 - st.declarer; return st.open && st.whist[p] !== 'whist'; };
