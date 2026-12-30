/*
 * sw.js - Tatame service worker. The whole app, three.js and the fonts are stored on the first visit;
 * after that it opens without a connection. The lessons, the poses and the code belong together, so
 * files are only ever replaced as a set: VERSION holds a hash of them, `node --test` says when it is
 * out of date, and `node tools/version.mjs` writes the new one.
 */
const VERSION = 'tatame-0e29fb71';
const SHELL = ['./', './index.html', './style.css', './app.js', './stage.js', './motion.js', './clock.js', './lessons.js',
  './data/body.json', './data/body.bin', './data/motion.json', './data/motion.bin', './data/you.webp', './data/partner.webp', './data/eye.webp', './data/brow.webp',
  './font/barlow-400.woff2', './font/barlow-500.woff2', './font/barlow-600.woff2', './font/condensed-500.woff2', './font/condensed-600.woff2', './font/condensed-700.woff2',
  './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const SHARED = '../pwa/install.js';                       // belongs to all apps here: stored, and refreshed whenever there is a connection
const BASE = 'https://unpkg.com/three@0.187.0/';
const CDN = ['build/three.module.js', 'build/three.core.js', ...['controls/OrbitControls', 'environments/RoomEnvironment', 'math/SimplexNoise', 'postprocessing/EffectComposer', 'postprocessing/GTAOPass', 'postprocessing/MaskPass', 'postprocessing/OutputPass',
  'postprocessing/Pass', 'postprocessing/RenderPass', 'postprocessing/ShaderPass', 'shaders/CopyShader', 'shaders/GTAOShader', 'shaders/OutputShader', 'shaders/PoissonDenoiseShader'].map((x) => `examples/jsm/${x}.js`)].map((x) => BASE + x);

self.addEventListener('install', (e) => {
  // no-cache asks the server: GitHub Pages sends max-age=600, and a new version could otherwise be filled with old files.
  // All or nothing: if one file is missing the old version stays.
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all([c.addAll([...SHELL, SHARED].map((u) => new Request(u, { cache: 'no-cache' }))), c.addAll(CDN)])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('tatame-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), own = url.origin === self.location.origin;
  if (e.request.method !== 'GET' || (!own && !url.href.startsWith(BASE))) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(own ? url.pathname : url.href);
    if (hit && url.pathname.endsWith('/pwa/install.js')) e.waitUntil(fetch(e.request).then((r) => r.ok && c.put(url.pathname, r)).catch(() => {}));
    return hit || fetch(e.request).catch(async () => (e.request.mode === 'navigate' && (await c.match('./index.html'))) || Response.error());
  }));
});
