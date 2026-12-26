// dom.js - h('div.x', props, ...children). Text always goes in as text nodes, never as HTML.
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  return e;
}
export function svg(tag, props, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props || {})) e.setAttribute(k, v);
  e.append(...kids); return e;
}
export const $ = (s, r = document) => r.querySelector(s);
export const fa = (text, cls = '') => h('span', { lang: 'fa', dir: 'rtl', class: 'fa ' + cls }, text);
