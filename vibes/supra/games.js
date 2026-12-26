// games.js - the supra (serve guests who order by voice), twins (near sounds), marshrutka (catch the bus), and the scenes.
import { h, ka } from './dom.js';
import { TWINS, TWIN_ROUNDS, sayNumber, sayOrder, supraRound, twinRounds, busRound, grouped, shuffle, latin } from './core.js';
import { S, save, practised, full, setKeys, speakBtn, keypad } from './app.js';
import { play, stop, unlock } from './audio.js';

const blank = (v) => { stop(); setKeys(null); v.foot.replaceChildren(); v.foot.className = 'foot'; };
const best = (id, n) => { practised(); const top = n > (S.best[id] || 0); if (top) { S.best[id] = n; save(); } return top; };
const verdict = (v, ok, title, detail, label, go) => {
  const b = h('button', { class: 'primary wide', id: 'continue', onclick: go }, label);
  v.foot.replaceChildren(h('div', { class: 'verdict', role: 'status' }, h('b', {}, title), detail), b); v.foot.className = 'foot ' + (ok ? 'good' : 'bad'); b.focus({ preventScroll: true });
};
const ending = (v, icon, word, tr, text, again) => {
  blank(v); v.progress(1); v.body.dataset.stage = 'end';
  v.body.replaceChildren(h('div', { class: 'hero' }, h('div', { class: 'emoji' }, icon), ka(word, 'huge phrase'), h('div', { class: 'tr' }, tr), h('div', { class: 'en' }, text)));
  play(word); v.foot.append(h('button', { class: 'soft wide', id: 'again', onclick: () => { v.close(); again(); } }, 'Play again'), h('button', { class: 'primary wide', id: 'done', onclick: v.close }, 'Done'));
};

/* ---------- the supra ---------- */
export function supra() {
  unlock(); const v = full('supra'), N = 8, faces = shuffle(['👵', '👨‍🌾', '👩‍🎓', '🧔', '👴', '👷', '👩‍🍳', '👨‍🎤']); let i = 0, grapes = 0;
  const tally = () => { v.count.textContent = `🍇 ${grapes}`; };
  const next = () => {
    blank(v); v.progress(i / N); tally(); delete v.body.dataset.stage; v.body.scrollTop = 0;
    if (i === N) { const top = best('supra', grapes); return ending(v, '🍷', 'გაუმარჯოს!', 'gaumarjos!', `The table is empty: ${grapes} grapes${top ? ', your best evening.' : `. Best: ${S.best.supra}.`}`, supra); }
    const R = supraRound(i), said = sayOrder(R.order), tray = new Map(); let pay = 5, helped = 0;
    v.body.dataset.order = JSON.stringify(R.order.map((o) => [o.it.id, o.n])); v.body.dataset.price = R.price || '';
    const help = h('div', { class: 'helptext' }), worth = h('span', { class: 'worth' }), cost = () => { worth.textContent = `${pay} 🍇`; };
    // help comes in two steps: the order in writing, then in Latin letters
    const hint = h('button', { class: 'link', onclick: () => { helped++; pay = Math.max(1, pay - 2); cost(); help.append(helped === 1 ? ka(said.ka) : h('div', { class: 'tr' }, said.tr)); hint.textContent = 'In Latin letters'; if (helped > 1) hint.remove(); } }, 'Show it written');
    const guest = (clips, extra, ...more) => h('div', { class: 'customer' }, h('div', { class: 'face' }, faces[i]), h('div', { class: 'bubble' }, speakBtn(clips), extra, h('div', { class: 'row' }, worth, more)));
    const dishes = R.menu.map((it) => {
      const n = h('b', { class: 'n' }), less = h('button', { class: 'less', hidden: true, 'aria-label': `One ${it.en} less`, onclick: () => add(-1) }, '−');
      const add = (d) => { const c = Math.max(0, Math.min(12, (tray.get(it.id) || 0) + d)); if (c) tray.set(it.id, c); else tray.delete(it.id); n.textContent = c || ''; less.hidden = !c; give.disabled = !tray.size; };
      return h('div', { class: 'good1' }, h('button', { class: 'crate', 'data-id': it.id, 'aria-label': it.en, onclick: () => add(1) }, h('span', { class: 'emoji' }, it.emoji), ka(it.ka), n), less);
    });
    const give = h('button', { class: 'primary wide', id: 'give', disabled: true, onclick: () => {
      const ok = R.order.length === tray.size && R.order.every((o) => tray.get(o.it.id) === o.n);
      if (!ok) { pay = 0; result(false, said.clips, h('span', {}, R.order.map((o) => `${o.n} × ${o.it.emoji} `), h('small', {}, said.tr))); return; }
      if (R.price) bill(); else result(true, null, ka(said.ka));
    } }, 'Bring it');
    v.body.replaceChildren(guest(said.clips, help, hint), h('div', { class: 'crates' }, dishes)); v.foot.append(give); cost(); play(said.clips);
    setKeys((e) => { if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); play(said.clips); } });
    function bill() {
      const p = sayNumber(R.price), clips = [...p.clips, 'ლარი']; pay += 2; v.foot.replaceChildren(); v.body.dataset.stage = 'bill';
      v.body.replaceChildren(h('p', { class: 'ask' }, 'The kitchen calls out the bill. Ring it up in lari.'), h('div', { class: 'customer' }, h('div', { class: 'face' }, '👩‍🍳'), h('div', { class: 'bubble' }, speakBtn(clips), h('div', { class: 'row' }, worth))),
        keypad((x) => { delete v.body.dataset.stage; const ok = x === R.price; if (!ok) pay = 1; result(ok, clips, h('span', {}, h('b', {}, `${grouped(R.price)} ₾ `), ka(p.ka), h('small', {}, p.parts.map((q) => q[1]).join(' ')))); }, 4)); cost(); play(clips);
    }
    function result(ok, again, detail) {
      grapes += pay; i++; tally(); v.body.querySelectorAll('.crates button, .keypad button').forEach((b) => (b.disabled = true));
      verdict(v, ok, ok ? `გმადლობთ! +${pay}` : pay ? `Not quite. +${pay}` : 'Not what they asked for', detail, i === N ? 'Finish' : 'Next guest', next); play(ok ? 'გმადლობთ' : again);
    }
  };
  next();
}

/* ---------- twins ---------- */
export function twins(only = null) {
  unlock(); const v = full('twins');
  const score = (f) => { const [a, b] = S.ears[f.id] || [0, 0]; return b ? `${Math.round((100 * a) / b)} %` : 'new'; };
  const card = (w, onclick, k) => h('button', { class: 'opt twin', 'data-ka': w.ka, onclick }, k ? h('kbd', {}, k) : '', h('span', { class: 'emoji' }, w.emoji), ka(w.ka, 'mid'), h('small', { class: 'tr' }, w.tr), h('small', {}, w.en));
  // first a table of the families to compare freely, then twelve questions
  const table = () => {
    blank(v); v.progress(0); v.body.dataset.stage = 'table';
    v.body.replaceChildren(h('p', { class: 'intro' }, 'Georgian has threes where English has twos: a puffed sound, a held one and a voiced one. Tap the words to compare them, then test your ear.'),
      ...TWINS.map((f) => h('section', { class: 'family' }, h('h3', {}, ka(f.title, 'mid'), h('span', { class: 'grow' }), h('small', {}, score(f)), h('button', { class: 'soft', 'data-family': f.id, onclick: () => quiz(f.id) }, 'Test')), h('p', {}, f.tip),
        ...f.sets.map((set) => h('div', { class: 'opts n' + set.length }, set.map((w) => card(w, () => play(w.ka))))))));
    v.foot.append(h('button', { class: 'primary wide', id: 'mixed', onclick: () => quiz(null) }, 'Test on all of them'));
  };
  const quiz = (id) => {
    const rounds = twinRounds(S.ears, id); let i = 0, right = 0; v.body.dataset.stage = 'quiz';
    const next = () => {
      blank(v); v.progress(i / TWIN_ROUNDS); v.count.textContent = `${right}`; v.body.scrollTop = 0;
      if (i === TWIN_ROUNDS) { v.count.textContent = ''; practised(); return ending(v, '👂', right > 8 ? 'ყოჩაღ!' : 'კარგი', right > 8 ? 'q’ochagh!' : 'k’argi', `${right} of ${TWIN_ROUNDS} heard right.${right > 8 ? '' : ' Guessing gives about half. It comes with a few days of practice.'}`, () => twins()); }
      const { family, set, at } = rounds[i], w = set[at]; let over = false; v.body.dataset.ka = w.ka;
      const btns = set.map((x, k) => card(x, () => (over ? play(x.ka) : choose(k)), String(k + 1)));
      const choose = (k) => {
        if (over || !set[k]) return; over = true; const ok = k === at, e = (S.ears[family.id] ||= [0, 0]); e[1]++; if (ok) { e[0]++; right++; } save(); i++;
        btns[k].classList.add(ok ? 'good' : 'bad'); btns[at].classList.add('good');
        verdict(v, ok, ok ? 'Right' : `It was ${w.tr}`, h('small', {}, 'Tap the words to compare them.'), 'Continue', next); if (!ok) v.body.append(h('p', { class: 'note' }, family.tip)); play(w.ka);
      };
      v.body.replaceChildren(h('p', { class: 'ask' }, 'Which one do you hear?'), h('div', { class: 'hero' }, speakBtn(w.ka, true)), h('div', { class: 'opts n' + set.length }, btns)); play(w.ka);
      setKeys((e) => { if (/^[1-3]$/.test(e.key)) choose(e.key - 1); if (e.key === ' ') { e.preventDefault(); play(w.ka); } });
    };
    next();
  };
  if (typeof only === 'string') quiz(only); else table();
}

/* ---------- marshrutka ---------- */
export function marshrutka() {
  unlock(); const v = full('marshrutka'); let i = 0, caught = 0, lives = 3, last = null, timer = 0; v.onClose.push(() => clearTimeout(timer));
  const tally = () => { v.count.textContent = `🚐 ${caught}  ${'❤️'.repeat(lives)}`; };
  const intro = () => {
    v.body.dataset.stage = 'intro'; v.body.replaceChildren(h('div', { class: 'hero' }, h('div', { class: 'emoji' }, '🚐'), h('h2', {}, 'Marshrutka'), h('p', {}, 'At the station a driver calls out a town. Three minibuses drive past, with signs in Georgian only. Tap the right one before it leaves. They get faster, and you can miss two.')));
    v.foot.append(h('button', { class: 'primary wide', id: 'go', onclick: next }, 'To the station'));
  };
  const next = () => {
    blank(v); clearTimeout(timer); v.body.scrollTop = 0; tally();
    if (!lives) { const top = best('bus', caught); return ending(v, '🏔️', 'გზა მშვიდობისა', 'gza mshvidobisa', `${caught} ${caught === 1 ? 'bus' : 'buses'} caught${top ? ', your best run.' : `. Best: ${S.best.bus || 0}.`} And a good journey.`, marshrutka); }
    const R = busRound(i, last), t = R.town; last = t; i++; let over = false; v.body.dataset.stage = 'bus'; v.body.dataset.ka = t.ka;
    const end = (k) => {
      if (over) return; over = true; clearTimeout(timer); const ok = R.signs[k] === t; road.classList.add('stopped'); if (ok) caught++; else lives--; tally();
      if (k !== undefined) buses[k].classList.add(ok ? 'good' : 'bad'); buses[R.signs.indexOf(t)].classList.add('good'); buses.forEach((b) => (b.disabled = true));
      verdict(v, ok, ok ? 'On board' : k === undefined ? 'It’s gone' : 'Wrong bus', h('span', {}, ka(t.ka), ` ${t.en}`, h('small', {}, t.about)), lives ? 'Next' : 'Finish', next); if (!ok) play(t.ka);
    };
    const buses = R.signs.map((s, k) => h('button', { class: 'bus', 'data-ka': s.ka, style: `animation-duration:${R.seconds}s;animation-delay:${(k * R.seconds) / 14}s`, onclick: () => end(k) }, h('span', { class: 'sign' }, ka(s.ka)), h('span', { class: 'windows', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { class: 'wheels', 'aria-hidden': 'true' })));
    const road = h('div', { class: 'road' }, buses.map((b) => h('div', { class: 'lane' }, b)));
    v.body.replaceChildren(h('div', { class: 'call' }, h('span', { class: 'emoji' }, '📢'), S.sound ? speakBtn(t.ka) : '', i <= 3 || !S.sound ? h('b', {}, t.tr) : ''), road, h('div', { class: 'clock', 'aria-hidden': 'true' }, h('i', { style: `animation-duration:${R.seconds * 1.15}s` })));
    v.progress(1 - 1 / (1 + i / 12)); if (S.sound) play(t.ka);
    timer = setTimeout(() => end(), R.seconds * 1150 + 100);
    setKeys((e) => { if (/^[1-3]$/.test(e.key)) end(e.key - 1); if (e.key === ' ' && S.sound) { e.preventDefault(); play(t.ka); } });
  };
  intro();
}

/* ---------- scenes ---------- */
// A conversation of five turns: with three replies to choose from, or said aloud from memory and compared.
export function scene(s) {
  unlock(); const v = full('scene'), chat = h('div', { class: 'chat' }), now = h('div'), N = s.turns.length; let i = -1, right = 0, memory = false, open = true; v.onClose.push(() => { open = false; });
  const lat = (t) => S.translit !== 'never' && h('small', { class: 'tr' }, latin(t)), down = () => { v.body.scrollTop = 1e6; };
  const start = (m) => { memory = m; v.body.replaceChildren(chat, now); next(); };
  const next = () => {
    blank(v); if (++i >= N) return finish();
    const [npc, npcEn, goal, good, ...bad] = s.turns[i]; let first = true, over = false; v.progress(i / N); v.body.dataset.stage = 'turn'; v.body.dataset.turn = i;
    const en = h('small', { hidden: true }, npcEn), show = h('button', { class: 'link', onclick: () => { en.hidden = false; show.remove(); down(); } }, 'translate');
    chat.append(h('div', { class: 'msg them' }, ka(npc), lat(npc), en, h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => play(npc) }, 'again'), h('button', { class: 'link', onclick: () => play(npc, { slow: true }) }, 'slowly'), show)));
    const said = async () => {
      if (over) return; over = true; if (first) right++; now.replaceChildren(); blank(v); chat.append(h('div', { class: 'msg me' }, ka(good[0]), lat(good[0]), h('small', {}, good[1]))); down();
      await play(good[0]); if (open) next();
    };
    const ask = h('p', { class: 'ask' }, 'You: ', h('b', {}, goal));
    if (memory) {
      const reveal = h('button', { class: 'primary wide', id: 'reveal', onclick: () => {
        now.replaceChildren(ask, h('div', { class: 'hero' }, ka(good[0], 'mid'), h('div', { class: 'tr' }, latin(good[0])), speakBtn(good[0]))); play(good[0]);
        const no = h('button', { class: 'soft', id: 'no', onclick: () => { first = false; said(); } }, 'Not quite'), yes = h('button', { class: 'primary', id: 'yes', onclick: said }, 'I said it');
        v.foot.replaceChildren(h('div', {}, 'Did you say that, more or less?'), h('div', { class: 'two' }, no, yes)); setKeys((e) => { if (e.key === '1') no.click(); if (e.key === '2') yes.click(); }); down();
      } }, 'Say it aloud, then compare');
      now.replaceChildren(ask); v.foot.append(reveal); setKeys((e) => { if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); play(npc); } });
    } else {
      const list = shuffle([good, ...bad]), btns = list.map((o, k) => h('button', { class: 'opt', 'data-ka': o[0], onclick: () => choose(k) }, h('kbd', {}, String(k + 1)), ka(o[0]), lat(o[0])));
      const choose = (k) => {
        if (over || !list[k] || btns[k].disabled) return; if (list[k] === good) return void said();
        first = false; btns[k].disabled = true; btns[k].classList.add('bad'); v.foot.className = 'foot bad'; v.foot.replaceChildren(h('p', { class: 'why', role: 'status' }, list[k][1])); down();
      };
      now.replaceChildren(ask, h('div', { class: 'opts one replies' }, btns)); setKeys((e) => { if (/^[1-3]$/.test(e.key)) choose(e.key - 1); if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); play(npc); } });
    }
    down(); play(npc);
  };
  const finish = () => {
    const id = 's-' + s.id, all = right === N; S.best[id] = Math.max(S.best[id] || 0, memory && all ? 2 : 1); practised(); v.progress(1); v.body.dataset.stage = 'end';
    now.replaceChildren(h('div', { class: 'hero' }, ka(all ? 'ყოჩაღ!' : 'კარგი', 'huge phrase'), h('div', { class: 'en' }, `${right} of ${N} on the first try.`))); play(all ? 'ყოჩაღ!' : 'კარგი');
    v.foot.append(h('button', { class: 'soft wide', id: 'again', onclick: () => { v.close(); scene(s); } }, 'Play it again'), h('button', { class: 'primary wide', id: 'done', onclick: v.close }, 'Done')); down();
  };
  v.body.dataset.stage = 'intro'; v.body.replaceChildren(h('div', { class: 'hero' }, h('div', { class: 'emoji' }, s.emoji), h('h2', {}, s.title), h('p', {}, s.place)));
  v.foot.append(h('button', { class: 'primary wide', id: 'choices', onclick: () => start(false) }, 'With choices'), h('button', { class: 'soft wide', id: 'memory', onclick: () => start(true) }, 'From memory, out loud'));
}
