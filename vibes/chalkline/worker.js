import { Planner } from './plan.js';
let P = null, for_ = '';
onmessage = ({ data: { id, type, route, stances, ask, limit } }) => {
  const k = JSON.stringify(route); if (k !== for_) { P = new Planner(route); for_ = k; }
  try {
    let out; if (type === 'search') { out = P.search({ limit, tell: (s, looked) => postMessage({ id, tell: s, looked }) }); if (out.stances) out.keys = P.act(out.stances); }
    if (type === 'act') out = { keys: P.act(stances, ask), stances };
    if (type === 'start') { let b = null; for (const s of P.starts()) { const r = P.look(s, -1), w = r.f + (r.ok ? 0 : 9) + (s[2] === -1 || s[3] === -1 ? .3 : 0); if (!b || w < b.w) b = { s, w }; } out = b && { keys: P.act([b.s]), stances: [b.s] }; }
    postMessage({ id, out });
  } catch (e) { postMessage({ id, error: e.message }); }
};
