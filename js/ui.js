import * as E from './engine.js';
import { VIEW, BOTS, RULES, OPT_DEF, formHTML, readField, esc } from './settings.js';
import { canClaim, ourSide, remaining } from './claim.js';
import { pulka, changes } from './pulka.js';
const $ = s => document.querySelector(s), KEY = 'pref-game', OPT = 'pref-opt', RUL = 'pref-rules', SETS = 'pref-sets';
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим: играем без сохранения */ } };
const opt = { ...OPT_DEF, ...load(OPT) };
if ('speed' in opt) { opt.pace = [1100, 600, 250][opt.speed] ?? 600; delete opt.speed; save(OPT, opt); }
const NAMES = ['Ты', '', ''];
const names = () => { NAMES[1] = esc(opt.name1); NAMES[2] = esc(opt.name2); }; names();
const plain = i => (i ? opt['name' + i] : 'Ты');
let st = load(KEY), sel = [], hold = null, holdT = 0, epoch = 0, busy = false, seen = '', hinted = null, wait = 0;
let draft = E.normalize(load(RUL) || (st && st.settings) || {}); // правила для следующей партии
if (!st || st.v !== 1 || !st.phase) st = E.newGame(draft);
st.settings = E.normalize(st.settings);
save(KEY, st);

// ---- бот в отдельном потоке ----
let worker, calls = new Map(), id = 0;
function boot() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => { const c = calls.get(e.data.id); calls.delete(e.data.id); if (c) e.data.error ? c.no(new Error(e.data.error)) : c.ok(e.data.action); };
  worker.onerror = e => { for (const c of calls.values()) c.no(new Error(e.message || 'worker')); calls.clear(); };
}
boot();
const think = (seat, ms = 450) => new Promise((ok, no) => { calls.set(++id, { ok, no }); worker.postMessage({ id, view: E.viewFor(st, seat), ms, skill: seat ? { skill: opt['skill' + seat], bold: opt['bold' + seat] } : { skill: 2 } }); });
const askClaim = x => new Promise((ok, no) => { calls.set(++id, { ok, no }); worker.postMessage({ id, claim: { st, x } }); });
const sleep = ms => new Promise(r => { wait = setTimeout(r, ms); skip = () => { clearTimeout(wait); r(); }; });
let skip = null, screen = 'home', lvl = 0, shownDeal = '', choice = { deal: '', what: '' }, offer = 0, refused = ''; // offer: 0 — закрыто, иначе число взяток в предложении
const pace = () => opt.pace;
const holdTime = () => (opt.hold < 0 ? 1e9 : opt.hold);

// ---- рисование ----
const rk = i => (opt.ranks === 'ru' ? E.RANKS : ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'])[i];
const G = E.SUITS.map((x, i) => (i < 4 ? x + '\uFE0E' : x)); // текстовые масти, не эмодзи
const suit = s => (s === 4 ? 'БК' : `<span class="s${s}">${G[s]}</span>`);
const ICON = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  book: '<path d="M12 6c-2-1.6-5-2-8-1.500v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500v-13C17 4 14 4.400 12 6zM12 6v13"/>', play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  bulb: '<path d="M9 18h6M10 21h4M8.500 15A6.500 6.500 0 1 1 15.500 15c-.6.500-.8 1.200-.8 2h-5.400c0-.8-.2-1.500-.8-2z"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const av = (i, extra = '') => `<div class="av a${i}">${i ? NAMES[i].startsWith('&') ? '•' : NAMES[i][0].toUpperCase() : 'Ты'}${extra}</div>`;
const bid = b => (b === null ? 'пас' : b === 'rasp' ? 'распасы' : b === 'pass' ? 'пересдача' : b === E.MISERE ? 'мизер' : E.level(b) + suit(E.trumpOf(b)));
const SN = ['пик', 'треф', 'бубен', 'червей'], RN = ['семь', 'восемь', 'девять', 'десять', 'валет', 'дама', 'король', 'туз'];
function card(c, cls = '', tag = 'div', attr = '') {
  const s = E.suitOf(c), r = rk(E.rankOf(c));
  return `<${tag} class="card s${s} ${cls}" ${attr} aria-label="${RN[E.rankOf(c)]} ${SN[s]}"><span class="r ${r === '10' ? 'ten' : ''}">${r}</span><span class="s">${G[s]}</span><span class="c">${G[s]}</span></${tag}>`;
}
const ORD = [0, 2, 1, 3];
function sorted(h) {
  let o = opt.suits === 'rank' ? [0, 1, 2, 3] : ORD;
  if (opt.trumpFirst && typeof st.contract === 'number' && E.trump(st) < 4) { const t = E.trump(st); o = opt.suits === 'rank' ? [t, ...o.filter(x => x !== t)] : [0, 1, 2, 3].map(i => ORD[(ORD.indexOf(t) + i) % 4]); }
  return h.slice().sort((a, b) => o.indexOf(E.suitOf(a)) - o.indexOf(E.suitOf(b)) || (opt.asc ? a - b : b - a));
}
const cardW = () => (innerHeight <= 700 ? [52, 58, 58] : [54, 62, 72])[opt.size];
const WH = { pass: 'пас', whist: 'вист', half: 'полвиста', check: 'проверяет' };
function status(i) {
  const chip = x => `<span class="chip">${x}</span>`;
  if (st.phase === 'bid') { const b = st.bids.filter(x => x.seat === i).pop(); return b ? chip(bid(b.bid)) : i === st.elder ? 'первая рука' : i === st.dealer ? (i ? 'сдаёт' : 'сдаёшь') : ''; }
  if (i === st.declarer) return `${i ? 'играет' : 'играешь'} ${chip(bid(st.contract ?? st.cur))}`;
  return st.whist[i] ? chip(WH[st.whist[i]]) : '';
}
const mine = () => !hold && !busy && st.phase !== 'done' && E.controller(st) === 0;
// спасовал, а вистующий бот играет лёжа: от человека уже ничего не зависит
const idle = () => st.phase === 'play' && st.open && st.declarer > 0 && st.whist[0] === 'pass';
const dealKey = () => st.dealNo + ':' + st.dealt[0].join();
const watching = () => (choice.deal === dealKey() ? choice.what : opt.pass);
const dual = () => st.phase === 'play' && E.revealed(st) && st.declarer > 0 && partnerCtl();
function partnerCtl() { const p = E.defenders(st).find(s => s !== 0), w = E.defenders(st).filter(s => st.whist[s] === 'whist'); return w.length === 1 ? w[0] === 0 && p : p; }

function handHTML(seat, active, flat) {
  const h = sorted(st.hands[seat]), pick = active && ['play', 'discard'].includes(st.phase), legal = active && st.phase === 'play' ? E.legalCards(st) : h;
  const W = Math.min(innerWidth, 560) - 28, cw = cardW(), step = h.length > 1 ? Math.min(cw * .72, (W - cw) / (h.length - 1)) : cw, mid = (h.length - 1) / 2, k = flat ? 0 : 1;
  return `<div class="hand" style="--ov:${(step - cw).toFixed(1)}px">` + h.map((c, i) => {
    const d = i - mid, a = d * 1.5 * k, y = d * d * 0.42 * k;
    return card(c, (sel.includes(c) ? 'sel ' : '') + (active && opt.dim && !legal.includes(c) ? 'no' : ''), 'button', `style="--a:${a.toFixed(1)}deg;--y:${y.toFixed(1)}px;--i:${i}" ` + (pick && legal.includes(c) ? `data-c="${c}"` : 'tabindex="-1"'));
  }).join('') + '</div>';
}
// открытая рука соперника — настоящими картами во всю ширину
function openHand(i) {
  const h = sorted(st.hands[i]), W = Math.min(innerWidth, 560) - 28 - 12, cw = 46, step = h.length > 1 ? Math.min(cw + 3, (W - cw) / (h.length - 1)) : cw;
  return `<div class="ohand o${i}" style="--ov:${(step - cw).toFixed(1)}px" aria-label="Карты: ${NAMES[i]}">${h.map(c => card(c)).join('')}</div>`;
}
function render() {
  document.body.classList.toggle('four', opt.four);
  document.body.dataset.cloth = opt.cloth;
  const css = document.documentElement.style;
  $('meta[name=theme-color]').content = css.backgroundColor = getComputedStyle(document.body).getPropertyValue('--deep').trim();
  css.setProperty('--cw', cardW() + 'px'); css.setProperty('--ch', Math.round(cardW() * 1.45) + 'px');
  $('#home').hidden = screen !== 'home'; $('#app').hidden = screen !== 'game';
  if (screen === 'home') { renderHome(); return; }
  const me = mine(), done = st.phase === 'done', rev = E.revealed(st), turn = hold || done ? -1 : st.turn, D = st.declarer;
  let top = `Сдача ${st.dealNo}`;
  if (E.isRasp(st)) top = `<b>Распасы</b><span>по ${E.raspPrice(st)}${st.settings.raspTo === 'whists' ? '×' + st.settings.raspWhist : ''}</span>`;
  else if (st.contract === 'pass') top = '<b>Пересдача</b>';
  else if (D >= 0) top = `<b>${bid(st.contract ?? st.cur)}</b><span>${D ? NAMES[D] : 'играешь ты'}${st.phase === 'play' ? `<br>${E.isMisere(st) ? 'взято ' + st.taken[D] : st.taken[D] + ' из ' + E.level(st.contract)}` : ''}</span>`;
  $('#contract').innerHTML = top;
  $('#bHome').innerHTML = icon('home'); $('#bScore').innerHTML = `<small>счёт</small>${sgn(E.net(st)[0])}`;
  const two = dual();
  const badge = i => (st.taken[i] ? `<em aria-label="взяток ${st.taken[i]}">${st.taken[i]}</em>` : '');
  $('#opps').innerHTML = [1, 2].map(i => {
    const h = st.hands[i], show = (rev && i !== D) || done;
    const cards = two === i || (show && h.length) ? '' : `<div class="mini">${'<i></i>'.repeat(h.length)}</div>`;
    return `<div class="opp ${turn === i ? 'on' : ''}"><div class="who">${av(i, badge(i))}<div class="info"><b>${NAMES[i]}</b><span class="st">${status(i)}</span></div></div>${cards}</div>`;
  }).join('') + [1, 2].filter(i => i !== D && i !== two && rev && !done && st.hands[i].length).map(i => openHand(i)).join('');
  $('#table').innerHTML = tableHTML(me);
  $('#panel').innerHTML = panelHTML(me);
  let h = '';
  if (two) h += `<div class="${me && st.turn !== two ? 'rest' : ''}">${handHTML(two, me && st.turn === two, true)}</div>`;
  h += `<div class="me ${turn === 0 ? 'on' : ''}">${av(0, badge(0))}<div class="info"><span class="st" id="mySt">${hinted || status(0)}</span></div>${me && opt.hints && st.phase !== 'talon' ? `<button class="hint" data-a="hint" aria-label="Подсказка">${icon('bulb')}${st.phase === 'play' ? '' : 'Подсказка'}</button>` : ''}${me && canClaim(st) && refused !== trickNo() ? `<button class="hint" data-a="offer" aria-expanded="${!!offer}">Предложить</button>` : ''}</div>`;
  h += `<div class="${two && me && st.turn !== 0 ? 'rest' : ''}">` + handHTML(0, me && (st.phase !== 'play' || st.turn === 0), !!two) + '</div>';
  const key = dealKey(), fresh = key !== shownDeal && st.phase === 'bid'; shownDeal = key;
  $('#hands').className = fresh ? 'dealt' : ''; $('#hands').innerHTML = h;
  if (fresh) setTimeout(() => { $('#hands').className = ''; }, 750);
  seen = trickKey(hold || st.trick);
}
// выбор карты без полной перерисовки, чтобы она плавно поднималась
function paintSel() {
  document.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('sel', sel.includes(+b.dataset.c)));
  const d = $('[data-a=discard]'); if (d) d.disabled = sel.length !== 2;
  if ($('#mySt')) $('#mySt').innerHTML = hinted || status(0);
}
const trickKey = t => t.map(p => p.card).join();
function tableHTML(me) {
  const ph = st.phase;
  if (ph === 'bid') return st.cur === null ? '' : `<div class="now">сейчас<b>${bid(st.cur)}</b>${st.curBy ? NAMES[st.curBy] : 'твоя заявка'}</div>`;
  if (ph === 'talon' || (ph === 'discard' && !me)) return `<div class="tal">${st.talon.map(c => card(c)).join('')}</div>`;
  if (ph === 'whist' || ph === 'openclose') return `<div class="now">${st.declarer ? NAMES[st.declarer] + ' играет' : 'ты играешь'}<b>${bid(st.contract)}</b></div>`;
  if (ph === 'play' || hold) {
    const t = hold || st.trick, last = st.tricks[st.tricks.length - 1], n = st.tricks.length - (hold ? 1 : 0), old = seen.split(',');
    const tal = E.talonLeads(st) && n < 2 ? `<div class="tal">прикуп${card(st.talon[n])}</div>` : '';
    return `<div class="trow">${tal}<div class="trick">${t.map(p => card(p.card, `p${p.seat} ${old.includes(String(p.card)) ? '' : 'new'} ${hold && last.winner === p.seat ? 'win' : ''}`)).join('')}</div></div>`;
  }
  return '';
}
function panelHTML(me) {
  if (idle()) {
    if (watching() === 'ask') return '<div class="row"><button class="btn" data-g="watch">Смотреть</button><button class="btn pri" data-g="skip">Сразу итог</button></div>';
    return `<div class="row"><button class="btn" data-g="skip" ${watching() === 'skip' ? 'disabled' : ''}>${watching() === 'skip' ? 'Считаю…' : 'Сразу итог'}</button></div>`;
  }
  if (!me) return '';
  if (offer && canClaim(st)) return offerHTML();
  const ph = st.phase;
  if (ph === 'bid') return bidPad(E.legalBids(st), true);
  if (ph === 'talon') return '<div class="row"><button class="btn pri" data-a="take">Взять прикуп</button></div>';
  if (ph === 'discard') return `<div class="row"><button class="btn pri" data-a="discard" ${sel.length === 2 ? '' : 'disabled'}>${st.cur === E.MISERE ? 'Снести и играть мизер' : 'Снести две карты'}</button></div>`;
  if (ph === 'contract') return bidPad(Array.from({ length: 25 }, (_, b) => b).filter(b => b >= st.cur), false);
  if (ph === 'whist') { const l = E.legalWhist(st); return `<div class="row"><button class="btn" data-w="pass">Пас</button>${l.includes('half') ? '<button class="btn" data-w="half">Полвиста</button>' : ''}<button class="btn pri" data-w="whist">Вист</button></div>`; }
  if (ph === 'openclose') return '<div class="row"><button class="btn" data-o="0">Стоя</button><button class="btn pri" data-o="1">Лёжа</button></div>';
  return '';
}
const trickNo = () => dealKey() + st.tricks.length;
const tricksWord = k => (k % 10 === 1 && k !== 11 ? 'взятку' : k % 10 > 1 && k % 10 < 5 ? 'взятки' : 'взяток');
function offerHTML() {
  const R = remaining(st), we = ourSide(st); offer = Math.min(R - 1, Math.max(1, offer));
  return `<div class="offer"><div class="row"><button class="btn" data-x="0">${we ? 'Наших' : 'Моих'} больше нет</button><button class="btn" data-x="${R}">Остальные ${we ? 'наши' : 'мои'}</button></div>
  <div class="row"><button class="btn sq" data-n="-1" aria-label="меньше" ${offer > 1 ? '' : 'disabled'}>−</button><button class="btn pri" data-x="${offer}">${we ? 'Берём' : 'Беру'} ${offer} ${tricksWord(offer)}</button><button class="btn sq" data-n="1" aria-label="больше" ${offer < R - 1 ? '' : 'disabled'}>+</button></div></div>`;
}
async function propose(x) {
  const ep = epoch, key = trickNo() + st.trick.length; offer = 0; busy = true; hinted = '…'; render();
  let r = { ok: false }; try { r = await askClaim(x); } catch (e) { console.error(e); }
  if (ep !== epoch || key !== trickNo() + st.trick.length) return;
  busy = false; hinted = null;
  if (r.ok) { doAct({ type: 'claim', taken: r.taken }); return loop(); }
  refused = trickNo(); hinted = '<span class="chip">не согласны</span>'; render();
}
// Сначала уровень, потом масть: две строки крупных кнопок вместо таблицы из 25
function bidPad(legal, pass) {
  const games = legal.filter(b => b !== null && b !== E.MISERE), levels = [...new Set(games.map(E.level))];
  if (!levels.includes(lvl)) lvl = levels[0] || 0;
  let h = '';
  if (levels.length) {
    h += `<div class="lv" role="group" aria-label="Сколько взяток">${[6, 7, 8, 9, 10].map(l => `<button data-l="${l}" aria-pressed="${l === lvl}" ${levels.includes(l) ? '' : 'disabled'}>${l}</button>`).join('')}</div>`;
    h += `<div class="su">${[0, 1, 2, 3, 4].map(t => { const b = (lvl - 6) * 5 + t; return `<button data-b="${b}" aria-label="${E.bidName(b)}" ${games.includes(b) ? '' : 'disabled'}>${suit(t)}</button>`; }).join('')}</div>`;
  }
  if (pass) h += `<div class="row"><button class="btn" data-b="pass">Пас</button>${legal.includes(E.MISERE) ? '<button class="btn" data-b="mis">Мизер</button>' : ''}</div>`;
  return h;
}
// ---- ход игры ----
function doAct(a) {
  const n = st.tricks.length; hinted = null; sel = []; offer = 0;
  E.act(st, a); save(KEY, st);
  if (st.tricks.length > n) hold = st.tricks[n].cards;
}
async function loop() {
  const ep = ++epoch; // живёт только последний цикл
  for (;;) {
    if (idle() && watching() === 'ask') { hold = null; busy = true; render(); return; }
    if (idle() && watching() === 'skip') {
      hold = null; busy = true; render();
      while (st.phase === 'play') {
        let a; try { a = await think(E.controller(st), 60); } catch (err) { console.error(err); a = fallback(); }
        if (ep !== epoch) return;
        try { doAct(a); } catch (err) { console.error(err); doAct(fallback()); }
      }
      hold = null;
    }
    if (hold) {
      busy = false; render(); await sleep(holdTime()); if (ep !== epoch) return;
      const tr = $('.trick'); if (tr) { tr.classList.add('to' + st.tricks[st.tricks.length - 1].winner); await sleep(200); if (ep !== epoch) return; }
      hold = null;
    }
    if (st.phase === 'done') { render(); showResult(); return; }
    const c = E.controller(st);
    if (c === 0) {
      busy = false;
      if (st.phase === 'play' && (st.tricks.length === 9 || (opt.autoOne && E.legalCards(st).length === 1))) { busy = true; render(); await sleep(250); if (ep !== epoch) return; doAct({ type: 'play', card: E.legalCards(st)[0] }); continue; }
      render(); return;
    }
    busy = true; render();
    const long = st.phase === 'talon' || (st.phase === 'discard'), t = sleep(long ? pace() + 900 : pace());
    let a;
    try { a = await think(c); } catch (err) { console.error(err); if (ep !== epoch) return; a = fallback(); }
    await t; if (ep !== epoch) return;
    try { doAct(a); } catch (err) { console.error(err); doAct(fallback()); }
  }
}
// если бот вдруг сломался, партия не должна зависнуть
function fallback() {
  switch (st.phase) {
    case 'bid': return { type: 'bid', bid: null };
    case 'talon': return { type: 'take' };
    case 'discard': return { type: 'discard', cards: st.hands[st.declarer].slice().sort((a, b) => E.rankOf(a) - E.rankOf(b)).slice(0, 2) };
    case 'contract': return { type: 'contract', bid: st.cur };
    case 'whist': return { type: 'whist', what: 'pass' };
    case 'openclose': return { type: 'openclose', open: true };
    default: return { type: 'play', card: E.legalCards(st)[0] };
  }
}
function user(a) { if (!mine()) return; doAct(a); loop(); }
async function hint() {
  const ep = epoch, key = JSON.stringify([st.dealNo, st.phase, st.bids.length, st.tricks.length, st.trick.length, st.turn]); hinted = '…'; paintSel();
  try {
    const a = await think(0, 900);
    if (ep !== epoch || key !== JSON.stringify([st.dealNo, st.phase, st.bids.length, st.tricks.length, st.trick.length, st.turn])) return;
    const nm = c => rk(E.rankOf(c)) + suit(E.suitOf(c));
    if (a.type === 'bid' && typeof a.bid === 'number' && a.bid !== E.MISERE) lvl = E.level(a.bid);
    if (a.type === 'play') sel = [a.card]; if (a.type === 'discard') sel = a.cards;
    hinted = '<span class="chip">' + (a.type === 'play' ? nm(a.card) : a.type === 'discard' ? 'снос ' + a.cards.map(nm).join(' ') : a.type === 'whist' ? WH[a.what] : a.type === 'openclose' ? 'лёжа' : bid(a.bid)) + '</span>';
  } catch (e) { console.error(e); hinted = null; }
  render();
}
$('#app').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || (!Object.keys(b.dataset).length && !b.id)) { if (hold && skip) skip(); return; }
  const d = b.dataset;
  if (b.id === 'bHome') return goHome(); if (b.id === 'bScore') return showScore();
  if (d.g) { if (idle()) { choice = { deal: dealKey(), what: d.g }; if (skip) skip(); loop(); } return; }
  if (!mine()) return;
  if (d.l) { lvl = +d.l; return render(); }
  if (d.a === 'hint') return hint();
  if (d.a === 'offer') { offer = offer ? 0 : 1; return render(); }
  if (d.n) { offer += +d.n; return render(); }
  if (d.x) return propose(+d.x);
  if (d.a === 'take') return user({ type: 'take' });
  if (d.a === 'discard') return sel.length === 2 && user({ type: 'discard', cards: sel });
  if (d.b) return user(st.phase === 'contract' ? { type: 'contract', bid: +d.b } : { type: 'bid', bid: d.b === 'pass' ? null : d.b === 'mis' ? E.MISERE : +d.b });
  if (d.w) return user({ type: 'whist', what: d.w });
  if (d.o) return user({ type: 'openclose', open: d.o === '1' });
  if (d.c) {
    const c = +d.c; if (swiped) { swiped = false; return; }
    if (st.phase === 'discard') { sel = sel.includes(c) ? sel.filter(x => x !== c) : [...sel, c].slice(-2); hinted = null; return paintSel(); }
    if (opt.oneTap || sel.includes(c)) return user({ type: 'play', card: c });
    sel = [c]; hinted = null; paintSel();
  }
});

// смахнуть карту вверх — сразу сходить
let from = null, swiped = false;
$('#hands').addEventListener('pointerdown', e => { const b = e.target.closest('[data-c]'); swiped = false; from = b && { c: +b.dataset.c, y: e.clientY }; if (b) b.releasePointerCapture?.(e.pointerId); });
addEventListener('pointerup', e => { const f = from; from = null; if (f && f.y - e.clientY > 45 && st.phase === 'play' && mine() && E.legalCards(st).includes(f.c)) { swiped = true; setTimeout(() => { swiped = false; }, 60); user({ type: 'play', card: f.c }); } });

// ---- главный экран ----
function tipHTML() {
  if (!opt.tip || navigator.standalone || matchMedia('(display-mode: standalone)').matches || !/iPhone|iPad/.test(navigator.userAgent)) return '';
  return '<div class="tip"><span>Чтобы играть без интернета: «Поделиться» → «На экран „Домой“»</span><button class="link" data-a="tip">Понятно</button></div>';
}
const started = () => st.log.length > 0 || st.bids.length > 0;
function renderHome() {
  const on = started() && !(st.over && st.phase === 'done'), fan = [7, 15, 23, 31, 6];
  $('#home').innerHTML = `<div class="hero"><div class="fan">${fan.map((c, i) => card(c, '', 'div', `style="--a:${(i - 2) * 14}deg;animation-delay:${i * 50}ms"`)).join('')}</div><h1>Преферанс</h1></div>${tipHTML()}
  <div class="stack">${on ? `<button class="go pri" id="hPlay"><span><b>Продолжить</b><small>Сдача ${st.dealNo} · ${rulesName(st.settings)} · счёт ${sgn(E.net(st)[0])}</small></span><i>${icon('play')}</i></button>` : ''}
  <button class="go ${on ? '' : 'pri'}" id="hNew"><span><b>Новая партия</b><small>${rulesName(draft)}${draft.poolType === 'none' ? '' : ' · пуля ' + draft.pool}</small></span><i>${icon(on ? 'plus' : 'play')}</i></button>
  <div class="duo"><button id="hSet">${icon('gear')}Настройки</button><button id="hHelp">${icon('book')}Правила</button></div></div>`;
}
$('#home').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.a === 'tip') { opt.tip = false; save(OPT, opt); return render(); }
  ({ hPlay: enter, hNew: showNew, hSet: () => showSettings(), hHelp: showHelp })[b.id]?.();
});
function enter() { screen = 'game'; if (skip) skip(); loop(); }
function goHome() { epoch++; if (skip) skip(); hold = null; sel = []; hinted = null; busy = false; offer = 0; seen = ''; screen = 'home'; render(); }
function begin() { onClose = null; if (sheet.open) sheet.close(); st = E.newGame(draft); screen = 'game'; shownDeal = ''; restart(); }

// ---- листы ----
const sheet = $('#sheet'); let onClose = null;
function openSheet(html, close = null) { sheet.innerHTML = `<div class="in" tabindex="-1" autofocus>${html}</div>`; sheet.style.animation = sheet.open ? 'none' : ''; onClose = close; sheet.scrollTop = 0; if (!sheet.open) sheet.showModal(); }
sheet.addEventListener('close', () => { const f = onClose; onClose = null; if (f) f(); });
sheet.addEventListener('click', e => { if (e.target === sheet && !onClose) sheet.close(); });
const num = x => String(Math.round(x)).replace('-', '−'), sgn = x => (Math.round(x) > 0 ? '+' : '') + num(x);
function scoreTable() {
  const n = E.net(st), N = st.settings.pool, r = (t, f) => `<tr><td>${t}</td>${[0, 1, 2].map(i => `<td>${f(i)}</td>`).join('')}</tr>`;
  return `<table><thead><tr><th></th>${NAMES.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>` +
    r(st.settings.poolType === 'each' ? `Пуля до ${N}` : st.settings.poolType === 'sum' ? `Пуля, всего ${3 * N}` : 'Пуля', i => num(st.pool[i])) + r('Гора', i => num(st.mount[i])) +
    [0, 1, 2].map(j => r(j ? `Висты: ${NAMES[j]}` : 'Висты на тебя', i => (i === j ? '–' : num(st.whists[i][j])))).join('') + r('Итог', i => sgn(n[i])).replace('<tr>', '<tr class="tot">') + '</tbody></table>';
}
// Классическая пуля и итоги над ней
function standings(ds) {
  const c = changes(st), one = x => (x > 0 ? '+' : '') + String(Math.round(x * 10) / 10).replace('-', '−').replace('.', ',');
  const what = i => { const w = c.whists[i].reduce((a, b) => a + b, 0), r = [['пуля', c.pool[i]], ['гора', c.mount[i]], ['висты', w]].filter(x => x[1]); return r.length ? `<div class="chg">${r.map(([t, v]) => `<span>${t} ${one(v)}</span>`).join('')}</div>` : ''; };
  const n = E.net(st), p = i => `<div class="pl">${av(i)}<b class="big ${ds ? (ds[i] < -.5 ? 'dn' : ds[i] > .5 ? 'up' : '') : ''}">${sgn((ds || n)[i])}</b>${ds ? `<small>всего ${sgn(n[i])}</small>${what(i)}` : ''}</div>`;
  return `<div class="trio">${[1, 0, 2].map(p).join('')}</div><div class="paper">${pulka(st, !!ds)}</div>`;
}
function outcome(x) {
  const D = x.declarer, t = x.taken;
  if (x.contract === 'pass') return 'Все спасовали, пересдача';
  if (x.contract === 'rasp') return `Распасы: ${NAMES.map((n, i) => `${n} ${t[i]}`).join(', ')}`;
  const who = D ? NAMES[D] : 'Ты';
  if (!x.played) return `${who}: ${bid(x.contract)} без виста`;
  if (x.contract === E.MISERE) return `${who}: мизер, ${t[D] ? `взяток ${t[D]}` : 'сыгран'}`;
  const u = E.level(x.contract) - t[D]; return `${who}: ${bid(x.contract)}, ${u > 0 ? `без ${u}` : `сыграно, взяток ${t[D]}`}`;
}
function showResult() {
  const x = st.log[st.log.length - 1], prev = st.log.length > 1 ? st.log[st.log.length - 2].net : [0, 0, 0], ds = x.delta || x.net.map((v, i) => v - prev[i]);
  let head = `<h2>${outcome(x)}</h2>`;
  if (x.d.help.length) head += x.d.help.map(h => `<p class="muted">Американская помощь: ${NAMES[h.from]} → ${NAMES[h.to]}, ${h.pts}</p>`).join('');
  if (x.d.notes.length) head += `<p class="muted">${x.d.notes.join('. ')}</p>`;
  if (st.over) { const n = E.net(st), w = n.indexOf(Math.max(...n)); head = `<h2>${w ? 'Победа: ' + NAMES[w] : 'Победа твоя!'}</h2><p class="muted">Партия окончена. Последняя сдача – ${outcome(x)}</p>`; }
  const by = h => ORD.map(s => { const c = h.filter(y => E.suitOf(y) === s).sort((a, b) => b - a); return c.length ? `<span>${suit(s)} ${c.map(y => rk(E.rankOf(y))).join(' ')}</span>` : ''; }).join('');
  const lay = `<details><summary>Расклад</summary><div class="lay">${st.dealt.map((h, i) => `<div><small>${NAMES[i]}</small>${by(h)}</div>`).join('')}<div><small>Прикуп</small>${by(st.talon)}</div>${st.discard.length ? `<div><small>Снос</small>${by(st.discard)}</div>` : ''}</div></details>`;
  openSheet(head + standings(ds) + lay + `<div class="row stick"><button class="btn" id="sHome">В меню</button><button class="btn pri" id="sNext">${st.over ? 'Новая партия' : 'Дальше'}</button></div>`, advance);
  $('#sHome').onclick = () => { onClose = null; sheet.close(); goHome(); }; $('#sNext').onclick = () => sheet.close();
}
function advance() { if (st.phase !== 'done') return; if (st.over) { st = E.newGame(draft); shownDeal = ''; } else E.nextDeal(st); restart(); }
function restart() { epoch++; if (skip) skip(); hold = null; sel = []; hinted = null; busy = false; offer = 0; seen = ''; save(KEY, st); loop(); }
function showScore() {
  if (st.phase === 'done') return showResult();
  openSheet(`${head2('Счёт')}<div style="height:14px"></div>${standings()}` + (st.log.length ? `<details><summary>Цифрами</summary>${scoreTable()}</details><details><summary>Прошлые сдачи</summary><table><tbody>${st.log.slice().reverse().map(x => `<tr><td>${x.n}. ${outcome(x)}</td><td>${x.delta ? sgn(x.delta[0]) : ''}</td></tr>`).join('')}</tbody></table></details>` : ''));
  $('#sX').onclick = () => sheet.close();
}
const head2 = t => `<div class="hd"><h2>${t}</h2><button class="ic" id="sX" aria-label="Закрыть">${icon('x')}</button></div>`;
const same = (a, b) => JSON.stringify(E.normalize(a)) === JSON.stringify(E.normalize(b));
let tab = 'rules';
// Быстрый старт: набор правил, длина пули, сила ботов — всё остальное в настройках
function showNew() {
  const p = E.presetOf(draft), seg = (k, list, v) => `<div class="tabs ${k === 'pre' ? 'wrap' : ''}">${list.map(([x, t]) => `<button data-q="${k}" data-v="${x}" aria-pressed="${String(x) === String(v)}">${t}</button>`).join('')}</div>`;
  const mine2 = (load(SETS) || []).map((x, i) => ['m' + i, esc(x.name)]), cur = mine2.find((_, i) => same(load(SETS)[i].set, draft));
  const list = [...Object.entries(E.PRESETS).map(([k, x]) => [k, x.name]), ...mine2]; if (!p && !cur) list.push(['', 'Свои']);
  openSheet(`${head2('Новая партия')}<h3>Правила</h3>${seg('pre', list, cur ? cur[0] : p)}
  ${draft.poolType === 'none' ? '' : `<h3>Пуля</h3><div class="poolrow">${seg('pool', [10, 20, 30].map(x => [x, x]), draft.pool)}<input type="number" inputmode="numeric" id="nPool" min="1" max="1000" value="${draft.pool}" aria-label="Своя длина пули"></div>`}
  <h3>Соперники</h3>${seg('skill', [[0, 'Новички'], [1, 'Обычные'], [2, 'Сильные']], opt.skill1 === opt.skill2 ? opt.skill1 : '')}
  <button class="link" id="nAll">Все правила</button>${started() && !st.over ? '<p class="muted">Начатая партия закончится, её счёт сбросится.</p>' : ''}
  <div class="row stick"><button class="btn pri" id="nGo">Играть</button></div>`);
  $('#sX').onclick = () => sheet.close(); $('#nGo').onclick = begin;
  const np = $('#nPool'); if (np) { np.onfocus = () => np.select(); np.onchange = () => { draft = E.normalize({ ...draft, pool: Math.round(Number(np.value)) || draft.pool }); save(RUL, draft); render(); showNew(); }; } $('#nAll').onclick = () => { tab = 'rules'; showSettings(); };
  sheet.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => {
    const { q, v } = b.dataset;
    if (q === 'pool') draft.pool = +v; else if (q === 'skill') opt.skill1 = opt.skill2 = +v;
    else if (v in E.PRESETS) draft = E.normalize({ ...E.PRESETS[v].set, pool: draft.pool, dealLimit: draft.dealLimit }); else if (v) draft = E.normalize(load(SETS)[+v.slice(1)].set);
    save(RUL, draft); save(OPT, opt); render(); showNew();
  }; });
}
function showHelp() {
  openSheet(`${head2('Правила')}<h3>Управление</h3><div class="grp help"><p>Коснись карты, чтобы поднять её, и ещё раз, чтобы сходить. Или просто смахни её вверх.</p><p>Если исход ясен, нажми «Предложить» и назови, сколько из оставшихся взяток возьмёшь. Соперники согласятся, если игрой не получат больше. На висте считаются взятки обоих вистующих.</p><p>Взятка лежит на столе недолго. Коснись стола, чтобы не ждать.</p></div>
  <h3>Коротко об игре</h3><div class="grp help"><p><b>Торговля.</b> Кто заявил больше, забирает прикуп, сносит две карты и заказывает игру: сколько взяток возьмёт и какая масть козырная.</p><p><b>Вист.</b> Соперники решают, мешать ли играющему. На шестерной вистующие должны взять 4 взятки, на семерной – 2, дальше – 1.</p><p><b>Ход.</b> Нужно класть карту в масть хода. Нет масти – козырь, нет и козыря – любую.</p><p><b>Мизер.</b> Играющий обязуется не взять ни одной взятки.</p><p><b>Распасы.</b> Все спасовали: каждый старается взять поменьше, козырей нет.</p></div>
  <h3>Счёт</h3><div class="grp help"><p><b>Пуля</b> растёт за сыгранные игры: 2 очка за шестерную, 4 за семерную, дальше 6, 8 и 10. Мизер – 10.</p><p><b>Гора</b> – штраф за недобор и распасы.</p><p><b>Висты</b> пишут за взятки против играющего. В конце всё пересчитывается в висты, сумма у троих всегда ноль.</p></div>`);
  $('#sX').onclick = () => sheet.close();
}
function rulesName(s) { const p = E.presetOf(E.normalize(s)), m = (load(SETS) || []).find(x => same(x.set, s)); return p ? E.PRESETS[p].name : m ? esc(m.name) : 'свои'; }
function showSettings(keep = false) {
  const top = keep ? sheet.scrollTop : 0, sets = load(SETS) || [], G = { view: VIEW, bots: BOTS, rules: RULES }[tab], o = tab === 'rules' ? draft : opt;
  let h = `${head2('Настройки')}<div class="tabs" role="tablist">${[['rules', 'Правила'], ['bots', 'Боты'], ['view', 'Вид и темп']].map(([k, t]) => `<button role="tab" aria-selected="${k === tab}" data-tab="${k}">${t}</button>`).join('')}</div>`;
  if (tab === 'rules') {
    const p = E.presetOf(draft), mi = sets.findIndex(x => same(x.set, draft));
    h += `<div class="grp"><div class="f"><label for="pre">Набор правил</label><select id="pre">${p || mi >= 0 ? '' : '<option value="" selected>свой</option>'}${Object.entries(E.PRESETS).map(([k, x]) => `<option value="p:${k}" ${mi < 0 && k === p ? 'selected' : ''}>${x.name}</option>`).join('')}${sets.map((x, i) => `<option value="m:${i}" ${i === mi ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>`;
    h += mi >= 0 ? `<button class="link" id="setDel">Удалить набор «${esc(sets[mi].name)}»</button>` : '<div class="f"><input type="text" id="setName" maxlength="24" placeholder="Название набора" aria-label="Название своего набора" autocomplete="off"><button class="btn sm" id="setSave">Сохранить</button></div>';
    h += '</div>';
  }
  h += `<form id="fo" onsubmit="return false">${formHTML(G, o)}</form>`;
  if (tab !== 'rules') h += '<button class="link" id="setReset">Вернуть как было вначале</button>';
  const changed = tab === 'rules' && started() && !st.over && !same(draft, st.nextSettings || st.settings);
  if (changed) h += '<p class="muted" style="margin-top:16px">Новые правила действуют для новых партий. Их можно включить и в начатой, со следующей сдачи. Записанный счёт при этом пересчитается по новой цене пули.</p><div class="row stick"><button class="btn pri" id="sApply">Включить в начатой партии</button></div>';
  openSheet(h); sheet.scrollTop = top;
  const store = () => { if (tab === 'rules') { draft = E.normalize(draft); save(RUL, draft); } else { save(OPT, opt); names(); render(); } };
  sheet.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { tab = b.dataset.tab; showSettings(); }; });
  $('#fo').onchange = e => { readField(G, o, e.target); store(); showSettings(true); };
  $('#fo').onclick = e => { const b = e.target.closest('[data-for]'); if (!b) return; readField(G, o, $('#f-' + b.dataset.for), +b.dataset.d); store(); showSettings(true); };
  if ($('#pre')) $('#pre').onchange = e => { const [k, x] = e.target.value.split(':'); if (!x) return; draft = E.normalize(k === 'p' ? { ...E.PRESETS[x].set, pool: draft.pool, dealLimit: draft.dealLimit } : sets[x].set); store(); showSettings(true); };
  if ($('#setSave')) $('#setSave').onclick = () => { const n = $('#setName').value.trim(); if (!n) return $('#setName').focus(); save(SETS, [...sets.filter(x => x.name !== n), { name: n, set: draft }]); showSettings(true); };
  if ($('#setDel')) $('#setDel').onclick = () => { save(SETS, sets.filter(x => !same(x.set, draft))); showSettings(true); };
  if ($('#setReset')) $('#setReset').onclick = () => { for (const [k] of G.flatMap(g => g[1])) opt[k] = OPT_DEF[k]; store(); showSettings(true); };
  if ($('#sApply')) $('#sApply').onclick = () => { st.nextSettings = draft; save(KEY, st); showSettings(true); };
  if ($('#sX')) $('#sX').onclick = () => sheet.close();
}
addEventListener('resize', render);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
navigator.storage?.persist?.();
navigator.storage?.persist?.();
render();