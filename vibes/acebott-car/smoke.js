// node smoke.js   the controller page in headless Chromium, driving the real MicroPython program with pretend hardware
import fs from 'fs'; import path from 'path'; import { launch, waitFor } from './tools/cdp.js'; import { start, sleep, PASS } from './tools/start.mjs';
let bad = 0; const check = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${more}`); if (!ok) bad++; };
async function run(name, port, size, fn) {
  const car = await start(), c = await launch({ port, ...size });
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 2, mobile: !!size.touch }); if (size.touch) await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await c.send('Page.navigate', { url: `http://car:${PASS}@127.0.0.1:${car.port}/` }); await sleep(400); await c.send('Page.navigate', { url: `http://127.0.0.1:${car.port}/` });
    await waitFor(() => c.evaluate('document.querySelector("#link").textContent === "Connected"'), 8000); car.tell('echo 42'); await sleep(50);
    const speeds = () => car.last('motors').map((m) => m[1]), dirs = () => car.last('motors').map((m) => m[0]).join(''), at = (s) => c.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(s)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const shot = async () => fs.writeFileSync(path.join(import.meta.dirname, `smoke_${name}.png`), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    check(await c.evaluate('document.documentElement.scrollWidth <= innerWidth'), `${name}: nothing sticks out`); await fn({ c, car, speeds, dirs, at, shot });
    const errs = c.events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description); check(!errs.length, `${name}: no errors`, errs.join());
  } finally { c.kill(); car.stop(); }
}
const key = (c, type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code });
await Promise.all([
  run('desk', 9471, { width: 1100, height: 700 }, async ({ c, car, speeds, dirs, at, shot }) => {
    const m = async (type, p) => c.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 }), up = await at('[data-go="0,1,0"]');
    await m('mousePressed', up); await sleep(1300); check(speeds().every((v) => v > 40) && dirs() === '1122', 'holding a button keeps driving', JSON.stringify(car.last('motors'))); await shot(); await m('mouseReleased', up); await sleep(200); check(speeds().every((v) => !v), 'letting go stops');
    await key(c, 'keyDown', 'KeyW'); await key(c, 'keyDown', 'KeyE'); await sleep(250); check(speeds()[0] > speeds()[2] && speeds()[0] > 40, 'two keys: a curve', JSON.stringify(speeds())); await key(c, 'keyDown', 'Space'); await sleep(200); check(speeds().every((v) => !v), 'space stops, with keys still down'); await key(c, 'keyUp', 'KeyW'); await key(c, 'keyUp', 'KeyE');
    await m('mousePressed', up); await sleep(200); await c.evaluate('dispatchEvent(new Event("blur"))'); await sleep(200); check(speeds().every((v) => !v), 'leaving the window stops'); await m('mouseReleased', up);
    await c.evaluate('document.querySelector("#led").click()'); await sleep(300); check(car.last('on') === 1, 'lights'); await c.evaluate('document.querySelector("#horn").click()'); await sleep(200); check(car.log.some((l) => l.pwm === 33 && l.hz === 880 && l.duty), 'horn');
    await c.evaluate('(() => { const s = document.querySelector("#servo"); s.value = 0; s.oninput({ target: s }); s.onchange({ target: s }); })()'); await sleep(300); check(car.log.filter((l) => l.pwm === 25).at(-1).duty < 30, 'head turns');
    car.tell('ir 40'); await sleep(50); await m('mousePressed', up); await sleep(300); car.stop(); await sleep(1800); check(await c.evaluate('document.querySelector("#link").textContent') === 'No answer from the car', 'says when the car is gone'); await m('mouseReleased', up);
  }),
  run('phone', 9472, { width: 390, height: 844, touch: true }, async ({ c, speeds, dirs, at, shot }) => {
    const a = await at('[data-go="-1,0,0"]'), b = await at('[data-go="0,0,1"]'); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] }); await sleep(300); check(dirs() === '2121' && speeds()[0] > 40, 'one finger slides left', dirs()); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }, { ...b, id: 2 }] }); await sleep(300); check(speeds()[1] > speeds()[0], 'a second finger adds a turn', JSON.stringify(speeds())); await shot(); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(250); check(speeds().every((v) => !v), 'fingers off: stops');
  }),
  run('side', 9473, { width: 844, height: 390, touch: true }, async ({ c, shot }) => { check(await c.evaluate('document.querySelector(".pad").getBoundingClientRect().bottom <= innerHeight'), 'on its side, all the buttons fit'); await shot(); }),
]);
process.exit(bad ? 1 : 0);
