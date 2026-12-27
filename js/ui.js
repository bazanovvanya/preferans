import * as E from './engine.js';
const $ = s => document.querySelector(s), KEY = 'pref-game', OPT = 'pref-opt';
const NAMES = ['Ты', 'Семён', 'Аркадий'], ON = ['тебя', 'Семёна', 'Аркадия'];
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим: играем без сохранения */ } };
const opt = { speed: 1, oneTap: false, four: false, tip: true, ...load(OPT) };
let st = load(KEY), sel = [], hold = null, holdT = 0, epoch = 0, busy = false, seen = '', hinted = null, wait = 0;
if (!st || st.v !== 1 || !st.phase) st = E.newGame();
save(KEY, st);

// ---- бот в отдельном потоке ----
let worker, calls = new Map(), id = 0;
function boot() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => { const c = calls.get(e.data.id); calls.delete(e.data.id); if (c) e.data.error ? c.no(new Error(e.data.error)) : c.ok(e.data.action); };
  worker.onerror = e => { for (const c of calls.values()) c.no(new Error(e.message || 'worker')); calls.clear(); };
}
boot();
const think = (seat, ms = 450) => new Promise((ok, no) => { calls.set(++id, { ok, no }); worker.postMessage({ id, view: E.viewFor(st, seat), ms }); });
const sleep = ms => new Promise(r => { wait = setTimeout(r, ms); skip = () => { clearTimeout(wait); r(); }; });
let skip = null;
const pace = () => [1100, 600, 200][opt.speed];

// ---- рисование ----
const suit = s => (s === 4 ? 'БК' : `<span class="s${s}">${E.SUITS[s]}</span>`);
const bid = b => (b === null ? 'пас' : b === 'rasp' ? 'распасы' : b === E.MISERE ? 'мизер' : E.level(b) + suit(E.trumpOf(b)));
const SN = ['пик', 'треф', 'бубен', 'червей'], RN = ['семь', 'восемь', 'девять', 'десять', 'валет', 'дама', 'король', 'туз'];
function card(c, cls = '', tag = 'div', attr = '') {
  const s = E.suitOf(c), r = E.RANKS[E.rankOf(c)];
  return `<${tag} class="card s${s} ${cls}" ${attr} aria-label="${RN[E.rankOf(c)]} ${SN[s]}"><span class="r ${r === '10' ? 'ten' : ''}">${r}</span><span class="s">${E.SUITS[s]}</span><span class="c">${E.SUITS[s]}</span></${tag}>`;
}
const ORD = [0, 2, 1, 3], sorted = h => h.slice().sort((a, b) => ORD[E.suitOf(a)] - ORD[E.suitOf(b)] || b - a);
function rows(h) {
  return ORD.map(s => { const x = h.filter(c => E.suitOf(c) === s).sort((a, b) => b - a); return x.length ? `<div class="${x.length > 4 ? 'long' : ''}">${suit(s)} ${x.map(c => E.RANKS[E.rankOf(c)]).join(' ')}</div>` : ''; }).join('');
}
const WH = { pass: 'пас', whist: 'вист', half: 'полвиста', check: 'проверяет' };
function status(i) {
  if (st.phase === 'bid') { const b = st.bids.filter(x => x.seat === i).pop(); return b ? `<b>${bid(b.bid)}</b>` : i === st.elder ? 'первая рука' : ''; }
  if (i === st.declarer) return st.contract !== null ? `${i ? 'играет' : 'играешь'} <b>${bid(st.contract)}</b>` : `торг: <b>${bid(st.cur)}</b>`;
  if (st.whist[i]) return `<b>${WH[st.whist[i]]}</b>`;
  return '';
}
const mine = () => !hold && !busy && st.phase !== 'done' && E.controller(st) === 0;
const dual = () => st.phase === 'play' && E.revealed(st) && st.declarer > 0 && partnerCtl();
function partnerCtl() { const p = E.defenders(st).find(s => s !== 0), w = E.defenders(st).filter(s => st.whist[s] === 'whist'); return w.length === 1 ? w[0] === 0 && p : p; }

function handHTML(seat, active) {
  const h = sorted(st.hands[seat]), pick = active && ['play', 'discard'].includes(st.phase), legal = active && st.phase === 'play' ? E.legalCards(st) : h;
  const W = Math.min(innerWidth, 560) - 16, cw = innerHeight <= 700 ? 58 : 62, step = h.length > 1 ? Math.min(cw + 4, (W - cw) / (h.length - 1)) : cw;
  return `<div class="hand" style="--ov:${(step - cw).toFixed(1)}px">` + h.map(c => card(c, (sel.includes(c) ? 'sel ' : '') + (active && !legal.includes(c) ? 'no' : ''), 'button', pick && legal.includes(c) ? `data-c="${c}"` : 'tabindex="-1"')).join('') + '</div>';
}
function render() {
  document.body.classList.toggle('four', opt.four);
  const me = mine(), done = st.phase === 'done', rev = E.revealed(st), turn = hold || done ? -1 : st.turn;
  // шапка
  const D = st.declarer; let top = `Сдача ${st.dealNo}`;
  if (E.isRasp(st)) top = `<b>Распасы</b><br>взятка — ${E.raspPrice(st)}`;
  else if (D >= 0) top = `<b>${bid(st.contract ?? st.cur)}</b> · ${D ? NAMES[D] : 'ты'}<br>взяток: ${st.taken[D]}${E.isMisere(st) || st.contract === null ? '' : ' из ' + E.level(st.contract)}`;
  $('#contract').innerHTML = top.replace(/class="s[23]"/g, 'style="color:#ff9d8f"');
  // соперники
  const two = dual();
  $('#opps').innerHTML = [1, 2].map(i => {
    const h = st.hands[i], show = (rev && i !== D) || done;
    const cards = two === i ? '<div class="sub">карты внизу — ходишь ты</div>' : show && h.length ? `<div class="open">${rows(h)}</div>` : `<div class="backs">${'<i></i>'.repeat(h.length)}</div>`;
    return `<div class="opp ${turn === i ? 'on' : ''}"><div class="nm"><span>${NAMES[i]}${st.dealer === i ? ' · сдаёт' : ''}</span><span>${st.taken[i] || ''}${st.taken[i] ? ' вз.' : ''}</span></div><div class="sub">${status(i).replace(/class="s[23]"/g, 'style="color:#ff9d8f"')}</div>${cards}</div>`;
  }).join('');
  $('#table').innerHTML = tableHTML(me);
  $('#say').textContent = say(me);
  // руки
  let h = '';
  if (two) h += `<div class="me ${turn === two ? 'on' : ''}"><div>Карты: ${NAMES[two]}</div></div>` + handHTML(two, me && st.turn === two);
  h += `<div class="me ${turn === 0 ? 'on' : ''}"><div>Ты${st.dealer === 0 ? ' · сдаёшь' : ''} <span>${status(0).replace(/class="s[23]"/g, 'style="color:#ff9d8f"')}${st.taken[0] ? ` · ${st.taken[0]} вз.` : ''}</span></div>${me && st.phase !== 'talon' ? '<button class="hint" data-a="hint">Подсказка</button>' : ''}</div>`;
  h += handHTML(0, me && (st.phase !== 'play' || st.turn === 0));
  $('#hands').innerHTML = h;
  seen = trickKey(hold || st.trick);
}
const trickKey = t => t.map(p => p.card).join();
function tableHTML(me) {
  const ph = st.phase;
  if (ph === 'bid' && me) return tipHTML() + bidGrid(E.legalBids(st), true);
  if (ph === 'bid') return tipHTML();
  if (ph === 'talon' || (ph === 'discard' && !me)) return `<div class="tal">${st.talon.map(c => card(c)).join('')}</div>` + (ph === 'talon' && me ? '<div class="row"><button class="btn pri" data-a="take">Взять прикуп</button></div>' : '');
  if (ph === 'discard') return `<div class="row"><button class="btn pri" data-a="discard" ${sel.length === 2 ? '' : 'disabled'}>${st.cur === E.MISERE ? 'Снести и играть мизер' : 'Снести'}</button></div>`;
  if (ph === 'contract' && me) return bidGrid(Array.from({ length: 25 }, (_, b) => b).filter(b => b >= st.cur), false);
  if (ph === 'whist' && me) { const l = E.legalWhist(st); return `<div class="row"><button class="btn" data-w="pass">Пас</button>${l.includes('half') ? '<button class="btn" data-w="half">Полвиста</button>' : ''}<button class="btn pri" data-w="whist">Вист</button></div>`; }
  if (ph === 'openclose' && me) return '<div class="row"><button class="btn pri" data-o="1">Лёжа (в открытую)</button><button class="btn" data-o="0">Стоя (в закрытую)</button></div>';
  if (ph === 'play' || hold) {
    const t = hold || st.trick, last = st.tricks[st.tricks.length - 1], n = st.tricks.length - (hold ? 1 : 0);
    const old = seen.split(',');
    const tal = E.isRasp(st) && n < 2 ? `<div class="tal">прикуп${card(st.talon[n])}</div>` : '';
    return `<div class="trow">${tal}<div class="trick">${t.map(p => card(p.card, `p${p.seat} ${old.includes(String(p.card)) ? '' : 'new'} ${hold && last.winner === p.seat ? 'win' : ''}`)).join('')}</div></div>`;
  }
  return '';
}
function tipHTML() {
  if (!opt.tip || navigator.standalone || matchMedia('(display-mode: standalone)').matches || !/iPhone|iPad/.test(navigator.userAgent)) return '';
  return '<div class="tip">Чтобы играть без интернета: «Поделиться» → «На экран “Домой”». <button data-a="tip">Понятно</button></div>';
}
function bidGrid(legal, pass) {
  let h = '<div class="bids">'; for (let b = 0; b < 25; b++) h += `<button data-b="${b}" ${legal.includes(b) ? '' : 'disabled'}>${bid(b)}</button>`;
  h += '</div>';
  if (pass) h += `<div class="row"><button class="btn pri" data-b="pass">Пас</button><button class="btn" data-b="mis" ${legal.includes(E.MISERE) ? '' : 'disabled'}>Мизер</button></div>`;
  return h;
}
function say(me) {
  if (hinted) return hinted;
  if (hold) { const w = st.tricks[st.tricks.length - 1].winner; return w ? `Взятку берёт ${NAMES[w]}` : 'Взятка твоя'; }
  if (st.phase === 'done') return '';
  const c = E.controller(st);
  if (!me) { if (st.phase === 'talon') return `Прикуп берёт ${NAMES[st.declarer]}`; if (st.phase === 'play' && c !== st.turn) return `${NAMES[c]} играет за двоих`; return `${NAMES[c]} думает…`; }
  switch (st.phase) {
    case 'bid': return 'Твоя заявка';
    case 'talon': return 'Прикуп твой';
    case 'discard': return 'Выбери две карты в снос';
    case 'contract': return 'Что играешь?';
    case 'whist': return 'Вистуешь?';
    case 'openclose': return 'Как вистуешь?';
    default: return st.turn ? `Ходи за руку: ${NAMES[st.turn]}` : 'Твой ход';
  }
}

// ---- ход игры ----
function doAct(a) {
  const n = st.tricks.length; hinted = null; sel = [];
  E.act(st, a); save(KEY, st);
  if (st.tricks.length > n) hold = st.tricks[n].cards;
}
async function loop() {
  const ep = ++epoch; // живёт только последний цикл
  for (;;) {
    if (hold) {
      busy = false; render(); await sleep(pace() + 500); if (ep !== epoch) return; hold = null;
    }
    if (st.phase === 'done') { render(); showResult(); return; }
    const c = E.controller(st);
    if (c === 0) {
      busy = false;
      if (st.phase === 'play' && st.tricks.length === 9) { busy = true; render(); await sleep(250); if (ep !== epoch) return; doAct({ type: 'play', card: E.legalCards(st)[0] }); continue; }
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
  const ep = epoch, key = JSON.stringify([st.dealNo, st.phase, st.bids.length, st.tricks.length, st.trick.length, st.turn]); hinted = 'Думаю…'; render();
  try {
    const a = await think(0, 900);
    if (ep !== epoch || key !== JSON.stringify([st.dealNo, st.phase, st.bids.length, st.tricks.length, st.trick.length, st.turn])) return;
    const nm = c => E.RANKS[E.rankOf(c)] + E.SUITS[E.suitOf(c)];
    if (a.type === 'play') sel = [a.card]; if (a.type === 'discard') sel = a.cards;
    hinted = 'Я бы: ' + (a.type === 'play' ? nm(a.card) : a.type === 'discard' ? 'снос ' + a.cards.map(nm).join(' ') : a.type === 'whist' ? WH[a.what] : a.type === 'openclose' ? 'лёжа' : a.bid === null ? 'пас' : E.bidName(a.bid));
  } catch (e) { console.error(e); hinted = null; }
  render();
}
$('#app').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || (!Object.keys(b.dataset).length && !b.id)) { if (hold && skip) skip(); return; }
  const d = b.dataset;
  if (b.id === 'bMenu') return showMenu(); if (b.id === 'bScore') return showScore();
  if (d.a === 'tip') { opt.tip = false; save(OPT, opt); return render(); }
  if (!mine()) return;
  if (d.a === 'hint') return hint();
  if (d.a === 'take') return user({ type: 'take' });
  if (d.a === 'discard') return sel.length === 2 && user({ type: 'discard', cards: sel });
  if (d.b) return user(st.phase === 'contract' ? { type: 'contract', bid: +d.b } : { type: 'bid', bid: d.b === 'pass' ? null : d.b === 'mis' ? E.MISERE : +d.b });
  if (d.w) return user({ type: 'whist', what: d.w });
  if (d.o) return user({ type: 'openclose', open: d.o === '1' });
  if (d.c) {
    const c = +d.c;
    if (st.phase === 'discard') { sel = sel.includes(c) ? sel.filter(x => x !== c) : [...sel, c].slice(-2); return render(); }
    if (opt.oneTap || sel.includes(c)) return user({ type: 'play', card: c });
    sel = [c]; hinted = null; render();
  }
});

// ---- листы ----
const sheet = $('#sheet'); let onClose = null;
function openSheet(html, close = null) { sheet.innerHTML = `<div class="in">${html}</div>`; onClose = close; sheet.scrollTop = 0; if (!sheet.open) sheet.showModal(); }
sheet.addEventListener('close', () => { const f = onClose; onClose = null; if (f) f(); });
sheet.addEventListener('click', e => { if (e.target === sheet && !onClose) sheet.close(); });
const num = x => String(Math.round(x)).replace('-', '−'), sgn = x => (Math.round(x) > 0 ? '+' : '') + num(x);
function scoreTable() {
  const n = E.net(st), N = st.settings.pool, r = (t, f) => `<tr><td>${t}</td>${[0, 1, 2].map(i => `<td>${f(i)}</td>`).join('')}</tr>`;
  return `<table><thead><tr><th></th>${NAMES.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>` +
    r(st.settings.convention === 'piter' ? 'Пуля' : `Пуля до ${N}`, i => num(st.pool[i])) + r('Гора', i => num(st.mount[i])) +
    [0, 1, 2].map(j => r(`Висты на ${ON[j]}`, i => (i === j ? '–' : num(st.whists[i][j])))).join('') + r('Итог', i => sgn(n[i])).replace('<tr>', '<tr class="tot">') + '</tbody></table>';
}
function outcome(x) {
  const D = x.declarer, t = x.taken;
  if (x.contract === 'rasp') return `Распасы: ${NAMES.map((n, i) => `${n} ${t[i]}`).join(', ')}`;
  const who = D ? NAMES[D] : 'Ты';
  if (!x.played) return `${who}: ${bid(x.contract)} без виста`;
  if (x.contract === E.MISERE) return `${who}: мизер, ${t[D] ? `взяток ${t[D]}` : 'сыгран'}`;
  const u = E.level(x.contract) - t[D]; return `${who}: ${bid(x.contract)}, ${u > 0 ? `без ${u}` : `сыграно, взяток ${t[D]}`}`;
}
function showResult() {
  const x = st.log[st.log.length - 1], prev = st.log.length > 1 ? st.log[st.log.length - 2].net : [0, 0, 0], ds = x.net.map((v, i) => v - prev[i]);
  let head = `<h2>${outcome(x)}</h2><p>За сдачу в вистах: ${NAMES.map((n, i) => `${n} ${sgn(ds[i])}`).join(', ')}</p>`;
  if (x.d.help.length) head += x.d.help.map(h => `<p class="muted">Американская помощь: ${NAMES[h.from]} → ${NAMES[h.to]}, ${h.pts}</p>`).join('');
  if (st.over) { const n = E.net(st), w = n.indexOf(Math.max(...n)); head = `<h2>Пуля закрыта. ${w ? 'Выиграл ' + NAMES[w] : 'Победа твоя!'}</h2>` + head.replace(/h2>/g, 'h3>'); }
  const lay = `<div id="lay" hidden><h3>Расклад</h3><div class="lay">${st.dealt.map((h, i) => `<div>${NAMES[i]}: ${ORD.map(s => { const c = h.filter(y => E.suitOf(y) === s).sort((a, b) => b - a); return c.length ? suit(s) + c.map(y => E.RANKS[E.rankOf(y)]).join(' ') : ''; }).filter(Boolean).join(' &nbsp;')}</div>`).join('')}<div>Прикуп: ${st.talon.map(c => suit(E.suitOf(c)) + E.RANKS[E.rankOf(c)]).join(' ')}</div>${st.discard.length ? `<div>Снос: ${st.discard.map(c => suit(E.suitOf(c)) + E.RANKS[E.rankOf(c)]).join(' ')}</div>` : ''}</div></div>`;
  openSheet(head + scoreTable() + lay + `<div class="row"><button class="btn" id="sLay">Расклад</button><button class="btn pri" id="sNext" autofocus>${st.over ? 'Новая партия' : 'Дальше'}</button></div>`, advance);
  $('#sLay').onclick = () => { $('#lay').hidden = !$('#lay').hidden; }; $('#sNext').onclick = () => sheet.close();
}
function advance() { if (st.phase !== 'done') return; if (st.over) st = E.newGame(st.settings); else E.nextDeal(st); restart(); }
function restart() { epoch++; if (skip) skip(); hold = null; sel = []; hinted = null; busy = false; seen = ''; save(KEY, st); loop(); }
function showScore() {
  if (st.phase === 'done') return showResult();
  openSheet(`<h2>Пуля</h2>${scoreTable()}` + (st.log.length ? `<h3>Прошлые сдачи</h3><table class="log"><tbody>${st.log.slice().reverse().map(x => `<tr><td>${x.n}. ${outcome(x)}</td></tr>`).join('')}</tbody></table>` : '') + '<div class="row"><button class="btn pri" id="sX">Закрыть</button></div>');
  $('#sX').onclick = () => sheet.close();
}
function showMenu() {
  const s = st.settings, S = (k, t, o, v) => `<label>${t}<select name="${k}">${o.map(([a, b]) => `<option value="${a}" ${String(v) === String(a) ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`, B = (k, t, v) => `<label>${t}<input type="checkbox" name="${k}" ${v ? 'checked' : ''}></label>`;
  openSheet(`<h2>Меню</h2><form id="fo">${S('speed', 'Темп ботов', [[0, 'спокойный'], [1, 'обычный'], [2, 'быстрый']], opt.speed)}${B('oneTap', 'Ход одним касанием', opt.oneTap)}${B('four', 'Четыре цвета мастей', opt.four)}</form>
  <h3>Правила новой партии</h3><form id="fs">${S('convention', 'Конвенция', [['sochi', 'Сочи'], ['piter', 'Питер']], s.convention)}${S('pool', 'Пуля', [[4, '4 – короткая'], [10, '10'], [20, '20'], [30, '30']], s.pool)}${B('stalingrad', 'Сталинград: 6♠ вистуют оба', s.stalingrad)}${S('tenCheck', 'Десятерная', [[1, 'проверяется'], [0, 'вистуется']], +s.tenCheck)}${B('consolation', 'Консоляция за подсад', s.consolation)}${S('progression', 'Цена распасов', [[1, 'всегда 1'], [2, '1–2–2'], [3, '1–2–3']], s.progression)}${S('exit', 'Выход из распасов', [['666', 'с 6'], ['677', '6–7–7'], ['678', '6–7–8']], s.exit)}</form>
  <p class="muted">Начатая партия доигрывается по своим правилам. Они сменятся, когда начнёшь новую.</p>
  <div class="row"><button class="btn" id="sNew">Новая партия</button><button class="btn pri" id="sX">Продолжить</button></div>`, st.phase === 'done' ? showResult : null);
  $('#fo').onchange = () => { const f = new FormData($('#fo')); opt.speed = +f.get('speed'); opt.oneTap = f.has('oneTap'); opt.four = f.has('four'); save(OPT, opt); render(); };
  $('#sX').onclick = () => sheet.close(); let sure = false;
  $('#sNew').onclick = e => {
    if (!sure && (st.log.length || st.bids.length) && !st.over) { sure = true; e.target.textContent = 'Точно? Счёт сбросится'; return; }
    const f = new FormData($('#fs'));
    onClose = null; sheet.close();
    st = E.newGame({ convention: f.get('convention'), pool: +f.get('pool'), stalingrad: f.has('stalingrad'), tenCheck: f.get('tenCheck') === '1', consolation: f.has('consolation'), progression: +f.get('progression'), exit: f.get('exit') });
    restart();
  };
}
addEventListener('resize', render);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
navigator.storage?.persist?.();
loop();
