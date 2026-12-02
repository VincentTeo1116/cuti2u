/** Global error overlay — CSP-safe external script */
function showOverlay(title, detail, stack) {
  const div = document.getElementById('errorOverlay');
  if (!div) return;
  const card = document.createElement('div');
  card.className = 'error-overlay__card';
  const strong = document.createElement('strong');
  strong.textContent = title;
  card.appendChild(strong);
  if (detail) {
    card.appendChild(document.createElement('br'));
    const small = document.createElement('small');
    small.textContent = detail;
    card.appendChild(small);
  }
  if (stack) {
    const pre = document.createElement('pre');
    pre.className = 'error-overlay__stack';
    pre.textContent = stack;
    card.appendChild(pre);
  }
  div.appendChild(card);
  div.hidden = false;
}

window.addEventListener('error', e => {
  showOverlay(
    e.message || 'Script error',
    e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : '',
    e.error?.stack || ''
  );
});

window.addEventListener('unhandledrejection', e => {
  showOverlay(
    `Unhandled Promise Rejection: ${e.reason}`,
    '',
    e.reason?.stack || ''
  );
});
