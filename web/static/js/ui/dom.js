// Tiny DOM helper. Text always goes in as text, never as markup.
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const k in attrs || {}) { const v = attrs[k]; if (v === undefined || v === null || v === false) continue; if (k === 'on') for (const n in v) e.addEventListener(n, v[n]); else if (k === 'click') e.addEventListener('click', v); else if (k === 'svg') e.innerHTML = v; else if (k === 'bg') e.style.backgroundImage = `url(${v})`; else if (k === 'vars') for (const n in v) e.style.setProperty(n, v[n]); else if (k === 'cls') e.className += ' ' + v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false)); return e;
}
export const face = (c) => h('img.face', { src: `img/chars/${c}.webp`, alt: '', draggable: false });
