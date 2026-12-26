/*
 * sw.js - Supra service worker. Everything is precached on install and served
 * stale-while-revalidate, so the app works offline after the first visit. Bump VERSION when
 * the file list changes, or when the recordings do (audio.json and audio.bin go together).
 */
const VERSION = 'supra-v2';
const SHELL = ['./', './index.html', './style.css', './app.js', './games.js', './dom.js', './pad.js', './write.js', './core.js', './data.js', './audio.js',
  './audio.json', './audio.bin', './font/sans-georgian.woff2', './font/sans-latin.woff2', './font/serif-georgian.woff2', './font/serif-latin.woff2', './manifest.webmanifest', '../pwa/install.js', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  // cache: 'no-cache' checks with the server: GitHub Pages sends max-age=600, and the HTTP
  // cache would otherwise hand a new service worker the old files for up to 10 minutes
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('supra-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'version') e.source.postMessage({ version: VERSION }); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const refresh = fetch(e.request, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(url.pathname, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    return (await refresh) || (e.request.mode === 'navigate' && (await c.match('./index.html'))) || new Response('offline', { status: 503 });
  }));
});
