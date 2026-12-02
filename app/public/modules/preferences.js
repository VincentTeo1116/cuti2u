/** Step 1: Preferences — Language → Dietary → Allergens (3 sub-steps) */
import { store } from './store.js';

const step = document.getElementById('step-preferences');
const substepContainers = step.querySelectorAll('.pref-substep');
const progressIndicators = step.querySelectorAll('.pref-substep-indicator');

const langChips = step.querySelectorAll('.pref-options [role="radio"]');
const dietaryChecks = step.querySelectorAll('input[name="dietary"]');
const allergenChecks = step.querySelectorAll('input[name="allergens"]');

let selectedLang = 'en';
const selectedDietary = new Set();
const selectedAllergens = new Set();
let currentSubstep = 1;

export function initPreferences() {
  const prefs = store.preferences;
  selectedLang = prefs.language || 'en';
  selectedDietary.clear();
  selectedAllergens.clear();
  if (store.onboardingComplete) {
    prefs.dietary?.forEach(d => selectedDietary.add(d));
    prefs.allergens?.forEach(a => selectedAllergens.add(a));
  }

  langChips.forEach(chip => {
    chip.setAttribute('aria-checked', String(chip.dataset.lang === selectedLang));
  });
  dietaryChecks.forEach(cb => { cb.checked = selectedDietary.has(cb.value); });
  allergenChecks.forEach(cb => { cb.checked = selectedAllergens.has(cb.value); });

  // Reset to first sub-step
  showSubstep(1);
}

function showSubstep(n) {
  currentSubstep = Math.max(1, Math.min(3, n));

  substepContainers.forEach(container => {
    const substepNum = parseInt(container.dataset.substep, 10);
    container.hidden = substepNum !== currentSubstep;
  });

  progressIndicators.forEach(indicator => {
    indicator.setAttribute('aria-valuenow', String(currentSubstep));
    indicator.querySelectorAll('.pref-substep-dot').forEach((dot, i) => {
      const num = i + 1;
      dot.classList.toggle('active', num === currentSubstep);
      dot.classList.toggle('done', num < currentSubstep);
    });
  });
}

export function setPreferencesSubstep(n) {
  showSubstep(n);
}

function selectLang(lang) {
  selectedLang = lang;
  langChips.forEach(chip => {
    chip.setAttribute('aria-checked', String(chip.dataset.lang === lang));
  });
  // Auto-advance on language selection
  if (currentSubstep === 1) {
    nextSubstep();
    // Dispatch event so wizard can update
    document.dispatchEvent(new CustomEvent('pref:substep-change', { detail: { substep: currentSubstep } }));
  }
}

export function getPreferencesData() {
  return {
    language: selectedLang,
    dietary: Array.from(selectedDietary),
    allergens: Array.from(selectedAllergens),
  };
}

// Next sub-step (called from wizard next button)
export function nextSubstep() {
  if (currentSubstep < 3) {
    showSubstep(currentSubstep + 1);
    return true;
  }
  return false; // No more sub-steps
}

// Previous sub-step (called from wizard back button)
export function prevSubstep() {
  if (currentSubstep > 1) {
    showSubstep(currentSubstep - 1);
    return true;
  }
  return false;
}

export function getCurrentSubstep() {
  return currentSubstep;
}

export function isPreferencesComplete() {
  return currentSubstep === 3;
}

step.addEventListener('click', e => {
  const langChip = e.target.closest('[role="radio"]');
  if (langChip) selectLang(langChip.dataset.lang);
});

step.addEventListener('change', e => {
  if (e.target.name === 'dietary') {
    e.target.checked ? selectedDietary.add(e.target.value) : selectedDietary.delete(e.target.value);
  }
  if (e.target.name === 'allergens') {
    e.target.checked ? selectedAllergens.add(e.target.value) : selectedAllergens.delete(e.target.value);
  }
});