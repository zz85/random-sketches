// node --test   the real MicroPython program with pretend hardware, and the Arduino version's core
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn, execFileSync, spawnSync } from 'child_process';
import { make } from './tools/build.mjs'; import { start, sleep, PASS } from './tools/start.mjs';
const DIR = import.meta.dirname, STILL = [0, 0, 0, 0];
const curl = (car, p, { post, pass = PASS, head = post ? ['X-Car: 1'] : [], more = [] } = {}) => new Promise((res) => { const c = spawn('curl', ['-s', '-m', '5', '-w', '\n%{http_code}', ...(pass ? ['--digest', '-u', 'car:' + pass] : []), ...(post ? ['-X', 'POST'] : []), ...head.flatMap((h) => ['-H', h]), ...more, `http://127.0.0.1:${car.port}${p}`]); let s = ''; c.stdout.on('data', (d) => s += d); c.on('close', () => { const i = s.lastIndexOf('\n'); res({ code: +s.slice(i + 1), body: s.slice(0, i) }); }); });
const moving = (car) => car.last('motors').map((m) => m[1]);
test('built files are up to date', () => { for (const [f, s] of Object.entries(make())) assert.equal(fs.readFileSync(path.join(DIR, f), 'utf8'), s, f + ': run node tools/build.mjs'); });
test('no passwords in the files', () => { assert.match(make()['micropython/car.py'], /WIFI_NAME = "" .*\nWIFI_PASSWORD = ""\nCAR_PASSWORD = "" /); assert.match(fs.readFileSync(path.join(DIR, 'arduino/acebott_car/secrets.example.h'), 'utf8'), /WIFI_PASSWORD ""\n#define CAR_PASSWORD ""/); });
test('Arduino core', () => { const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'core-')), 't'); execFileSync('g++', ['-std=c++17', '-Wall', '-Wextra', path.join(DIR, 'tools/core_test.cpp'), '-o', out]); const r = spawnSync(out, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout); });
test('password', async () => {
  const car = await start(); try {
    for (const p of ['/', '/state', '/nothing']) assert.equal((await curl(car, p, { pass: '' })).code, 401, p);
    assert.equal((await curl(car, '/drive?x=0&y=100&r=0&s=100', { post: true, pass: '' })).code, 401); assert.equal((await curl(car, '/state', { pass: 'wrong-password' })).code, 401); assert.equal((await curl(car, '/state', { pass: '', more: ['--basic', '-u', 'car:' + PASS] })).code, 401);
    assert.deepEqual(moving(car), STILL); const page = await curl(car, '/'); assert.equal(page.code, 200); assert.ok(page.body.trimEnd().endsWith('</html>')); assert.equal((await curl(car, '/state')).code, 200);
  } finally { car.stop(); }
});
test('no password set: no web server, the remote still works', async () => { const car = await start(''); try { assert.equal((await curl(car, '/', { pass: '' })).code, 0); car.tell('ir 46'); await sleep(60); assert.ok(moving(car).every((v) => v > 40)); } finally { car.stop(); } });
test('driving, and stopping by itself', async () => {
  const car = await start(); try {
    const go = (q, o) => curl(car, '/drive?' + q, { post: true, ...o });
    assert.equal((await go('x=0&y=100&r=0&s=100')).code, 200); const t0 = car.log.at(-1).t; assert.deepEqual(car.last('motors'), [[1, 100], [1, 100], [2, 100], [2, 100]]); await sleep(700); assert.deepEqual(moving(car), STILL); const t = car.log.filter((l) => l.motors).at(-1).t - t0; assert.ok(t > 400 && t < 650, `stopped after ${t} ms`);
    await go('x=-100&y=0&r=0&s=100'); assert.deepEqual(car.last('motors').map((m) => m[0]), [2, 1, 2, 1]); await go('x=0&y=0&r=0&s=0'); assert.deepEqual(moving(car), STILL);
    assert.equal((await go('x=0&y=100&r=0&s=100', { head: [] })).code, 403); assert.equal((await go('x=0&y=abc&r=0&s=100')).code, 400); assert.equal((await go('x=0&y=100&r=0')).code, 400); assert.equal((await curl(car, '/drive?x=0&y=100&r=0&s=100')).code, 404); assert.deepEqual(moving(car), STILL);
    await go('x=0&y=99999&r=0&s=99999'); assert.ok(moving(car).every((v) => v === 100));
  } finally { car.stop(); }
});
test('remote', async () => {
  const car = await start(); try {
    car.tell('ir 46'); await sleep(40); assert.equal(JSON.parse((await curl(car, '/state')).body).by, 'ir'); for (let i = 0; i < 4; i++) { car.tell('again'); await sleep(108); } assert.ok(moving(car).every(Boolean), 'held'); await sleep(400); assert.deepEqual(moving(car), STILL);
    car.tell('ir 46'); await curl(car, '/drive?x=0&y=0&r=0&s=0', { post: true }); assert.ok(moving(car).every(Boolean), 'the page letting go does not stop the remote'); await curl(car, '/drive?x=0&y=0&r=0&s=0&all=1', { post: true }); assert.deepEqual(moving(car), STILL);
    car.tell('ir 44'); await sleep(40); assert.deepEqual(car.last('motors').map((m) => m[0]), [2, 2, 2, 2]); car.tell('ir 40'); await sleep(40); assert.deepEqual(moving(car), STILL); car.tell('ir 16'); await sleep(40); assert.equal(car.last('on'), 1); car.tell('again'); await sleep(40); assert.equal(car.last('on'), 1);
  } finally { car.stop(); }
});
test('lights, head, sound, distance, old firmware', async () => {
  const car = await start(); try {
    const set = (q) => curl(car, '/set?' + q, { post: true }); assert.equal(JSON.parse((await set('led=1')).body).led, 1); assert.equal(JSON.parse((await set('servo=999')).body).servo, 180); assert.equal((await set('tune=9')).code, 400); assert.equal((await set('tune=3')).code, 200); await sleep(1400); const s = car.log.filter((l) => l.pwm === 33); assert.ok(s.some((l) => l.hz === 523 && l.duty)); assert.equal(s.at(-1).duty, 0);
    car.tell('echo 42'); await sleep(300); assert.ok(Math.abs(car.last('cm') - 42) <= 1, String(car.last('cm'))); car.tell('silent'); await sleep(600); assert.equal(car.last('cm'), null); car.tell('md5'); await sleep(400); assert.equal(car.last('md5'), true);
  } finally { car.stop(); }
});
test('slow, huge and broken requests only lose their own connection', async () => {
  const car = await start(); try {
    const net = await import('net'), raw = (s) => new Promise((r) => { const c = net.connect(car.port, '127.0.0.1', () => c.write(s)); c.on('error', () => {}); c.on('close', r); c.resume(); setTimeout(r, 1000); return c; });
    const idle = [1, 2, 3].map(() => net.connect(car.port, '127.0.0.1')); await Promise.all([raw('x'.repeat(9000)), raw('GET\r\n\r\n'), raw(Buffer.from([255, 254, 13, 10, 13, 10]))]); assert.equal((await curl(car, '/state')).code, 200); assert.equal((await curl(car, '/set?led=1', { post: true, more: ['-d', 'body'] })).code, 400); idle.forEach((c) => c.destroy());
  } finally { car.stop(); }
});
