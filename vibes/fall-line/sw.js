/*
 * sw.js - Fall Line service worker. The whole app, three.js and the fonts are stored on the first visit;
 * after that it opens without a connection. The lessons, the simulation and the page belong together, so
 * files are only ever replaced as a set: VERSION holds a hash of them, `node --test` says when it is
 * out of date, and `node tools/version.mjs` writes the new one.
 */
const VERSION = 'fall-line-1e91bef9';
const SHELL = ['./', './index.html', './style.css', './app.js', './stage.js', './rig.js', './rider.js', './rest.js', './ride.js', './lessons.js', './goals.js',
  './data/body.json', './data/body.bin', './data/suit.json', './data/suit.bin', './data/you.webp', './data/eye.webp', './data/brow.webp',
  './font/overpass-400.woff2', './font/overpass-600.woff2', './font/overpass-800.woff2',
  './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const SHARED = '../pwa/install.js';                       // belongs to all apps here: stored, and refreshed whenever there is a connection
const BASE = 'https://unpkg.com/three@0.187.0/';
const CDN = ['build/three.module.js', 'build/three.core.js', 'examples/jsm/controls/OrbitControls.js'].map((x) => BASE + x);

self.addEventListener('install', (e) => {
  // no-cache asks the server: GitHub Pages sends max-age=600, and a new version could otherwise be filled with old files.
  // All or nothing: if one file is missing the old version stays.
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all([c.addAll([...SHELL, SHARED].map((u) => new Request(u, { cache: 'no-cache' }))), c.addAll(CDN)])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('fall-line-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
