// fake-gemma-worker.js - a stand-in for gemma-worker.js in the smoke test: a fixed translation per line
const EN = [[/موسیقی/, 'Music is the ladder of the soul.'], [/پول/, "Wherever there's money, there's a risk of corruption."], [/صبح/, 'I leave the house in the mornings.']];
self.onmessage = ({ data: m }) => {
  if (m.type === 'load') setTimeout(() => postMessage({ type: 'ready', pairs: ['fa-en'], dtype: 'fake', ms: 300 }), 200);
  else if (m.type === 'translate') setTimeout(() => postMessage({ type: 'translation', id: m.id, en: EN.find(([re]) => re.test(m.text))?.[1] ?? '', draft: false, ms: 150 }), 150);
};
