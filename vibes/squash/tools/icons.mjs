// Renders icon.svg to icon-192.png and icon-512.png with headless Chromium: node tools/icons.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launch, sleep } from '../cdp.js';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(DIR, 'icon.svg'), 'utf8');
const b = await launch({ port: 9392, width: 512, height: 512 });
for (const n of [192, 512]) {
  await b.send('Emulation.setDeviceMetricsOverride', { width: n, height: n, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.navigate', { url: `data:text/html,${encodeURIComponent(`<body style="margin:0;overflow:hidden">${svg.replace('<svg ', `<svg width="${n}" height="${n}" `)}`)}` });
  await sleep(400);
  const r = await b.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, `icon-${n}.png`), Buffer.from(r.result.data, 'base64'));
}
b.kill();
