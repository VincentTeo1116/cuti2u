/** Final onboarding step: Route Map Picker — Leaflet + CARTO with a local SVG fallback */
import { store } from './store.js';
import { VIEWBOX, DRAW_ORDER, PATHS } from '../map-my.js';

const mapContainer = document.getElementById('malaysia-map');
const hintEl = document.getElementById('mapHint');
const loadingEl = document.getElementById('mapLoading');
const resetBtn = document.getElementById('mapResetBtn');
const stateChipsEl = document.getElementById('stateChips');

let map = null;
let tileLayer = null;
let startMarker = null;
let endMarker = null;
let routeLine = null;
let usingSvgFallback = false;
let selectedStart = null;
let selectedEnd = null;

const MALAYSIA_BOUNDS = [[0.6, 99.4], [7.6, 119.5]];
const MALAYSIA_CENTER = [4.1, 108.4];

const STATES = [
  { id: 'kuala-lumpur', code: 'KUL', name: 'Kuala Lumpur', lat: 3.139, lng: 101.6869 },
  { id: 'penang', code: 'PNG', name: 'Penang', lat: 5.4141, lng: 100.3288 },
  { id: 'melaka', code: 'MLK', name: 'Melaka', lat: 2.1896, lng: 102.2501 },
  { id: 'johor', code: 'JHR', name: 'Johor', lat: 1.4927, lng: 103.7414 },
  { id: 'selangor', code: 'SGR', name: 'Selangor', lat: 3.0738, lng: 101.5183 },
  { id: 'perak', code: 'PRK', name: 'Perak', lat: 4.5975, lng: 101.0901 },
  { id: 'pahang', code: 'PHG', name: 'Pahang', lat: 3.8126, lng: 103.3256 },
  { id: 'kedah', code: 'KDH', name: 'Kedah', lat: 6.1184, lng: 100.3685 },
  { id: 'kelantan', code: 'KTN', name: 'Kelantan', lat: 6.1254, lng: 102.2381 },
  { id: 'terengganu', code: 'TRG', name: 'Terengganu', lat: 5.3117, lng: 103.1324 },
  { id: 'negeri-sembilan', code: 'NSN', name: 'Negeri Sembilan', lat: 2.7258, lng: 101.9424 },
  { id: 'perlis', code: 'PLS', name: 'Perlis', lat: 6.4449, lng: 100.2048 },
  { id: 'putrajaya', code: 'PJY', name: 'Putrajaya', lat: 2.9264, lng: 101.6964 },
  { id: 'sabah', code: 'SBH', name: 'Sabah', lat: 5.9804, lng: 116.0735 },
  { id: 'sarawak', code: 'SWK', name: 'Sarawak', lat: 1.5533, lng: 110.3592 },
  { id: 'labuan', code: 'LBN', name: 'Labuan', lat: 5.2831, lng: 115.2308 },
];

const STATE_MAP = Object.fromEntries(STATES.map(s => [s.id, s]));
const CODE_TO_STATE = Object.fromEntries(STATES.map(s => [s.code, s]));

const LEAFLET_CDNS = [
  {
    css: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
    js: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  },
  {
    css: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    js: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  },
];

function findNearestState(lat, lng) {
  let nearest = STATES[0], minDist = Infinity;
  for (const s of STATES) {
    const d = Math.hypot(lat - s.lat, lng - s.lng);
    if (d < minDist) { minDist = d; nearest = s; }
  }
  return nearest.id;
}

function renderStateChips() {
  if (!stateChipsEl || stateChipsEl.childElementCount > 0) return;
  STATES.forEach(s => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'state-chip';
    btn.dataset.state = s.id;
    btn.textContent = s.name;
    stateChipsEl.appendChild(btn);
  });
}

function syncChipStates() {
  if (stateChipsEl) {
    stateChipsEl.querySelectorAll('.state-chip').forEach(btn => {
      const id = btn.dataset.state;
      btn.classList.toggle('is-start', selectedStart?.id === id);
      btn.classList.toggle('is-end', selectedEnd?.id === id);
    });
  }
  if (usingSvgFallback && mapContainer) {
    mapContainer.querySelectorAll('.fallback-state').forEach(el => {
      const id = el.dataset.state;
      el.classList.toggle('is-start', selectedStart?.id === id);
      el.classList.toggle('is-end', selectedEnd?.id === id);
    });
  }
}

export async function initMapPicker() {
  renderStateChips();

  const saved = store.profile;
  if (!selectedStart && saved.startState && STATE_MAP[saved.startState]) {
    selectedStart = STATE_MAP[saved.startState];
  }
  if (!selectedEnd && saved.endState && STATE_MAP[saved.endState]) {
    selectedEnd = STATE_MAP[saved.endState];
  }
  syncChipStates();
  updateHint();

  if (map) {
    if (loadingEl) loadingEl.hidden = true;
    applyThemeTiles();
    setTimeout(() => map?.invalidateSize(), 60);
    return;
  }

  if (usingSvgFallback) {
    if (loadingEl) loadingEl.hidden = true;
    return;
  }

  try {
    await loadLeaflet();
  } catch {
    renderSvgFallback();
    return;
  }

  if (loadingEl) loadingEl.hidden = true;

  map = window.L.map('malaysia-map', {
    center: MALAYSIA_CENTER,
    zoom: 5,
    minZoom: 4,
    maxZoom: 12,
    maxBounds: MALAYSIA_BOUNDS,
    maxBoundsViscosity: 0.85,
    zoomControl: false,
    attributionControl: true,
  });

  window.L.control.zoom({ position: 'bottomright' }).addTo(map);
  applyThemeTiles();

  STATES.forEach(s => {
    const dot = window.L.divIcon({
      className: 'state-dot-wrap',
      html: '<div class="state-dot-marker"></div>',
      iconSize: [12, 12],
      iconAnchor: [6, 6],
    });
    const m = window.L.marker([s.lat, s.lng], { icon: dot, title: s.name }).addTo(map);
    m.bindTooltip(s.name, { direction: 'top', offset: [0, -6] });
    m.on('click', () => selectState(s.id));
  });

  map.on('click', e => {
    selectState(findNearestState(e.latlng.lat, e.latlng.lng));
  });

  if (selectedStart) drawMarker('start', selectedStart);
  if (selectedEnd) drawMarker('end', selectedEnd);
  drawRouteLine();

  setTimeout(() => map?.invalidateSize(), 80);
}

function renderSvgFallback() {
  usingSvgFallback = true;
  if (loadingEl) loadingEl.hidden = true;
  if (!mapContainer) return;

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', VIEWBOX.join(' '));
  svg.setAttribute('class', 'fallback-map');
  svg.setAttribute('aria-label', 'Malaysia state map');

  for (const code of DRAW_ORDER) {
    const entry = PATHS[code];
    const st = CODE_TO_STATE[code];
    if (!entry || !st) continue;
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', entry.d);
    p.setAttribute('class', 'fallback-state');
    p.dataset.state = st.id;
    p.setAttribute('aria-label', st.name);
    p.addEventListener('click', () => selectState(st.id));
    svg.appendChild(p);
  }

  mapContainer.innerHTML = '';
  mapContainer.appendChild(svg);
  syncChipStates();
}

function applyThemeTiles() {
  if (!map || !window.L) return;
  const isDark = document.documentElement.classList.contains('dark');
  const url = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

  if (tileLayer) map.removeLayer(tileLayer);
  tileLayer = window.L.tileLayer(url, {
    subdomains: 'abcd',
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  }).addTo(map);
}

function loadScriptPair({ css, js }, timeoutMs = 3500) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = fn => val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };

    const timer = setTimeout(() => done(reject)(new Error('Leaflet CDN timed out')), timeoutMs);

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = css;
    document.head.appendChild(link);

    const script = document.createElement('script');
    script.src = js;
    script.onload = () => (window.L ? done(resolve)() : done(reject)(new Error('Leaflet missing')));
    script.onerror = () => done(reject)(new Error(`Failed to load ${js}`));
    document.head.appendChild(script);
  });
}

async function loadLeaflet() {
  if (window.L) return;
  for (const cdn of LEAFLET_CDNS) {
    try {
      await loadScriptPair(cdn);
      return;
    } catch {
      // Try next CDN
    }
  }
  throw new Error('All Leaflet CDNs failed');
}

function selectState(stateId) {
  const s = STATE_MAP[stateId];
  if (!s) return;

  if (!selectedStart) {
    selectedStart = s;
    drawMarker('start', s);
  } else if (!selectedEnd && stateId !== selectedStart.id) {
    selectedEnd = s;
    drawMarker('end', s);
  } else if (stateId === selectedStart.id) {
    selectedStart = s;
    drawMarker('start', s);
  } else {
    selectedEnd = s;
    drawMarker('end', s);
  }

  drawRouteLine();
  syncChipStates();
  updateHint();
}

function drawMarker(type, state) {
  if (!map || !window.L) return;
  const icon = window.L.divIcon({
    className: `custom-marker marker-${type}`,
    html: `<div class="marker-inner">${type === 'start' ? 'A' : 'B'}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });

  if (type === 'start') {
    startMarker?.remove();
    startMarker = window.L.marker([state.lat, state.lng], { icon }).addTo(map);
  } else {
    endMarker?.remove();
    endMarker = window.L.marker([state.lat, state.lng], { icon }).addTo(map);
  }
}

function drawRouteLine() {
  if (!map || !window.L) return;
  routeLine?.remove();
  routeLine = null;

  if (selectedStart && selectedEnd) {
    routeLine = window.L.polyline(
      [[selectedStart.lat, selectedStart.lng], [selectedEnd.lat, selectedEnd.lng]],
      { color: '#0b5d51', weight: 3, dashArray: '6 8', opacity: 0.85 }
    ).addTo(map);
    map.fitBounds(routeLine.getBounds(), { padding: [48, 48], maxZoom: 8 });
  } else if (selectedStart) {
    map.flyTo([selectedStart.lat, selectedStart.lng], 7, { duration: 0.5 });
  }
}

function resetSelection() {
  selectedStart = null;
  selectedEnd = null;
  startMarker?.remove();
  endMarker?.remove();
  routeLine?.remove();
  startMarker = endMarker = routeLine = null;
  syncChipStates();
  updateHint();
  map?.flyTo(MALAYSIA_CENTER, 5, { duration: 0.4 });
}

function updateHint() {
  if (resetBtn) resetBtn.hidden = !selectedStart && !selectedEnd;
  if (!selectedStart) {
    hintEl.textContent = 'Tap the map or a state below to set start & destination';
  } else if (!selectedEnd) {
    hintEl.textContent = `Start: ${selectedStart.name} — tap another state for destination`;
  } else {
    hintEl.textContent = `Route: ${selectedStart.name} → ${selectedEnd.name}`;
  }
}

if (stateChipsEl) {
  stateChipsEl.addEventListener('click', e => {
    const btn = e.target.closest('.state-chip');
    if (btn) selectState(btn.dataset.state);
  });
}

if (resetBtn) {
  resetBtn.addEventListener('click', resetSelection);
}

export function getMapData() {
  return {
    startState: selectedStart?.id || null,
    startName: selectedStart?.name || null,
    endState: selectedEnd?.id || null,
    endName: selectedEnd?.name || null,
    startCoords: selectedStart ? [selectedStart.lat, selectedStart.lng] : null,
    endCoords: selectedEnd ? [selectedEnd.lat, selectedEnd.lng] : null,
  };
}

export function validateMap() {
  return !!selectedStart && !!selectedEnd;
}
