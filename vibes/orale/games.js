// games.js - lotería, the taco stand, the sentence machine, prices by ear, and the scenes.
import { h, put, $ } from './dom.js';
import { loteriaDeal, winningLine, ordersFor, sameOrder, totalChoices, pesos, machineRound, STARTS, ENDS, MEATS, TOPS, DRINKS, NUMBER_LEVELS, sayNumber, shuffle } from './core.js';
import { S, full, options, speakBtn, es, record, practised, best, sayIt, save } from './app.js';
import { play } from './audio.js';

const blank = (e) => { e.replaceChildren(); return e; };
const over = (v, title, text, id, score, again) => {
  practised(); const top = best(id, score); v.clear(); v.progress(1); v.body.dataset.kind = 'done';
  put(blank(v.body), h('div', { class: 'hero' }, h('h2', { class: 'shout', lang: 'es-MX' }, title), h('p', {}, text), top && h('p', {}, h('b', {}, 'Your best yet.'))));
  v.button('Done', v.close, 'done'); v.foot.append(h('button', { class: 'link wide', id: 'again', onclick: () => { v.close(); again(); } }, 'Play again'));
};

/* ---------- lotería ---------- */
function loteria() {
  let timer = 0; const v = full('loteria', () => clearTimeout(timer)), { mine, hers, calls } = loteriaDeal(S.cards), marks = new Set(), theirs = new Set(), missed = [];
  let at = -1, call = null, open = false, quick = 0; const pace = [9000, 6500, 4500][S.lotPace ?? 0];
  const said = h('div', { class: 'called', role: 'status' }), her = h('div', { class: 'mini', 'aria-hidden': 'true' }, hers.map(() => h('i')));
  const cards = mine.map((it, i) => h('button', { class: 'card', 'data-id': it.id, 'aria-label': it.en, onclick: () => tap(i) }, h('small', {}, String(i + 1)), h('span', { class: 'emoji' }, it.emoji), h('span', { class: 'cap', lang: 'es-MX' }, (S.cards[it.id]?.level || 0) < 2 ? it.es : '')));
  const none = h('button', { class: 'soft wide', id: 'none', onclick: () => { if (open) settle(!mine.includes(call), !mine.includes(call) ? 'Right, you don’t have it.' : 'You do have it! It’s gone by.'); } }, 'I don’t have it');
  function tap(i) {
    if (!open) return;
    if (mine[i] === call) { marks.add(i); cards[i].classList.add('on'); quick++; if (S.cards[call.id]) record(call, true); return settle(true, ''); }
    cards[i].classList.add('no'); setTimeout(() => cards[i].classList.remove('no'), 500);
    if (S.cards[call.id]) record(call, false);
    settle(false, `That’s ${mine[i].es}.`);
  }
  function settle(ok, text) {
    open = false; clearTimeout(timer); none.disabled = true; if (!ok) { missed.push(call); const k = mine.indexOf(call); if (k >= 0) cards[k].classList.add('gone'); }
    said.replaceChildren(es(call.es, 'big'), h('span', {}, ` ${call.en}. `, text)); said.className = 'called ' + (ok ? 'good' : 'bad');
    const k = hers.indexOf(call); if (k >= 0 && Math.random() < 0.6) { theirs.add(k); her.children[k].className = 'on'; }   // Doña Lupe is chatting and misses some
    const won = winningLine(marks), lost = winningLine(theirs);
    if (won) { won.forEach((i) => cards[i].classList.add('win')); play('¡Lotería!'); }
    timer = setTimeout(() => { if (won) end(true); else if (lost) end(false); else next(); }, won || lost ? 1800 : ok ? 1300 : 2600);
  }
  function next() {
    if (++at >= calls.length) return end(null);
    call = calls[at]; open = true; none.disabled = false; said.className = 'called'; said.replaceChildren(speakBtn(call.es)); v.body.dataset.call = call.id; v.progress(at / calls.length); play(call.es);
    timer = setTimeout(() => settle(!mine.includes(call), mine.includes(call) ? 'Too slow.' : ''), pace);
  }
  const end = (won) => {
    const score = won ? 30 + Math.max(0, calls.length - at) + quick : 0; if (won) S.lotPace = Math.min(2, (S.lotPace ?? 0) + 1); else if (won === false) S.lotPace = Math.max(0, (S.lotPace ?? 0) - 1); save();
    over(v, won ? '¡Lotería!' : won === false ? 'Doña Lupe wins' : 'No line this time', (won ? `A line after ${at + 1} cards: ${score} points. The caller gets a little faster next time.` : 'She’s been playing since 1974.') + (missed.length ? ` You missed: ${[...new Set(missed)].map((m) => `${m.es} (${m.en})`).join(', ')}.` : ''), 'loteria', score, loteria);
  };
  put(v.body, said, h('div', { class: 'board' }, cards), none, h('div', { class: 'rival' }, her, h('span', {}, 'Doña Lupe’s board. Four in a line wins: across, down or corner to corner.'))); next();
}

/* ---------- the taco stand ---------- */
function stand() {
  const v = full('stand'), orders = ordersFor(); let i = -1, tips = 0, right = 0;
  const faces = shuffle(['👩🏽', '👨🏽‍🦳', '👵🏽', '🧔🏽', '👩🏻‍🦱', '👷🏽', '🧑🏾‍🎓', '👨🏻‍💼']);
  const next = () => {
    v.clear(); if (++i >= orders.length) return over(v, 'Cerramos', `${right} of ${orders.length} orders right, and $${tips} in tips.`, 'stand', tips, stand);
    const o = orders[i], m = { n: 0, meat: null, tops: [], drink: -1, togo: false }; let shown = false, plays = 0; v.progress(i / orders.length); v.count.textContent = `$${tips}`; v.body.dataset.order = JSON.stringify(o); v.body.dataset.kind = 'order';
    const text = h('p', { class: 'dim' }, h('button', { class: 'link', id: 'read', onclick: () => { shown = true; text.replaceChildren(es(o.es)); } }, 'Read it (half the tip)'));
    const plate = h('div', { class: 'plate' }), draw = () => {
      plate.replaceChildren(...Array.from({ length: m.n }, () => h('span', { class: 'taco', style: `--meat:${MEATS.find((x) => x[0] === m.meat)?.[2] || '#cbb48a'}` }, h('i'), h('b', {}, m.tops.map((t) => TOPS.find((x) => x[0] === t)[1]).join('')))), m.drink >= 0 ? h('span', { class: 'emoji' }, DRINKS[m.drink][1]) : '', m.togo ? h('span', { class: 'emoji' }, '🛍️') : '', m.n + (m.drink >= 0) + m.togo ? '' : h('span', { class: 'dim' }, 'An empty plate')); give.disabled = !(m.n && m.meat); };
    const group = (label, list, on, tap) => h('div', { class: 'pick' }, h('small', {}, label), h('div', { class: 'row' }, list.map(([t, e, val]) => { const b = h('button', { class: 'soft', 'data-v': `${label}:${val}`, 'aria-pressed': 'false', onclick: () => { tap(val); for (const x of b.parentNode.children) x.setAttribute('aria-pressed', on(x.val)); draw(); } }, e && h('span', { class: 'emoji' }, e), es(t)); b.val = val; return b; })));
    const give = h('button', { class: 'primary wide', id: 'give', onclick: () => {
      const ok = sameOrder(o, m); if (ok) right++;
      if (!ok) { v.body.inert = true; play(o.es); v.say('bad', h('p', {}, h('b', {}, 'That’s not it. '), es(o.es)), h('p', {}, explain(o))); v.button('Next customer', () => { v.body.inert = false; next(); }); return; }
      charge(o, shown ? 5 : 10);
    } }, 'Serve');
    put(blank(v.body), h('div', { class: 'customer' }, h('span', { class: 'emoji' }, faces[i]), h('div', { class: 'bubble' }, speakBtn(o.es), text)), plate,
      group('How many', [1, 2, 3, 4, 5, 6].map((n) => [String(n), '', n]), (x) => m.n === x, (x) => { m.n = x; }), group('Meat', MEATS.map((x) => [x[0], x[1], x[0]]), (x) => m.meat === x, (x) => { m.meat = x; }),
      group('On top', TOPS.map((x) => [x[0], x[1], x[0]]), (x) => m.tops.includes(x), (x) => { m.tops = m.tops.includes(x) ? m.tops.filter((t) => t !== x) : [...m.tops, x]; }),
      o.hard >= 2 && group('Drink', DRINKS.map((x, k) => [x[0].replace(/^un (agua de )?/, ''), x[1], k]), (x) => m.drink === x, (x) => { m.drink = m.drink === x ? -1 : x; }),
      o.hard >= 3 && group('Bag', [['para llevar', '🛍️', 1]], () => m.togo, () => { m.togo = !m.togo; }), give);
    draw(); play(o.es); v.keys = (e) => { if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); play(o.es); } };
  };
  const explain = (o) => `${o.n} ${o.meat}, ${o.tops.length === 3 ? 'everything on' : o.tops.length ? 'with ' + o.tops.join(' and ') : 'nothing on'}${o.drink >= 0 ? ', and ' + DRINKS[o.drink][2] : ''}${o.togo ? ', to go' : ''}.`;
  const charge = (o, tip) => {
    v.clear(); v.body.dataset.kind = 'charge'; const list = totalChoices(o.total);
    put(blank(v.body), h('p', { class: 'ask' }, 'Right order! “¿Cuánto es?” Tell them the price.'), h('div', { class: 'price' }, `$${o.total}`), options(v, list.map((n) => es(`Son ${pesos(n)}`)), (k, bs) => {
      const ok = list[k] === o.total; if (ok) tips += tip; bs.forEach((b, j) => { b.disabled = true; if (list[j] === o.total) b.classList.add('good'); else if (j === k) b.classList.add('bad'); });
      play(`Son ${pesos(o.total)}`); v.count.textContent = `$${tips}`; v.say(ok ? 'good' : 'bad', h('p', {}, ok ? `They leave $${tip} in the jar.` : `$${o.total} is ${pesos(o.total)}. No tip for a wrong bill.`)); v.button('Next customer', next);
    }));
  };
  next();
}

/* ---------- the sentence machine ---------- */
function machineGame() {
  let tick = 0; const v = full('machine', () => clearInterval(tick)), LIMIT = 90; let left = LIMIT, running = false, score = 0, run = 0, asked = 0;
  tick = setInterval(() => { if (!running) return; left -= 0.1; v.progress(1 - left / LIMIT); if (left <= 0) { running = false; clearInterval(tick); over(v, `${score} frases`, `${score} of ${asked} sentences in ${LIMIT} seconds. Ten starts and twelve endings make 120, and any verb you learn later fits the same slots.`, 'machine', score, machineGame); } }, 100);
  const next = () => {
    v.clear(); const q = machineRound(), pick = {}; asked++; v.count.textContent = String(score); Object.assign(v.body.dataset, { kind: 'machine', a: q.a, b: q.b });
    const col = (key, list, name) => h('div', { class: 'reel' }, list.map((i) => { const b = h('button', { class: 'word', 'data-k': key + i, 'aria-pressed': 'false', onclick: () => { pick[key] = i; for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b); if ('a' in pick && 'b' in pick) check(); } }, es(name(i))); return b; }));
    const check = () => {
      running = false; reels.inert = true; const ok = pick.a === q.a && pick.b === q.b; if (ok) { score++; run++; } else run = 0;
      for (const [k, i] of [['a', q.a], ['b', q.b]]) $(`[data-k=${k}${i}]`, reels).classList.add('good'); for (const k of ['a', 'b']) if (pick[k] !== q[k]) $(`[data-k=${k}${pick[k]}]`, reels).classList.add('bad');
      v.count.textContent = String(score); v.say(ok ? 'good' : 'bad', h('p', {}, h('b', {}, ok ? (run > 2 ? `¡${run} seguidas! ` : '¡Eso! ') : 'It’s '), es(q.es))); const heard = play(q.es); v.button('Next', next); if (ok) heard.then((all) => { if (all && v.open && v.foot.contains(btn)) next(); }); const btn = $('#continue', v.foot);
    };
    const reels = h('div', { class: 'reels' }, col('a', q.starts, (i) => STARTS[i][0]), col('b', q.ends, (i) => ENDS[i][0]));
    put(blank(v.body), h('p', { class: 'ask' }, 'Say it aloud, then pick a start and an end. The clock stops while you listen.'), h('div', { class: 'spin en' }, h('span', {}, STARTS[q.a][1]), h('span', {}, ENDS[q.b][1])), reels); running = true;
  };
  next();
}

/* ---------- prices by ear ---------- */
function prices() {
  const v = full('prices'); let list = [], i = -1, right = 0, level = 0;
  const pickLevel = () => { v.body.dataset.kind = 'levels'; put(blank(v.body), h('p', { class: 'ask' }, 'Type the number you hear.'), options(v, NUMBER_LEVELS.map((l) => l[0]), (k) => { level = k; list = shuffle(NUMBER_LEVELS[k][1]).slice(0, 10); next(); })); };
  const next = () => {
    v.clear(); if (++i >= 10) return over(v, right === 10 ? '¡Las diez!' : 'Números', `${right} of 10 heard right.`, 'prices', right * (level + 1), prices);
    const n = list[i], clip = level === 2 ? `Son ${pesos(n)}` : sayNumber(n); let typed = ''; Object.assign(v.body.dataset, { kind: 'number', n }); v.progress(i / 10);
    const out = h('output', { class: 'price' }, '–'), key = (k) => { if (k === '⌫') typed = typed.slice(0, -1); else if (k === 'OK') { if (typed) done(); return; } else if (typed.length < 3) typed += k; out.textContent = typed || '–'; };
    const pad = h('div', { class: 'pad' }, [...'123456789', '⌫', '0', 'OK'].map((k) => h('button', { class: k === 'OK' ? 'primary' : 'soft', 'data-k': k, 'aria-label': k === '⌫' ? 'Delete' : k, onclick: () => key(k) }, k)));
    const done = () => { const ok = Number(typed) === n; if (ok) right++; pad.inert = true; play(clip); v.say(ok ? 'good' : 'bad', h('p', {}, h('b', {}, `${ok ? '¡Eso!' : 'It was'} ${n} `), es(clip))); v.button('Continue', next); v.keys = null; };
    put(blank(v.body), h('div', { class: 'hero' }, speakBtn(clip)), out, pad); play(clip);
    v.keys = (e) => { if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('⌫'); else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') key('OK'); else if (e.key === ' ') { e.preventDefault(); play(clip); } };
  };
  pickLevel();
}

/* ---------- scenes ---------- */
function scene(s) {
  const v = full('scene'), chat = h('div', { class: 'chat' }), now = h('div'); let i = -1, right = 0, memory = false;
  const line = (who, text, en) => { const b = h('div', { class: 'msg ' + who }, es(text), h('small', { class: en ? '' : 'hide' }, en)); chat.append(b); return b; };
  const start = (m) => { memory = m; v.clear(); put(blank(v.body), chat, now); next(); };
  const next = async () => {
    v.clear(); if (++i >= s.turns.length) { const id = 's-' + s.id; S.best[id] = Math.max(S.best[id] || 0, memory && right === s.turns.length ? 2 : 1); save(); practised(); v.progress(1); now.replaceChildren(h('div', { class: 'hero' }, h('h2', { class: 'shout' }, right === s.turns.length ? '¡Qué nivel!' : '¡Bien!'), h('p', {}, `${right} of ${s.turns.length} on the first try.`))); v.button('Done', v.close, 'done'); v.foot.append(h('button', { class: 'link wide', id: 'again', onclick: () => { v.close(); scene(s); } }, 'Play it again')); v.body.scrollTop = 1e6; return; }
    const [npc, npcEn, goal, good, ...bad] = s.turns[i]; let first = true; v.progress(i / s.turns.length); v.body.dataset.kind = 'turn';
    const b = line('them', npc), tr = b.querySelector('small'); tr.textContent = npcEn; b.append(h('span', { class: 'row' }, h('button', { class: 'link', onclick: () => play(npc) }, 'again'), h('button', { class: 'link', onclick: () => play(npc, { slow: true }) }, 'slowly'), h('button', { class: 'link', onclick: (e) => { tr.classList.remove('hide'); e.target.remove(); } }, 'translate')));
    const said = async () => { if (first) right++; now.replaceChildren(); v.clear(); line('me', good[0], good[1]); v.body.scrollTop = 1e6; await play(good[0]); if (v.open) next(); };
    const ask = h('p', { class: 'ask' }, 'You: ', h('b', {}, goal));
    if (memory) now.replaceChildren(ask, sayIt(v, { es: good[0], alts: [], type: 'p' }, (ok) => { if (!ok) first = false; said(); }));
    else { const list = shuffle([good, ...bad]); now.replaceChildren(ask, options(v, list.map((o) => es(o[0])), (k, bs) => { if (list[k] === good) return said(); first = false; bs[k].disabled = true; bs[k].classList.add('bad'); v.say('bad', h('p', {}, list[k][1])); v.body.scrollTop = 1e6; })); }
    v.body.scrollTop = 1e6; play(npc);
  };
  v.body.dataset.kind = 'intro'; put(v.body, h('div', { class: 'hero' }, h('div', { class: 'emoji' }, s.emoji), h('h2', { class: 'shout' }, s.title), h('p', {}, s.place)));
  v.button('With choices', () => start(false), 'choices'); v.foot.append(h('button', { class: 'soft wide', id: 'memory', onclick: () => start(true) }, 'From memory, out loud'));
}

export const GAMES = [
  { id: 'loteria', emoji: '🎴', title: 'Lotería', what: 'Mexican bingo: hear the card, find it, beat Doña Lupe to a line', unit: 'points', play: loteria },
  { id: 'stand', emoji: '🌮', title: 'The taco stand', what: 'Eight customers order by voice. Make it, then say the price', unit: 'pesos in tips', play: stand },
  { id: 'machine', emoji: '🎰', title: 'The sentence machine', what: '90 seconds: join two halves into as many sentences as you can', unit: 'sentences', play: machineGame },
  { id: 'prices', emoji: '💵', title: 'Prices by ear', what: 'Hear a number, type it', unit: 'points', play: prices },
];
GAMES.scene = scene;
