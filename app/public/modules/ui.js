/** Shared UI utilities — no dependencies, CSP-safe */

/** Create element with attributes, children, event listeners */
export function el(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.entries(value).forEach(([k, v]) => element.dataset[k] = v);
    } else if (key === 'aria') {
      Object.entries(value).forEach(([k, v]) => element.setAttribute(`aria-${k}`, v));
    } else if (value !== undefined && value !== null) {
      element.setAttribute(key, value);
    }
  });
  children.flat().forEach(child => {
    if (child instanceof Node) element.appendChild(child);
    else if (child !== null && child !== undefined) element.appendChild(document.createTextNode(String(child)));
  });
  return element;
}

/** Inline SVG icons — keyed by name */
export const ICONS = {
  location: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 18l6-6-6-6"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14l-5-4.87 6.91-1L12 2z"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  trip: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  food: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="M8 12l4 4 6-6"/>',
  halal: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="M12 6v10M8 12h8"/>',
  warning: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  error: '<circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>',
  success: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  locationArrow: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>',
};

/** Create icon SVG element */
export function icon(name, size = 24, className = '') {
  const path = ICONS[name];
  if (!path) return el('span', { class: className, 'aria-hidden': 'true' });
  return el('svg', {
    viewBox: '0 0 24 24', width: size, height: size,
    fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    class: className, 'aria-hidden': 'true'
  }, el('path', { d: path }));
}

/** Toast notification */
let toastEl = null;
export function toast(message, duration = 3000) {
  if (!toastEl) {
    toastEl = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.setAttribute('open', '');
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => {
    toastEl.removeAttribute('open');
  }, duration);
}

/** Bottom sheet / full-screen modal component */
export function createSheet(content, options = {}) {
  const { title = '', closeable = true, footer = null, fullscreen = false } = options;
  const sheet = el('div', {
    class: `sheet${fullscreen ? ' sheet--fullscreen' : ''}`,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': title ? 'sheet-title' : undefined,
  });
  const header = el('header', { class: 'sheet__header' });
  if (title) header.appendChild(el('h2', { class: 'sheet__title', id: 'sheet-title' }, title));
  if (closeable) {
    const closeBtn = el('button', { type: 'button', class: 'sheet__close', 'aria-label': 'Close', onclick: () => closeSheet(sheet) }, icon('close', 20));
    header.appendChild(closeBtn);
  }
  const body = el('div', { class: 'sheet__content' });
  body.append(content);
  if (fullscreen) {
    sheet.append(header, body);
  } else {
    const handle = el('div', { class: 'sheet__handle', 'aria-hidden': 'true' });
    sheet.append(handle, header, body);
  }
  if (footer) {
    const footerEl = el('footer', { class: 'sheet__footer' });
    footerEl.append(footer);
    sheet.appendChild(footerEl);
  }
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(sheet); });
  document.body.appendChild(sheet);
  requestAnimationFrame(() => sheet.setAttribute('open', ''));
  return sheet;
}

export function closeSheet(sheet) {
  let removed = false;
  const cleanup = () => {
    if (removed) return;
    removed = true;
    sheet.remove();
  };
  sheet.removeAttribute('open');
  sheet.addEventListener('transitionend', cleanup, { once: true });
  setTimeout(cleanup, 400);
}

/** Simple confirmation dialog */
export function confirmDialog(message, onConfirm) {
  const sheet = createSheet(
    el('p', { class: 'confirm-message' }, message),
    {
      footer: el('div', { class: 'confirm-actions' },
        el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => closeSheet(sheet) }, 'Cancel'),
        el('button', { type: 'button', class: 'btn btn-primary', onclick: () => { onConfirm(); closeSheet(sheet); } }, 'Confirm')
      )
    }
  );
  return sheet;
}

/** Debounce helper */
export function debounce(fn, ms = 250) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

/** Format relative time */
export function formatRelative(ts) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}