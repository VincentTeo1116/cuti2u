/** Persistent storage wrapper — localStorage with JSON + fallback */
const STORE_KEYS = {
  onboardingComplete: 'cuti2u_onboarding_done',
  preferences: 'cuti2u_preferences',
  profile: 'cuti2u_profile',
  chats: 'cuti2u_chats',
  activeTrip: 'cuti2u_active_trip',
};

const defaults = {
  preferences: { language: 'en', dietary: [], allergens: [] },
  profile: { name: '', avatar: '' },
  chats: [],
  activeTrip: null,
};

function read(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const store = {
  get onboardingComplete() { return read(STORE_KEYS.onboardingComplete, false); },
  set onboardingComplete(v) { write(STORE_KEYS.onboardingComplete, v); },

  get preferences() { return read(STORE_KEYS.preferences, defaults.preferences); },
  set preferences(v) { write(STORE_KEYS.preferences, { ...defaults.preferences, ...v }); },

  get profile() { return read(STORE_KEYS.profile, defaults.profile); },
  set profile(v) { write(STORE_KEYS.profile, { ...defaults.profile, ...v }); },

  get chats() { return read(STORE_KEYS.chats, defaults.chats); },
  set chats(v) { write(STORE_KEYS.chats, v); },

  get activeTrip() { return read(STORE_KEYS.activeTrip, defaults.activeTrip); },
  set activeTrip(v) { write(STORE_KEYS.activeTrip, v); },

  clearAll() {
    Object.values(STORE_KEYS).forEach(k => localStorage.removeItem(k));
  },
};