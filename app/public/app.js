/** Main App Bootstrap — initializes layout, sidebar, theme, preferences sheet, splash, and chat */
import { store } from './modules/store.js';
import { initChat, startNewChat } from './modules/chat.js';
import { initSplash } from './modules/splash.js';
import { ensureLocationAccess } from './modules/location.js';
import './modules/onboarding.js';
import { el, createSheet, closeSheet, toast } from './modules/ui.js';

const sidebar = document.getElementById('sidebar');
const scrim = document.getElementById('scrim');
const menuBtn = document.getElementById('menuBtn');
const newChatBtn = document.getElementById('newChatBtn');
const prefsBtn = document.getElementById('prefsBtn');
const editSetupBtn = document.getElementById('editSetupBtn');
const themeBtn = document.getElementById('themeBtn');
const themeLabel = document.getElementById('themeLabel');
const headerBadges = document.getElementById('headerBadges');
const sidebarProfileMeta = document.getElementById('sidebarProfileMeta');
const welcomeContext = document.getElementById('welcomeContext');

function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  if (themeLabel) themeLabel.textContent = dark ? 'Light' : 'Night';
}

applyTheme(localStorage.getItem('cuti2u_theme') === 'dark');

if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    const nextDark = !document.documentElement.classList.contains('dark');
    localStorage.setItem('cuti2u_theme', nextDark ? 'dark' : 'light');
    applyTheme(nextDark);
  });
}

function toggleSidebar(open) {
  if (!sidebar || !scrim || !menuBtn) return;
  sidebar.classList.toggle('open', open);
  scrim.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
}

if (menuBtn) menuBtn.addEventListener('click', () => toggleSidebar(!sidebar.classList.contains('open')));
if (scrim) scrim.addEventListener('click', () => toggleSidebar(false));
document.addEventListener('sidebar:close', () => toggleSidebar(false));

if (newChatBtn) {
  newChatBtn.addEventListener('click', () => {
    startNewChat();
    toggleSidebar(false);
  });
}

if (editSetupBtn) {
  editSetupBtn.addEventListener('click', () => {
    toggleSidebar(false);
    document.dispatchEvent(new CustomEvent('onboarding:start', { detail: { step: 3 } }));
  });
}

function syncProfileBadges() {
  const prefs = store.preferences;
  const prof = store.profile;
  const langNames = { en: 'English', ms: 'Bahasa Melayu', zh: '中文' };
  const lang = langNames[prefs.language] || 'English';
  const dietary = prefs.dietary || [];
  const route = prof.startName && prof.endName
    ? `${prof.startName} → ${prof.endName}`
    : (prof.startName || prof.city || '');

  if (sidebarProfileMeta) {
    const parts = [lang];
    if (dietary.length) parts.push(dietary.join(', '));
    if (route) parts.push(route);
    sidebarProfileMeta.textContent = parts.join(' · ');
  }

  if (headerBadges) {
    headerBadges.innerHTML = '';
    if (dietary.includes('halal')) headerBadges.appendChild(el('span', { class: 'header-badge' }, 'Halal'));
    if (dietary.includes('vegetarian')) headerBadges.appendChild(el('span', { class: 'header-badge' }, 'Vegetarian'));
    if (route) headerBadges.appendChild(el('span', { class: 'header-badge' }, route));
  }

  if (welcomeContext) {
    welcomeContext.textContent = route ? `Route: ${route}` : 'Malaysia Trip & Food Guide';
  }
}

function openPreferencesSheet() {
  const prefs = store.preferences;
  let lang = prefs.language || 'en';
  const dietary = new Set(prefs.dietary || []);
  const allergens = new Set(prefs.allergens || []);

  const langs = [
    { id: 'en', code: 'EN', label: 'English' },
    { id: 'ms', code: 'BM', label: 'Bahasa Melayu' },
    { id: 'zh', code: '中文', label: '中文 (简体)' },
  ];
  const dietList = [
    { id: 'halal', label: 'Halal only', desc: 'Muslim-friendly & certified' },
    { id: 'no-pork', label: 'No pork', desc: 'Pork-free kitchens' },
    { id: 'no-alcohol', label: 'No alcohol', desc: 'Alcohol-free dining' },
    { id: 'vegetarian', label: 'Vegetarian', desc: 'Plant-based options' },
  ];
  const allergenList = ['peanut', 'shellfish', 'dairy', 'gluten', 'egg', 'soy'];

  const langGroup = el('div', { class: 'pref-options' });
  langs.forEach(l => {
    const btn = el('button', {
      type: 'button',
      class: 'lang-pill',
      role: 'radio',
      'aria-checked': String(lang === l.id),
      onclick: () => {
        lang = l.id;
        langGroup.querySelectorAll('.lang-pill').forEach(c => c.setAttribute('aria-checked', String(c === btn)));
      },
    }, el('span', { class: 'lang-pill__code' }, l.code), el('span', {}, l.label));
    langGroup.appendChild(btn);
  });

  const dietGroup = el('div', { class: 'dietary-grid' });
  dietList.forEach(d => {
    const cb = el('input', { type: 'checkbox', name: 'sheet-dietary', value: d.id });
    cb.checked = dietary.has(d.id);
    cb.addEventListener('change', () => {
      cb.checked ? dietary.add(d.id) : dietary.delete(d.id);
    });
    dietGroup.appendChild(
      el('label', { class: 'dietary-item' },
        cb,
        el('span', { class: 'dietary-item__text' },
          el('strong', {}, d.label),
          el('small', {}, d.desc)
        )
      )
    );
  });

  const allergenGroup = el('div', { class: 'allergen-row' });
  allergenList.forEach(a => {
    const cb = el('input', { type: 'checkbox', name: 'sheet-allergens', value: a });
    cb.checked = allergens.has(a);
    cb.addEventListener('change', () => {
      cb.checked ? allergens.add(a) : allergens.delete(a);
    });
    allergenGroup.appendChild(
      el('label', { class: 'allergen-pill' },
        cb,
        el('span', {}, a.charAt(0).toUpperCase() + a.slice(1))
      )
    );
  });

  const body = el('div', { class: 'pref-grid pref-grid--sheet' },
    el('div', { class: 'field' }, el('span', { class: 'label' }, 'Language'), langGroup),
    el('div', { class: 'field' },
      el('span', { class: 'label' }, 'Dietary requirements'),
      el('p', { class: 'pref-hint' }, 'Applied as strict filters on every food search'),
      dietGroup
    ),
    el('div', { class: 'field' }, el('span', { class: 'label' }, 'Allergens to avoid'), allergenGroup)
  );

  const sheet = createSheet(body, {
    title: 'Preferences',
    fullscreen: true,
    footer: el('div', { class: 'confirm-actions confirm-actions--full' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => closeSheet(sheet) }, 'Cancel'),
      el('button', {
        type: 'button',
        class: 'btn btn-primary',
        onclick: () => {
          store.preferences = {
            language: lang,
            dietary: Array.from(dietary),
            allergens: Array.from(allergens),
          };
          syncProfileBadges();
          closeSheet(sheet);
          toast('Preferences updated');
        },
      }, 'Save preferences')
    ),
  });
}

if (prefsBtn) {
  prefsBtn.addEventListener('click', () => {
    toggleSidebar(false);
    openPreferencesSheet();
  });
}

function showOffline(show) {
  const banner = document.getElementById('offlineBanner');
  if (!banner) return;
  if (show) banner.setAttribute('visible', '');
  else banner.removeAttribute('visible');
}

window.addEventListener('online', () => showOffline(false));
window.addEventListener('offline', () => showOffline(true));
if (!navigator.onLine) showOffline(true);

document.addEventListener('app:ready', () => {
  syncProfileBadges();
  initChat();
  ensureLocationAccess({ onUpdate: () => syncProfileBadges() });
});

if (location.search.includes('reset=1')) {
  store.onboardingComplete = false;
  store.preferences = { language: 'en', dietary: [], allergens: [] };
  store.profile = {};
}

document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    document.getElementById('composer-textarea')?.focus();
  }
  if (e.key === 'Escape') {
    toggleSidebar(false);
    document.querySelectorAll('.sheet[open]').forEach(s => closeSheet(s));
  }
});

if ('serviceWorker' in navigator) {
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    navigator.serviceWorker.getRegistrations()
      .then(regs => Promise.all(regs.map(r => r.unregister())))
      .catch(() => {});
  } else {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

initSplash();
