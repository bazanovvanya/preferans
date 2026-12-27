// Описание всех настроек: экран строится из этих таблиц.
// [ключ, подпись, тип, варианты | {min,max}, пояснение, условие показа]
const YN = 'check', SEL = 'sel', NUM = 'num';
export const VIEW = [
  ['Стол', [
    ['cloth', 'Цвет стола', SEL, [['green', 'зелёный'], ['blue', 'синий'], ['wine', 'бордовый'], ['dark', 'тёмный']]],
    ['size', 'Размер карт', SEL, [[0, 'мелкие'], [1, 'обычные'], [2, 'крупные']], 'Крупные – только на высоких экранах'],
    ['ranks', 'Обозначения карт', SEL, [['en', 'J Q K A'], ['ru', 'В Д К Т']]],
    ['four', 'Четыре цвета мастей', YN],
    ['suits', 'Порядок мастей', SEL, [['alt', 'чередовать цвета'], ['rank', '♠ ♣ ♦ ♥']]],
    ['trumpFirst', 'Козырь слева', YN],
    ['asc', 'Карты по возрастанию', YN]]],
  ['Управление', [
    ['oneTap', 'Ход одним касанием', YN],
    ['autoOne', 'Ходить самому, если карта одна', YN, null, 'Когда выбора нет, карта ляжет сама'],
    ['hints', 'Кнопка подсказки', YN],
    ['dim', 'Затемнять карты, которыми нельзя ходить', YN]]],
  ['Темп', [
    ['pass', 'Спасовал, играют лёжа', SEL, [['ask', 'спрашивать'], ['watch', 'смотреть'], ['skip', 'сразу итог']]],
    ['pace', 'Пауза перед ходом бота', SEL, [[0, 'нет'], [250, '0,25 с'], [600, '0,6 с'], [1100, '1 с'], [2000, '2 с']]],
    ['hold', 'Показывать взятку', SEL, [[400, '0,4 с'], [1100, '1 с'], [2000, '2 с'], [3500, '3,5 с'], [-1, 'до касания']]]]],
];
const LV = [[0, 'новичок'], [1, 'обычный'], [2, 'сильный']], BD = [[-1, 'осторожный'], [0, 'обычный'], [1, 'рисковый']];
export const BOTS = [1, 2].map(i => [i === 1 ? 'Слева' : 'Справа', [
  ['name' + i, 'Имя', 'text'], ['skill' + i, 'Сила', SEL, LV, i === 1 ? 'Сильный перебирает больше раскладов и думает дольше' : ''],
  ['bold' + i, 'Характер', SEL, BD, i === 1 ? 'Рисковый чаще торгуется и вистует' : '']]]);
const L = [6, 7, 8, 9, 10].map(x => [x, 'с ' + x]);
export const RULES = [
  ['Партия', [
    ['poolType', 'Пуля', SEL, [['each', 'закрывает каждый'], ['sum', 'общая сумма'], ['none', 'без конца']]],
    ['pool', 'Очков на игрока', NUM, { min: 1, max: 1000 }, '', s => s.poolType !== 'none'],
    ['dealLimit', 'Лимит сдач', NUM, { min: 0, max: 1000 }, '0 – без лимита'],
    ['poolValue', 'Очко пули', SEL, [[10, '10 вистов'], [20, '20 вистов']]],
    ['mountMult', 'Запись в гору', SEL, [[1, 'обычная'], [2, 'двойная']]],
    ['whistMult', 'Запись вистов', SEL, [[1, 'обычная'], [2, 'двойная']]]]],
  ['Торговля', [
    ['elderHold', 'Первая рука держит заявку', YN, null, 'Может сказать то же, не перебивая'],
    ['misereFree', 'Свободный мизер', YN, null, 'Выключено – мизер кабальный: только первой заявкой']]],
  ['Вист', [
    ['stalingrad', 'Сталинград', YN, null, '6♠ вистуют оба'],
    ['tenCheck', 'Десятерная', SEL, [[true, 'проверяется'], [false, 'вистуется']]],
    ['resp', 'Ответственность вистующих', SEL, [[1, 'полная'], [0.5, 'половинная'], [0, 'нет']]],
    ['resp8', 'На 8–10 отвечает', SEL, [['second', 'второй вистующий'], ['both', 'оба поровну']], '', s => s.resp > 0],
    ['greedy', 'Висты при подсаде', SEL, [[true, 'вистующему'], [false, 'пополам']], 'Жлобский или джентльменский вист'],
    ['consolation', 'Консоляция', SEL, [['both', 'обоим'], ['whisters', 'вистующим'], ['none', 'нет']], 'Премия за подсад играющего'],
    ['half', 'Полвиста', YN, null, 'На 6 и 7 после паса первого'],
    ['halfReturn', 'После полвиста первый может вернуться', YN, null, '', s => s.half],
    ['whistMode', 'Один вистующий играет', SEL, [['choice', 'на выбор'], ['open', 'всегда лёжа'], ['closed', 'всегда стоя']]],
    ['reveal', 'Карты открываются', SEL, [['after', 'после первого хода'], ['before', 'до первого хода']]],
    ['talonBonus', 'Висты за прикуп', YN, null, 'Туз или марьяж – 1 взятка, туз с королём – 2, два туза – 3']]],
  ['Распасы', [
    ['rasp', 'Играть распасы', YN, null, 'Выключено – при трёх пасах пересдача'],
    ['raspTalon', 'Прикуп задаёт масть', YN, null, 'В первых двух взятках', s => s.rasp],
    ['raspTo', 'Взятки пишутся', SEL, [['mount', 'в гору'], ['whists', 'вистами']], 'Вистами – тому, кто взял меньше всех', s => s.rasp],
    ['raspWhist', 'Вистов за взятку', NUM, { min: 1, max: 100 }, '', s => s.rasp && s.raspTo === 'whists'],
    ['raspBase', 'Цена взятки', NUM, { min: 1, max: 100 }, '', s => s.rasp],
    ['raspProg', 'Прогрессия', SEL, [['none', 'нет'], ['arith', '1, 2, 3, 4…'], ['geom', '1, 2, 4, 8…']], '', s => s.rasp],
    ['raspSteps', 'Сколько раз растёт', NUM, { min: 1, max: 99 }, '', s => s.rasp && s.raspProg !== 'none'],
    ['raspZero', 'За ноль взяток', SEL, [['pool', 'в пулю'], ['mount', 'списать с горы'], ['none', 'ничего']], '', s => s.rasp],
    ['exit0', 'Торговля после 1-х распасов', SEL, L, '', s => s.rasp],
    ['exit1', 'После 2-х подряд', SEL, L, '', s => s.rasp],
    ['exit2', 'После 3-х и дальше', SEL, L, '', s => s.rasp],
    ['raspReset', 'Сначала после стольких подряд', NUM, { min: 0, max: 100 }, '0 – никогда', s => s.rasp],
    ['exitByFail', 'Подсад тоже выводит из распасов', YN, null, '', s => s.rasp],
    ['raspSameDealer', 'После распасов сдаёт тот же', YN, null, 'И после пересдачи']]],
];
export const OPT_DEF = { cloth: 'green', size: 1, ranks: 'en', pass: 'ask', four: false, suits: 'alt', trumpFirst: false, asc: false, oneTap: false, autoOne: false, hints: true, dim: true, pace: 600, hold: 1100, tip: true, name1: 'Семён', name2: 'Аркадий', skill1: 1, skill2: 1, bold1: 0, bold2: 0 };

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const get = (o, k) => (k.startsWith('exit') && k.length === 5 ? o.exit[+k[4]] : o[k]);
export function formHTML(groups, o) {
  return groups.map(([title, f]) => {
    const rows = f.filter(x => !x[5] || x[5](o)).map(([k, t, type, a, note]) => {
      const v = get(o, k), id = 'f-' + k; let c;
      if (type === YN) c = `<input type="checkbox" id="${id}" data-k="${k}" ${v ? 'checked' : ''}>`;
      else if (type === SEL) c = `<select id="${id}" data-k="${k}">${a.map(([x, n], i) => `<option value="${i}" ${x === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
      else if (type === NUM) c = `<span class="step"><button type="button" data-d="-1" data-for="${k}" aria-label="меньше">−</button><input type="number" inputmode="numeric" id="${id}" data-k="${k}" min="${a.min}" max="${a.max}" value="${v}"><button type="button" data-d="1" data-for="${k}" aria-label="больше">+</button></span>`;
      else c = `<input type="text" id="${id}" data-k="${k}" maxlength="12" autocomplete="off" value="${esc(v)}">`;
      return `<div class="f"><label for="${id}">${t}${note ? `<small>${note}</small>` : ''}</label>${c}</div>`;
    }).join('');
    return rows && `<h3>${title}</h3><div class="grp">${rows}</div>`;
  }).join('').replace(/[♠♣♦♥]/g, '$&\uFE0E');
}
// Записать изменённое поле в объект настроек
export function readField(groups, o, el, delta = 0) {
  const k = el.dataset.k, d = groups.flatMap(g => g[1]).find(x => x[0] === k); let v;
  if (d[2] === YN) v = el.checked;
  else if (d[2] === SEL) v = d[3][+el.value][0];
  else if (d[2] === NUM) { v = Math.round(Number(el.value)); if (!Number.isFinite(v)) v = d[3].min; v = Math.min(d[3].max, Math.max(d[3].min, v + delta)); }
  else v = el.value.trim() || OPT_DEF[k];
  if (k.startsWith('exit') && k.length === 5) { o.exit = o.exit.slice(); o.exit[+k[4]] = v; } else o[k] = v;
}
