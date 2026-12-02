/** Splash screen — quick branded reveal, skips immediately for returning users */
import { store } from './store.js';

const splash = document.getElementById('splash');
const onboarding = document.getElementById('onboarding');
const appShell = document.getElementById('appShell');

let resolved = false;

function decideNext() {
  splash.hidden = true;
  if (store.onboardingComplete) {
    onboarding.hidden = true;
    appShell.hidden = false;
    appShell.setAttribute('open', '');
    document.dispatchEvent(new CustomEvent('app:ready'));
  } else {
    onboarding.hidden = false;
    document.dispatchEvent(new CustomEvent('onboarding:start'));
  }
}

export function skipSplash() {
  if (resolved) return;
  resolved = true;
  let handedOff = false;
  let fallback;
  const onAnimationEnd = event => {
    if (event.animationName === 'splashZoom') done();
  };
  const done = () => {
    if (handedOff) return;
    handedOff = true;
    clearTimeout(fallback);
    splash.removeEventListener('animationend', onAnimationEnd);
    decideNext();
  };
  splash.addEventListener('animationend', onAnimationEnd);
  splash.classList.add('transitioning');
  fallback = setTimeout(done, 650);
}

export function initSplash() {
  if (store.onboardingComplete || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    resolved = true;
    decideNext();
  } else {
    setTimeout(skipSplash, 450);
  }
}
