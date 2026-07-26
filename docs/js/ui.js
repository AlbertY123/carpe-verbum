/**
 * Small DOM helpers.
 *
 * Views are built from real elements rather than by assigning innerHTML. The
 * earlier trainer rebuilt every screen as an HTML string on each state change,
 * which loses input focus and scroll position and cannot animate between
 * states. This app lives on its animation, so it builds nodes and keeps them.
 */

/** el('div.card', {onclick}, children) */
export function el(spec, props = {}, ...children) {
  const [tagPart, ...classes] = String(spec).split('.');
  const tag = tagPart || 'div';
  const node = document.createElement(tag);
  if (classes.length) node.className = classes.join(' ');

  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = `${node.className} ${value}`.trim();
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key === 'html') node.innerHTML = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const child of children.flat(4)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(node) {
  while (node.firstChild) node.firstChild.remove();
  return node;
}

/**
 * Append children, skipping the empty ones.
 *
 * Node.append() stringifies whatever it is given, so append(null) puts the
 * literal text "null" on the screen. Conditional children are everywhere in
 * this app, so every append goes through here instead.
 */
export function mount(node, ...children) {
  append(node, children);
  return node;
}

let toastTimer = null;
export function toast(message, ms = 2200) {
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), ms);
}

/** Inline SVG icons, so nothing is fetched and nothing depends on a font. */
const PATHS = {
  play: 'M8 5v14l11-7z',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z',
  list: 'M4 6h16M4 12h16M4 18h16',
  chart: 'M4 20V10m6 10V4m6 16v-7',
  gear: 'M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z'
      + 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06'
      + 'a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09'
      + 'A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83'
      + 'l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09'
      + 'A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83'
      + 'l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09'
      + 'a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83'
      + 'l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09'
      + 'a1.65 1.65 0 0 0-1.51 1z',
  back: 'M15 18l-6-6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  flame: 'M12 2c1 4 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 1-6 1-8z',
};

export function icon(name, { size = 22, fill = false } = {}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name] || PATHS.play);
  if (fill) {
    path.setAttribute('fill', 'currentColor');
  } else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(path);
  return svg;
}

/** Numbers that fly toward the score, the cheapest big win in game feel. */
export function floatText(text, anchor, { className = '' } = {}) {
  if (!anchor || document.documentElement.dataset.motion === 'reduce') return;
  const rect = anchor.getBoundingClientRect();
  const node = el(`div.float ${className}`.trim(), {}, text);
  node.style.left = `${rect.left + rect.width / 2}px`;
  node.style.top = `${rect.top}px`;
  document.body.append(node);
  node.addEventListener('animationend', () => node.remove(), { once: true });
}

export function shake(node) {
  if (!node || document.documentElement.dataset.motion === 'reduce') return;
  node.classList.remove('shake');
  void node.offsetWidth;   // restart the animation
  node.classList.add('shake');
}

export function confetti(count = 26) {
  if (document.documentElement.dataset.motion === 'reduce') return;
  const wrap = el('div.confetti');
  const colours = ['var(--gold)', 'var(--red)', 'var(--green)', 'var(--gold-bright)'];
  for (let i = 0; i < count; i++) {
    const bit = el('i');
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colours[i % colours.length];
    bit.style.animationDelay = `${Math.random() * 0.25}s`;
    bit.style.transform = `rotate(${Math.random() * 360}deg)`;
    wrap.append(bit);
  }
  document.body.append(wrap);
  setTimeout(() => wrap.remove(), 2600);
}

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}
