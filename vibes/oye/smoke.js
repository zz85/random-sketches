// Headless end-to-end check over CDP (zero deps). Headless Chrome has no GPU, so the speech model is
// tools/fake-voxtral-worker.js, which speaks the real worker's messages; everything else is real:
// the page, the audio worklet (a file played through it, then Chrome's fake microphone), line
// cutting, the OPUS-MT translator on WASM (downloaded from Hugging Face on the first run), the
// layout, the vocal separator on WASM (its real model, from Hugging Face on the first run), and an
// offline reload through the service worker.
//   node smoke.js        (CHROME=/path/to/chrome to override)
// Writes smoke_*.png.
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { launch, sleep, waitFor } from './cdp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(DIR);
const PORT = 8817;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.css': 'text/css', '.wav': 'audio/wav' };
let offline = false;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (offline || !f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(offline ? 503 : 404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

// a WAV of a warbling tone: what it says doesn't matter to the fake model, only how long it is
function wav(file, seconds, sr = 44100) {
  const n = Math.floor(seconds * sr), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * (220 + 40 * Math.sin(i / sr * 3)) * i / sr)), 44 + i * 2);
  fs.writeFileSync(file, b);
}
const song = path.join(os.tmpdir(), 'oye-smoke.wav');
const mic = path.join(os.tmpdir(), 'oye-smoke-mic.wav');
const short = path.join(os.tmpdir(), 'oye-smoke-short.wav');
wav(song, 14);
wav(short, 5);   // the separator runs on one WASM thread here, many times slower than real time
wav(mic, 30, 48000);

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const b = await launch({ port: 9371, width: 1100, height: 760, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${mic}`] });
  const errors = [];
  const collect = () => {
    for (const e of b.events.splice(0)) {
      if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') errors.push(e.params.args.map((a) => a.value || a.description).join(' '));
      if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
    }
  };
  const shot = async (name) => { const r = await b.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, `smoke_${name}.png`), Buffer.from(r.result.data, 'base64')); };
  const ev = (js) => b.evaluate(js);
  const lines = () => ev(`[...document.querySelectorAll('.pane .line')].map((l) => ({ en: l.querySelector('.en').textContent, es: l.querySelector('.es span').textContent, pending: l.querySelector('.en').classList.contains('pending') }))`);
  try {
    const url = `http://127.0.0.1:${PORT}/oye/?nogpucheck&voxtralWorker=./tools/fake-voxtral-worker.js`;
    await b.send('Page.navigate', { url });
    await waitFor(() => ev(`!!document.querySelector('.pane')`), 10000);
    check('no start prompt: Voxtral loads with the page', await ev(`!document.querySelector('#start') && document.querySelectorAll('.pane').length === 1 && document.querySelector('.pane .name').textContent.includes('Voxtral')`));
    check('sources are off until an engine is ready', await ev(`document.querySelector('#micBtn').disabled && document.querySelector('#file').disabled`));
    await waitFor(() => ev(`document.querySelector('#status').textContent.startsWith('Ready')`), 240000);
    check('engine and translator load', true, await ev(`document.querySelector('.pane .meta').textContent`));

    // a file: played through the worklet; the fake model hears it and the lines get translated
    const doc = await b.send('DOM.getDocument', {});
    const input = await b.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: input.result.nodeId, files: [song] });
    await waitFor(() => ev(`!!window.oye.source && window.oye.source.kind === 'file'`), 10000);
    check('the file plays in the player bar', await ev(`!document.querySelector('#player').hidden && !document.querySelector('#player audio').paused`));
    await waitFor(() => ev(`document.querySelector('.live .es').textContent.split(' ').length >= 4`), 15000);
    await sleep(1500);
    await shot('live');
    const draft = await ev(`document.querySelector('.live .en').textContent`);
    check('the line being heard shows, with a draft translation', draft.length > 0, JSON.stringify(draft));
    await waitFor(async () => (await ev(`!window.oye.source && ![...window.oye.panes.values()].some((p) => p.running)`)), 30000);
    await waitFor(async () => (await lines()).every((l) => !l.pending), 30000);
    const L = await lines();
    check('lines are cut at sentence ends', L.length >= 3 && L[0].es === 'Buenas tardes a todos.', JSON.stringify(L.map((l) => l.es)));
    check('each line is translated', L.every((l) => l.en && !/…/.test(l.en)), JSON.stringify(L.map((l) => l.en)));
    check('the translation is English', /good afternoon/i.test(L[0].en) && /music|Chile/i.test(L[1].en), L[0].en);
    check('every word of the file was heard (the flush at the end)', L.map((l) => l.es).join(' ').includes('Violeta Parra'));
    check('the player bar hides at the end', await ev(`document.querySelector('#player').hidden`));
    await shot('file');

    // read aloud with the built-in voices: headless Chrome has none, so record what would be read
    await ev(`(() => { window.__spoken = []; speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend?.(), 30); }; speechSynthesis.cancel = () => {}; })()`);
    await ev(`document.querySelector('.line .en').click()`);
    await sleep(100);
    const tapped = await ev(`window.__spoken`);
    check('tapping a line reads its translation', tapped.length === 1 && tapped[0].text === L[0].en && /^en/.test(tapped[0].lang), JSON.stringify(tapped));
    await ev(`document.querySelector('#speakBtn').click()`);
    check('the read-aloud button turns on, and is kept', await ev(`document.querySelector('#speakBtn').getAttribute('aria-pressed') === 'true' && localStorage.getItem('oye-speak') === '1'`));
    await ev(`window.__spoken = []`);

    // the microphone (Chrome's fake capture plays a WAV)
    const before = L.length;
    await ev(`document.querySelector('#micBtn').click()`);
    await waitFor(() => ev(`window.oye.source?.kind === 'mic'`), 10000);
    check('with the microphone, read aloud says the mic pauses for it', /pauses while a line is read/.test(await ev(`document.querySelector('#status').textContent`)));
    // while a line is read the engines hear silence, and the waveform says so; then the mic again
    await ev(`(() => { window.__talking = true; Object.defineProperty(speechSynthesis, 'speaking', { configurable: true, get: () => window.__talking }); })()`);
    await sleep(700);
    const h0 = await ev(`window.oye.hushedSamples`), dimmed = await ev(`document.querySelector('.level').classList.contains('hushed')`);
    await ev(`window.__talking = false`);
    await sleep(800);
    const h1 = await ev(`window.oye.hushedSamples`);
    await sleep(600);
    const h2 = await ev(`window.oye.hushedSamples`);
    check('the microphone pauses while a line is read, and comes back after', h0 > 8000 && dimmed && h2 === h1 && !(await ev(`document.querySelector('.level').classList.contains('hushed')`)), `${h0} samples silenced, then ${h1} -> ${h2}`);
    check('the pause is an option, on by default', await ev(`document.querySelector('#pauseMic').checked`));
    await waitFor(() => ev(`window.oye.source?.kind === 'mic'`), 10000);
    check('the stop button replaces the sources', await ev(`!document.querySelector('#stopBtn').hidden && document.querySelector('#micBtn').hidden`));
    await waitFor(async () => (await lines()).length >= before + 2, 30000);
    const p0 = await ev(`Math.max(...window.oye.peaks.slice(-30))`);
    await ev(`(() => { const g = document.querySelector('#gain'); g.value = '12'; g.dispatchEvent(new Event('input')); })()`);
    await sleep(800);
    const p1 = await ev(`Math.max(...window.oye.peaks.slice(-20))`);
    check('the waveform shows the input, and the gain raises it', p0 > 0.05 && p1 > p0 * 2.5, `${p0.toFixed(3)} -> ${p1.toFixed(3)} at +12 dB`);
    check('the gain shows in dB and is kept', await ev(`document.querySelector('#gainOut').textContent === '+12 dB' && localStorage.getItem('oye-gain') === '12'`));
    await shot('gain');
    await ev(`(() => { const g = document.querySelector('#gain'); g.value = '0'; g.dispatchEvent(new Event('input')); })()`);
    await ev(`document.querySelector('#stopBtn').click()`);
    await waitFor(async () => (await ev(`![...window.oye.panes.values()].some((p) => p.running)`)), 15000);
    await waitFor(async () => (await lines()).every((l) => !l.pending), 20000);
    await sleep(300);
    const spoken = await ev(`window.__spoken`), mL = (await lines()).slice(before);
    // tap what was said to hear it in its own language, and the translation in the other
    await ev(`window.__spoken = []; document.querySelector('.line .es span').click()`);
    await sleep(200);
    await ev(`document.querySelector('.line .en').click()`);
    await sleep(200);
    const tapped2 = await ev(`window.__spoken`);
    check('tapping what was said reads it in its language, tapping the translation in the other', tapped2.length === 2 && /^es/.test(tapped2[0].lang) && tapped2[0].text === 'Buenas tardes a todos.' && /^en/.test(tapped2[1].lang), JSON.stringify(tapped2));
    await ev(`window.__spoken = []`);
    check('each new translation is read aloud, in order', spoken.length >= 2 && spoken.every((x, i) => x.text === mL[i].en), JSON.stringify(spoken.map((x) => x.text)));
    await ev(`document.querySelector('#speakBtn').click()`);
    check('the read-aloud button turns off', await ev(`document.querySelector('#speakBtn').getAttribute('aria-pressed') === 'false' && localStorage.getItem('oye-speak') === '0'`));
    // Supertonic 2 on this device (real model on WASM, from Hugging Face on the first run)
    await ev(`window.oye.setSpeakEngine('supertonic')`);
    await waitFor(() => ev(`window.oye.voices.supertonic.loaded`), 300000);
    check('Supertonic loads, with its ten voices', await ev(`document.querySelector('#speakState').textContent === 'ready' && document.querySelectorAll('#voice-es option').length === 11`));
    await ev(`document.querySelector('.line .en').click()`);
    await waitFor(() => ev(`!!window.oye.voices.supertonic.last`), 60000);
    const st = await ev(`window.oye.voices.supertonic.last`);
    check('Supertonic reads a tapped line', st.text === (await lines())[0].en && st.lang === 'en' && st.seconds > 0.5 && st.seconds < 6, JSON.stringify(st));
    await ev(`(() => { window.oye.voices.supertonic.last = null; const s = document.querySelector('#voice-en'); s.value = 'M2'; s.dispatchEvent(new Event('change')); })()`);
    await ev(`window.oye.speaker.say('Hoy vamos a hablar de la música popular de Chile.', 'es')`);
    await waitFor(() => ev(`!!window.oye.voices.supertonic.last`), 60000);
    const st2 = await ev(`window.oye.voices.supertonic.last`);
    check('Supertonic reads Spanish, and each language keeps its voice', st2.lang === 'es' && st2.voice === '' && await ev(`localStorage.getItem('oye-voice-supertonic-en') === 'M2'`), JSON.stringify(st2));
    await ev(`window.oye.speaker.stop(); window.oye.setSpeakEngine('system')`);
    check('the microphone is heard, and Stop finishes it', (await lines()).length >= before + 2 && await ev(`!!document.querySelector('.divider')`));

    // text size and the Spanish toggle
    await ev(`document.querySelector('#sizeBtn').click()`);
    check('text size steps up', await ev(`document.body.dataset.size === 'l'`));
    await ev(`document.querySelector('#showEs').click()`);
    check('the Spanish can be hidden', await ev(`getComputedStyle(document.querySelector('.line .es')).display === 'none'`));
    await ev(`document.querySelector('#showEs').click(); document.querySelector('#sizeBtn').click(); document.querySelector('#sizeBtn').click(); document.querySelector('#sizeBtn').click()`);

    // alignment: centred by default, left on click, kept
    check('captions are centred by default', await ev(`document.body.dataset.align === 'center' && getComputedStyle(document.querySelector('.line .en')).textAlign === 'center'`));
    await shot('center');
    await ev(`document.querySelector('#alignBtn').click()`);
    check('the alignment button left-aligns them, and it is kept', await ev(`getComputedStyle(document.querySelector('.line .en')).textAlign !== 'center' && localStorage.getItem('oye-align') === 'left'`));
    await ev(`document.querySelector('#alignBtn').click()`);

    // narrow screen
    await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    check('no sideways scroll on a phone', await ev(`document.documentElement.scrollWidth <= innerWidth + 1`));
    await shot('phone');
    await b.send('Emulation.clearDeviceMetricsOverride', {});

    // both engines side by side on the same file
    await b.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/oye/?nogpucheck&voxtralWorker=./tools/fake-voxtral-worker.js&rewriteWorker=./tools/fake-rewrite-worker.js&graniteWorker=./tools/fake-granite-worker.js&engines=voxtral,granite` });
    await waitFor(() => ev(`!!document.querySelector('.pane')`), 10000);
    await ev(`document.querySelector('#moreBtn').click()`);
    await shot('menu');
    check('the engines menu lists Granite, ticked by ?engines', await ev(`!document.querySelector('#moreMenu').hidden && [...document.querySelectorAll('#engines input')].map((c) => c.checked).join() === 'true,true'`));
    await ev(`document.body.click()`);
    await waitFor(() => ev(`document.querySelector('#status').textContent.startsWith('Ready')`), 120000);
    check('two columns', await ev(`document.querySelector('#panes').dataset.n === '2' && document.querySelectorAll('.pane').length === 2`));
    check('the keywords box shows with Granite', await ev(`!document.querySelector('#keywords').hidden`));
    await ev(`(() => { const k = document.querySelector('#keywords'); k.value = 'Violeta Parra'; k.dispatchEvent(new Event('change')); })()`);
    const doc2 = await b.send('DOM.getDocument', {});
    const input2 = await b.send('DOM.querySelector', { nodeId: doc2.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: input2.result.nodeId, files: [song] });
    await waitFor(async () => (await ev(`!window.oye.source && ![...window.oye.panes.values()].some((p) => p.running)`)), 40000);
    await sleep(600);
    const both = await ev(`[...document.querySelectorAll('.pane')].map((p) => [...p.querySelectorAll('.line')].map((l) => ({ en: l.querySelector('.en').textContent, es: l.querySelector('.es span').textContent })))`);
    check('both columns caption the same file', both[0].length >= 3 && both[1].length >= 3, `${both[0].length} and ${both[1].length} lines`);
    check('Granite lines get their Spanish after their English', both[1].every((l) => l.es && l.es !== '…' && l.en));
    check('Granite was given the keywords', both[1].some((l) => l.en.includes('(Violeta Parra)')), JSON.stringify(both[1].map((l) => l.en)));
    await shot('compare');

    // the download: both columns, each line's time, Spanish and English, as a .txt
    const dl = await ev(`(async () => {
      let got = null;
      const orig = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { got = { name: this.download, href: this.href }; };
      document.querySelector('#saveBtn').click();
      document.querySelector('#saveMenu [data-kind="txt"]').click();
      HTMLAnchorElement.prototype.click = orig;
      return got && { name: got.name, text: await (await fetch(got.href)).text() };
    })()`);
    check('the download button saves the transcript and translation', dl && /^oye-transcript-.*\.txt$/.test(dl.name)
      && /== Voxtral/.test(dl.text) && /== Granite/.test(dl.text) && /\[0:\d\d\] ES: Buenas tardes/.test(dl.text) && /EN: Good afternoon/.test(dl.text), dl && dl.text.slice(0, 300));

    const srtOf = (kind) => ev(`(async () => {
      let got = null;
      const orig = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { got = { name: this.download, href: this.href }; };
      document.querySelector('#saveBtn').click();
      document.querySelector('#saveMenu [data-kind="${kind}"]').click();
      HTMLAnchorElement.prototype.click = orig;
      return got && { name: got.name, text: await (await fetch(got.href)).text(), menuHidden: document.querySelector('#saveMenu').hidden };
    })()`);
    const srt = await srtOf('srt'), srt2 = await srtOf('srt-both');
    const cues = srt.text.trim().split(/\n\n/).map((c) => c.split('\n'));
    const secs = (x) => { const [h, m, s] = x.replace(',', '.').split(':').map(Number); return h * 3600 + m * 60 + s; };
    const times = cues.map((c) => c[1].split(' --> ').map(secs));
    check('subtitles download as .srt, numbered and timed in order', /^oye-subtitles-.*\.srt$/.test(srt.name) && srt.menuHidden
      && cues.every((c, i) => c[0] === String(i + 1) && /^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/.test(c[1]))
      && times.every(([a, b], i) => b > a && (i === 0 || a >= times[i - 1][1])) && cues[0][2] === 'Good afternoon, everyone.' && cues[0].length === 3, `${cues.length} cues`);
    check('subtitles with both languages put what was said under the translation', /^oye-subtitles-.*-both\.srt$/.test(srt2.name) && /Good afternoon, everyone\.\nBuenas tardes a todos\./.test(srt2.text), srt2.text.slice(0, 120));

    // Granite off from the menu: its column goes, and the next visit remembers
    await ev(`(() => { const c = document.querySelectorAll('#engines input')[1]; c.click(); })()`);
    check('unticking Granite removes its column', await ev(`document.querySelectorAll('.pane').length === 1 && document.querySelector('#keywords').hidden && localStorage.getItem('oye-engines') === 'voxtral'`));

    // the direction: automatic by default, then es-en, then en-es
    check('the direction is automatic by default, each line tagged with its language', await ev(`window.oye.dir === 'auto' && document.querySelector('#dirBtn').textContent === 'español ⇄ English' && getComputedStyle(document.querySelector('.line .tag')).display !== 'none'`));
    await ev(`document.querySelector('#dirBtn').click()`);
    check('then Spanish to English', await ev(`window.oye.dir === 'es-en' && getComputedStyle(document.querySelector('.line .tag')).display === 'none'`));
    // English to Spanish: the other translator, and Granite's prompts follow the direction
    await ev(`document.querySelector('#dirBtn').click()`);
    await waitFor(() => ev(`document.querySelector('#status').textContent === ''`), 240000);
    check('the direction button turns the translation round', await ev(`window.oye.dir === 'en-es' && document.querySelector('#dirBtn').textContent === 'English → español' && document.querySelector('#srcLabel').textContent === 'EN'`));
    await ev(`document.querySelector('#clearBtn').click()`);
    const doc3 = await b.send('DOM.getDocument', {});
    const input3 = await b.send('DOM.querySelector', { nodeId: doc3.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: input3.result.nodeId, files: [song] });
    await waitFor(async () => (await ev(`!window.oye.source && ![...window.oye.panes.values()].some((p) => p.running)`)), 40000);
    await waitFor(async () => (await lines()).length && (await lines()).every((l) => !l.pending), 30000);
    const E = await lines();
    check('English is translated to Spanish', /buenas tardes/i.test(E[0].en) && /m[uú]sica/i.test(E.map((l) => l.en).join(' ')), JSON.stringify(E.slice(0, 2)));
    await shot('en-es');

    // automatic: a conversation in both languages, each line translated into the other
    await ev(`window.oye.setDir('auto')`);
    await waitFor(() => ev(`document.querySelector('#status').textContent === ''`), 60000);
    await ev(`window.oye.panes.get('voxtral').worker.postMessage({ type: 'mixed' }); document.querySelector('#clearBtn').click()`);
    const docA = await b.send('DOM.getDocument', {});
    const inputA = await b.send('DOM.querySelector', { nodeId: docA.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: inputA.result.nodeId, files: [song] });
    await waitFor(async () => (await ev(`!window.oye.source && ![...window.oye.panes.values()].some((p) => p.running)`)), 40000);
    await waitFor(async () => (await lines()).length >= 4 && (await lines()).every((l) => !l.pending), 30000);
    const M = await ev(`[...document.querySelectorAll('.pane .line')].map((l) => ({ from: l.dataset.from, said: l.querySelector('.es span').textContent, tr: l.querySelector('.en').textContent }))`);
    check('auto: each line in its own language, translated into the other', M.map((l) => l.from).join() === 'es,en,es,en'
      && /station/i.test(M[0].tr) && /calle|izquierda/i.test(M[1].tr) && /thank/i.test(M[2].tr) && /bienvenid|nada|día/i.test(M[3].tr), JSON.stringify(M));
    await shot('auto');

    // typed: English typed comes out in Spanish, Spanish typed in English
    await ev(`(() => { const b = document.querySelector('#typeBox'); b.value = 'Where is the nearest pharmacy?'; document.querySelector('#typeForm').requestSubmit(); })()`);
    await waitFor(() => ev(`(() => { const r = [...document.querySelectorAll('.line.typed')].at(-1); return r && !r.querySelector('.en').classList.contains('pending'); })()`), 20000);
    await ev(`(() => { const b = document.querySelector('#typeBox'); b.value = 'Mañana vamos a la playa con mis amigos.'; document.querySelector('#typeForm').requestSubmit(); })()`);
    await waitFor(() => ev(`[...document.querySelectorAll('.line.typed')].length === 2 && !document.querySelectorAll('.line.typed')[1].querySelector('.en').classList.contains('pending')`), 20000);
    const Ty = await ev(`[...document.querySelectorAll('.line.typed')].map((l) => ({ from: l.dataset.from, tr: l.querySelector('.en').textContent }))`);
    check('typed English is translated to Spanish, typed Spanish to English', Ty[0].from === 'en' && /farmacia/i.test(Ty[0].tr) && Ty[1].from === 'es' && /beach/i.test(Ty[1].tr) && await ev(`document.querySelector('#typeBox').value === ''`), JSON.stringify(Ty));
    await shot('typed');

    // the context-aware second pass, from the menu: each finished line is sent again with the lines before it
    check('the context pass defaults to Qwen3.5 2B', await ev(`document.querySelector('#rewriteModel').value === '2b' && document.querySelector('#rewriteRow .size').textContent === '1.4 GB'`));
    await ev(`(() => { const s = document.querySelector('#rewriteModel'); s.value = '0.8b'; s.dispatchEvent(new Event('change')); })()`);
    check('and 0.8B can be picked, without ticking the option', await ev(`document.querySelector('#rewriteRow .size').textContent === '470 MB' && !document.querySelector('#rewriteOpt').checked && localStorage.getItem('oye-rewrite-model') === '0.8b'`));
    await ev(`(() => { const s = document.querySelector('#rewriteModel'); s.value = '2b'; s.dispatchEvent(new Event('change')); })()`);
    await ev(`(() => { const c = document.querySelector('#rewriteOpt'); c.click(); })()`);
    await waitFor(() => ev(`window.oye.rewriterReady`), 20000);
    await ev(`document.querySelector('#clearBtn').click()`);
    const docR = await b.send('DOM.getDocument', {});
    const inputR = await b.send('DOM.querySelector', { nodeId: docR.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: inputR.result.nodeId, files: [song] });
    await waitFor(async () => (await ev(`!window.oye.source && ![...window.oye.panes.values()].some((p) => p.running)`)), 40000);
    await waitFor(() => ev(`document.querySelectorAll('.line .en.refined').length >= 4`), 20000);
    const R = await ev(`[...document.querySelectorAll('.pane .line .en')].map((e) => ({ tr: e.textContent, first: e.title }))`);
    check('context-aware translation updates each line, with the lines before it', /\[ctx 0\]$/.test(R[0].tr) && /\[ctx [1-4]\]$/.test(R.at(-1).tr) && R[0].first.startsWith('First translation: '), JSON.stringify(R.slice(0, 2)));
    await ev(`(() => { const c = document.querySelector('#rewriteOpt'); c.click(); })()`);
    check('and it is kept off once unticked', await ev(`!window.oye.rewriterReady && localStorage.getItem('oye-rewrite') === '0'`));
    await ev(`window.oye.panes.get('voxtral').worker.postMessage({ type: 'start', dir: 'es-en' })`);

    // vocals only: the separator loads on WASM (no GPU here), and the engines hear its vocals
    check('vocals only is off by default', await ev(`!document.querySelector('#vocals').checked && !window.oye.sep.worker`));
    await ev(`document.querySelector('#vocals').click()`);
    await waitFor(() => ev(`window.oye.sep.ready || /Vocal separator:/.test(document.querySelector('#status').textContent)`), 240000);
    check('the toggle loads the separator, on WASM, and is kept', await ev(`window.oye.sep.ready && window.oye.sep.device === 'wasm' && localStorage.getItem('oye-vocals') === '1'`), await ev(`document.querySelector('#status').textContent`));
    await ev(`document.querySelector('#clearBtn').click()`);
    const doc4 = await b.send('DOM.getDocument', {});
    const input4 = await b.send('DOM.querySelector', { nodeId: doc4.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: input4.result.nodeId, files: [short] });
    await waitFor(() => ev(`window.oye.source?.kind === 'file'`), 10000);
    check('the toggle is locked while a source runs', await ev(`window.oye.source.separating && document.querySelector('#vocals').disabled`));
    await waitFor(async () => (await ev(`!window.oye.source && !window.oye.sep.running && ![...window.oye.panes.values()].some((p) => p.running)`)), 420000);
    await waitFor(async () => (await lines()).length && (await lines()).every((l) => !l.pending), 30000);
    const V = await lines();
    // the fake model says a word per 0.35 s it hears: all 5 s must come through the separator
    check('a file played with vocals only still gets captions', V.length >= 1 && V.map((l) => l.es).join(' ').split(' ').length >= 12, JSON.stringify(V.map((l) => l.es)));
    check('the toggle unlocks when the run is over', await ev(`!document.querySelector('#vocals').disabled`));
    await shot('vocals');
    await ev(`document.querySelector('#vocals').click()`);

    // offline: the shell from the service worker, the translator from Transformers.js' cache
    await waitFor(() => ev(`navigator.serviceWorker.controller ? true : (navigator.serviceWorker.ready.then(() => location.reload()), false)`), 15000);
    offline = true;
    await b.send('Network.enable', {});
    await b.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await b.send('Page.reload', {});
    await sleep(1500);
    await waitFor(() => ev(`!!document.querySelector('.pane')`), 15000);
    await waitFor(() => ev(`document.querySelector('#status').textContent.startsWith('Ready')`), 60000);
    check('works offline after the first run', true);
    await ev(`document.querySelector('#vocals').click()`);
    await waitFor(() => ev(`window.oye.sep.ready || /Vocal separator:/.test(document.querySelector('#status').textContent)`), 60000);
    check('the separator loads offline too', await ev(`window.oye.sep.ready`), await ev(`document.querySelector('#status').textContent`));

    collect();
    check('no errors in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    collect();
    check(`run: ${e.message}`, false, errors.slice(0, 3).join(' | '));
    await shot('crash').catch(() => {});
  } finally {
    b.kill();
    server.close();
    console.log(failed ? `${failed} failed` : 'all passed');
    process.exit(failed ? 1 : 0);
  }
})();
