/*
 * fake-rewrite-worker.js - a stand-in for rewrite-worker.js in the smoke test: it answers each line
 * with OPUS-MT's translation marked with how many lines of context it was sent, so the test sees
 * the second pass reach the page with its context.
 */
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') setTimeout(() => postMessage({ type: 'ready', device: 'fake', ms: 100 }), 100);
  else if (m.type === 'rewrite') setTimeout(() => postMessage({ type: 'rewritten', id: m.id, tr: `${m.draft} [ctx ${m.context.length}]`, ms: 50 }), 150);
};
