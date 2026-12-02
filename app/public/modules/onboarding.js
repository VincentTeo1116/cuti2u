/** Onboarding Wizard — 4 steps (3 preferences + location and route) */
import { store } from './store.js';
import { initPreferences, getPreferencesData, setPreferencesSubstep, getCurrentSubstep } from './preferences.js';
import { initLocation, getLocationData } from './location.js';
import { initMapPicker, getMapData } from './map-picker.js';
import { toast } from './ui.js';

const onboardingEl = document.getElementById('onboarding');
const appShell = document.getElementById('appShell');
const wizard = document.getElementById('wizard');
const titleEl = document.getElementById('wizardTitle');
const subtitleEl = document.getElementById('wizardSubtitle');
const steps = wizard.querySelectorAll('.wizard-step');
const progressSteps = wizard.querySelectorAll('.wizard__step');
const backBtn = document.getElementById('wizardBack');
const nextBtn = document.getElementById('wizardNext');
const finishBtn = document.getElementById('wizardFinish');
const skipBtn = document.getElementById('wizardSkip');

let currentStep = 1;
const PREFERENCE_STEPS = 3;
const LAST_SCREEN = 4; // The location and route screen follows the preference steps.
let preferencesInitialized = false;
let locationInitialized = false;

const STEP_COPY = {
  1: { title: '', subtitle: '' },
  2: { title: '', subtitle: '' },
  3: { title: '', subtitle: '' },
  4: { title: 'Set your location and route', subtitle: 'Allow location access or choose a base city, then select your start and destination.' },
};

const stepModules = {
  1: { init: initPreferences, getData: getPreferencesData, validate: validatePreferences },
  2: {
    init: () => {
      if (!locationInitialized) {
        initLocation();
        locationInitialized = true;
      }
      initMapPicker();
    },
  },
};

function getMainStep() {
  return currentStep <= PREFERENCE_STEPS ? 1 : 2;
}

export function showStep(step) {
  currentStep = Math.max(1, Math.min(LAST_SCREEN, step));
  steps.forEach(s => {
    const sNum = parseInt(s.dataset.step, 10);
    s.hidden = sNum !== getMainStep();
    s.setAttribute('aria-hidden', String(sNum !== getMainStep()));
  });

  const stepper = wizard.querySelector('.wizard__stepper');
  stepper.hidden = currentStep > PREFERENCE_STEPS;
  stepper.setAttribute(
    'aria-label',
    currentStep <= PREFERENCE_STEPS
      ? `Preferences, step ${currentStep} of ${PREFERENCE_STEPS}`
      : 'Preferences complete'
  );

  // Keep the 3-step preferences navigation in sync with the current question.
  progressSteps.forEach((p, i) => {
    const pNum = i + 1;
    const active = pNum === currentStep;
    p.classList.toggle('active', active);
    p.classList.toggle('done', pNum < currentStep);
    if (active) p.setAttribute('aria-current', 'step');
    else p.removeAttribute('aria-current');
  });
  const copy = STEP_COPY[currentStep];
  if (copy) {
    titleEl.textContent = copy.title;
    subtitleEl.textContent = copy.subtitle;
  }

  backBtn.hidden = currentStep === 1;
  nextBtn.hidden = currentStep === LAST_SCREEN;
  finishBtn.hidden = currentStep !== LAST_SCREEN;

  // Only init module when first entering its main step
  const mainStep = getMainStep();
  if (mainStep === 1) {
    if (!preferencesInitialized) {
      stepModules[1].init();
      preferencesInitialized = true;
    }
    setPreferencesSubstep(currentStep);
  } else if (stepModules[mainStep].init) {
    stepModules[mainStep].init();
  }
}

function validatePreferences() {
  // Only require language on sub-step 1
  const substep = getCurrentSubstep();
  if (substep === 1) {
    return !!document.querySelector('.pref-options [aria-checked="true"]')?.dataset.lang;
  }
  return true;
}

export function goNext() {
  const mod = stepModules[getMainStep()];
  if (mod.validate && !mod.validate()) {
    toast(getCurrentSubstep() === 1 ? 'Please choose a language to continue' : 'Please complete this step');
    return;
  }

  if (currentStep < LAST_SCREEN) {
    showStep(currentStep + 1);
  }
}

export function goBack() {
  if (currentStep > 1) {
    showStep(currentStep - 1);
  }
}

export function finish(skipped = false) {
  const prefs = stepModules[1].getData();
  const loc = getLocationData();
  const map = getMapData();

  store.preferences = prefs;
  store.profile = { ...store.profile, ...loc, ...map };
  store.onboardingComplete = true;

  if (!skipped) toast('Profile saved. Ready to plan!');

  wizard.removeAttribute('open');
  wizard.hidden = true;
  onboardingEl.hidden = true;
  appShell.hidden = false;
  appShell.setAttribute('open', '');
  document.dispatchEvent(new CustomEvent('app:ready'));
}

nextBtn.addEventListener('click', goNext);
backBtn.addEventListener('click', goBack);
finishBtn.addEventListener('click', () => finish(false));
skipBtn.addEventListener('click', () => finish(true));
progressSteps.forEach((button, index) => {
  button.addEventListener('click', () => showStep(index + 1));
});

// Listen for auto-advance from preferences (language selection only)
document.addEventListener('pref:substep-change', e => {
  if (currentStep === 1 && e.detail?.substep === 2) {
    showStep(2);
  }
});

document.addEventListener('onboarding:start', e => {
  appShell.hidden = true;
  appShell.removeAttribute('open');
  onboardingEl.hidden = false;
  wizard.hidden = false;
  requestAnimationFrame(() => wizard.setAttribute('open', ''));
  showStep(e.detail?.step || 1);
});
