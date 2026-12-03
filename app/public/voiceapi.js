// Speech-to-text request + messages for voice INPUT (dictation) in the chat composer and Speak for me (R42).
// Same endpoint, fields and protections as "Listen to a local": POST /api/voice/transcribe (multipart), x-requested-with for CSRF,
// the Turnstile pass for guests (ensureHuman, retried once on human_check_required). No prompt_mode is ever sent.
import { t, N_ } from "/i18n.js";
import { errText } from "/api.js";
import { ensureHuman, resetHuman } from "/human.js";

// English keys are shared with the voice helper (same texts, same translations)
const MESSAGES = {
  network: N_("Network problem. Please check your connection and try again."),
  rate_limited: N_("Too many requests. Please wait a moment."),
  voice_quota_user: N_("You have reached today's limit for this voice feature. Please try again tomorrow."),
  voice_quota_global: N_("The voice helper has reached today's capacity. Please try again tomorrow."),
  voice_unavailable: N_("The voice helper is temporarily unavailable. Please try again."),
  voice_not_configured: N_("The voice helper is not set up on this server yet."),
  provider_quota: N_("The voice service has run out of credit for now. Please try again later."),
  provider_busy: N_("The voice service is busy. Please try again in a moment."),
  audio_too_large: N_("This recording is too large. Keep it under one minute."),
  unreadable_audio: N_("We could not read this recording. Please record again."),
  empty_audio: N_("The recording is empty. Please record again."),
  too_short: N_("The recording is too short. Hold the button a little longer."),
  unsupported_audio: N_("This recording format is not supported by the voice service."),
  asr_unavailable: N_("Transcription is temporarily unavailable. Please try again."),
  auth_required: N_("Please sign in to continue."),
  capture_failed: N_("The recording didn't save properly. Please record again."),
  no_speech: N_("We couldn't hear any speech. Please try again and speak a little louder."),
  busy_elsewhere: N_("Another recording is in progress. Stop it first."),
  // microphone (codes from recorder.js errorCode)
  denied: N_("Microphone access was blocked. Allow the microphone for this site in your browser settings, then try again."),
  no_mic: N_("No microphone was found on this device."),
  busy: N_("The microphone is being used by another app. Close it and try again."),
  insecure: N_("The microphone only works on a secure (https) page."),
  unsupported: N_("This browser can't record audio here. Try Chrome or Safari, or open the page outside an in-app browser."),
  failed: N_("The microphone could not start. Please try again."),
};

// A translated message for a code; for server codes we do not know, the server's own detail (or a generic text) is used.
export function messageFor(code, detail, status) {
  return MESSAGES[code] ? t(MESSAGES[code]) : errText(code, detail, status);
}

// Retrying the SAME recording can help only for these (connection or temporary service trouble)
export const RETRYABLE = ["network", "asr_unavailable", "provider_busy", "rate_limited", "voice_unavailable"];

function failure(code, detail, status) {
  const e = new Error(messageFor(code, detail, status));
  e.code = code || (status ? "http_" + status : "network"); e.status = status || 0;
  return e;
}

// One POST of an already-built FormData. Used by the chat composer (outside the voice dialog, so ensureHuman() can show its box).
export async function transcribeForm(fd) {
  const human = () => ensureHuman();
  await human();
  const go = () => fetch("/api/voice/transcribe", { method: "POST", credentials: "same-origin", headers: { "x-requested-with": "cuti2u" }, body: fd });
  let res;
  try { res = await go(); } catch { throw failure("network"); }
  if (res.status === 403) { // the human pass expired between checks: get a new one and try once more
    let d = null; try { d = await res.clone().json(); } catch { /* not JSON */ }
    if (d?.code === "human_check_required") { resetHuman(); await human(); try { res = await go(); } catch { throw failure("network"); } }
  }
  if (!res.ok) { let d = null; try { d = await res.json(); } catch { /* empty body */ } throw failure(d?.code, d?.detail, res.status); }
  return res.json();
}
