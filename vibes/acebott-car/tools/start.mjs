import { spawn } from 'child_process'; import net from 'net'; import path from 'path';
export const PASS = 'test-password', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const free = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
// Starts the pretend car. `log` is what its hardware did.
export async function start(pass = PASS) {
  const port = await free(), p = spawn('python3', ['-I', '-u', path.join(import.meta.dirname, 'fake_car.py'), String(port), pass]), log = []; let text = '', rest = '';
  p.stdout.on('data', (d) => { text += d; rest += d; const l = rest.split('\n'); rest = l.pop(); for (const s of l) if (s[0] === '{') log.push(JSON.parse(s)); }); p.stderr.on('data', (d) => text += d);
  for (let i = 0; i < 100 && !/Controller: |set CAR_PASSWORD/.test(text); i++) { if (p.exitCode !== null) break; await sleep(50); } if (!/Controller: |set CAR_PASSWORD/.test(text)) { p.kill(); throw Error(text); }
  return { port, log, text: () => text, tell: (s) => p.stdin.write(s + '\n'), last: (k) => log.filter((l) => k in l).at(-1)?.[k], stop: () => p.kill('SIGKILL') };
}
