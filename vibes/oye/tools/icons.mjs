// Renders icon.svg to icon-192.png and icon-512.png with headless Chrome (zero deps).
//   node tools/icons.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launch } from '../cdp.js';

const DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const svg = fs.readFileSync(path.join(DIR, 'icon.svg'), 'utf8');
for (const size of [192, 512]) {
  const b = await launch({ port: 9372, width: size, height: size });
  const html = `<html><head><meta charset="utf-8"></head><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`;
  await b.send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(html).toString('base64') });
  await new Promise((r) => setTimeout(r, 500));
  await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const r = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size, height: size, scale: 1 } });
  fs.writeFileSync(path.join(DIR, `icon-${size}.png`), Buffer.from(r.result.data, 'base64'));
  b.kill();
}
console.log('wrote icon-192.png, icon-512.png');
