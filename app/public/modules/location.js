/** Final onboarding step and app-open location — requests browser geolocation permission */
import { store } from './store.js';

const titleEl = document.getElementById('locTitle');
const cityChipsEl = document.getElementById('cityChips');

let locationData = { granted: false, coords: null, city: '' };
let activeRequest = null;

export function initLocation() {
  const saved = store.profile;
  if (saved.city) {
    locationData = {
      granted: !!saved.granted,
      coords: saved.coords || null,
      city: saved.city,
    };
    highlightCityChip(saved.city);
  }
  // Directly trigger browser native permission prompt (no extra button UI)
  ensureLocationAccess({ updateWizardUI: true });
}

export function ensureLocationAccess({ updateWizardUI = false, onUpdate = null } = {}) {
  if (!navigator.geolocation) {
    if (updateWizardUI && titleEl) {
      titleEl.textContent = 'Location access is unavailable — choose a base city below';
    }
    return Promise.resolve(locationData);
  }

  if (activeRequest) return activeRequest;

  if (updateWizardUI && titleEl && !locationData.city) {
    titleEl.textContent = 'Allow location access in your browser, or choose a base city below';
  }

  activeRequest = new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const city = await reverseGeocode(coords.lat, coords.lng);
        locationData = {
          granted: true,
          coords,
          city: city || locationData.city || store.profile.city || '',
        };
        store.profile = { ...store.profile, ...locationData };

        if (updateWizardUI && titleEl) {
          titleEl.textContent = locationData.city
            ? `Detected location: ${locationData.city}`
            : 'Location allowed';
        }
        highlightCityChip(locationData.city);
        if (onUpdate) onUpdate(locationData);
        activeRequest = null;
        resolve(locationData);
      },
      () => {
        if (updateWizardUI && titleEl) {
          titleEl.textContent = locationData.city
            ? `Base city: ${locationData.city}`
            : 'Location not shared — choose a base city below or continue';
        }
        activeRequest = null;
        resolve(locationData);
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000,
      }
    );
  });

  return activeRequest;
}

async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1`,
      { headers: { 'Accept-Language': 'en' } }
    );
    const data = await res.json();
    return data.address?.city || data.address?.town || data.address?.state || '';
  } catch {
    return '';
  }
}

function highlightCityChip(city) {
  if (!cityChipsEl) return;
  const norm = String(city || '').toLowerCase();
  cityChipsEl.querySelectorAll('.chip').forEach(c => {
    const match = c.dataset.city.toLowerCase() === norm || c.textContent.toLowerCase() === norm;
    c.classList.toggle('active', match);
    c.setAttribute('aria-pressed', String(match));
  });
}

if (cityChipsEl) {
  cityChipsEl.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    locationData = {
      granted: false,
      coords: { lat: Number(chip.dataset.lat), lng: Number(chip.dataset.lng) },
      city: chip.dataset.city,
    };
    highlightCityChip(chip.dataset.city);
    if (titleEl) titleEl.textContent = `Base city: ${chip.textContent}`;
  });
}

export function getLocationData() {
  return locationData;
}
