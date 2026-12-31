/*
 * sw.js - Oye service worker. The app shell is precached on install and served
 * stale-while-revalidate. Transformers.js and ONNX Runtime (jsDelivr) are pinned to exact
 * versions, so they are kept cache-first once fetched; the speech models are kept by
 * Transformers.js in its own cache, and the vocal separator's model (fetched by
 * separator-worker.js at a pinned revision) cache-first here. After the first run the app works
 * offline. Bump VERSION when the shell changes.
 */
const VERSION = 'oye-v17';
const ASSETS = 'oye-assets-v1';   // pinned third-party files, kept across app updates
const SHELL = ['./', './index.html', './style.css', './app.js', './audio.js', './segment.js', './speak.js', './lang.js', './rewrite.js', './rewrite-worker.js', './voxtral.js', './assets.js',
  './voxtral-worker.js', './translate-worker.js', './tts-worker.js', './persian.js', './persian-worker.js', './gemma.js', './gemma-worker.js', './speed.html', './speed.js', './persian-sample.mp3', './granite.js', './granite-worker.js', './separator.js', './separator-worker.js', './manifest.webmanifest', '../pwa/install.js', './icon.svg', './icon-192.png', './icon-512.png'];
const PINNED = [/^https:\/\/cdn\.jsdelivr\.net\/npm\/@huggingface\/transformers@\d+\.\d+\.\d+\//, /^https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@[\w.-]+\//,
  /^https:\/\/huggingface\.co\/uddompang\/kamvox-voice-separator\/resolve\/[0-9a-f]{40}\//,
  /^https:\/\/huggingface\.co\/onnx-community\/Supertonic-TTS-2-ONNX\/resolve\/[0-9a-f]{40}\/voices\//];   // read-aloud voices

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('oye-') && k !== VERSION && k !== ASSETS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (PINNED.some((re) => re.test(url.href))) {
    e.respondWith(caches.open(ASSETS).then(async (c) => {
      const hit = await c.match(url.href);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(url.href, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const refresh = fetch(e.request, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(url.pathname, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    return (await refresh) || (e.request.mode === 'navigate' && (await c.match('./index.html'))) || new Response('offline', { status: 503 });
  }));
});
