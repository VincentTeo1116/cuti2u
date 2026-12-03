// Dictation (R42): speak instead of typing, in the chat composer and in Speak for me.
// One recording -> local checks -> ONE speech-to-text call -> text handed to the host, which puts it in its input box.
// Nothing is ever sent onward automatically (no chat message, no Make it local, no TTS).
//
// Reuses recorder.js unchanged: no live AudioContext while recording (that caused microphone dropouts); the finished file is
// checked offline after the microphone is released (silence, dropouts, mute interruptions).
// Holds STATE ONLY (no DOM), so hosts that rebuild their markup (the voice dialog) can redraw from it at any time.
//
// Global lock: at most one dictation owns the microphone, and a host can register an extra "busy" check (the voice dialog
// registers Listen to a local), so two recordings never run at once.
import { Recorder, supported, MIN_MS, MAX_BYTES } from "/recorder.js";
import { messageFor, RETRYABLE } from "/voiceapi.js";

let active = null;               // the dictation currently using the microphone (starting / recording / stopping)
let externalBusy = () => false;  // e.g. "Listen to a local is recording"
const all = new Set();

export const dictationBusy = () => !!active || externalBusy();
export function setExternalBusy(fn) { externalBusy = typeof fn === "function" ? fn : () => false; }
// Cancels every dictation (recording or waiting): used when the voice dialog opens/closes, the chat changes, or the page is hidden.
export function cancelAllDictation() { for (const d of all) d.cancel(); }

const extFor = (mime) => (/mp4|m4a|aac/.test(mime || "") ? "m4a" : /ogg/.test(mime || "") ? "ogg" : "webm");
export const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const MIC_PHASES = ["starting", "recording", "stopping"];
const BUSY_PHASES = ["starting", "recording", "stopping", "uploading"];

/**
 * @param maxMs     recording limit (stops by itself)
 * @param transport (FormData) => Promise<{ text, empty }> : the host's POST to /api/voice/transcribe
 * @param lang      () => UI language code, sent as metadata like Listen does
 * @param onChange  (state) => void : called on every phase change (not on timer ticks)
 * @param onTick    (ms) => void : timer updates only, about 5 per second while recording
 * @param onText    (text) => void : the recognised text, exactly as returned (whitespace already normalised by the server)
 */
export function createDictation({ maxMs = 30000, transport, lang = () => "en", onChange, onTick, onText } = {}) {
  const st = { phase: "idle", ms: 0, code: null, message: null, retry: false, confirm: null, maxMs };
  let rec = null, take = null, gen = 0;
  const emit = () => { try { onChange?.({ ...st }); } catch { /* a host error must not break the controller */ } };
  const set = (patch) => { Object.assign(st, patch); emit(); };
  const fail = (code, message, retry = false) => set({ phase: "error", code, message: message || messageFor(code), retry, confirm: null });

  const self = {
    get state() { return { ...st }; },
    busy: () => BUSY_PHASES.includes(st.phase),

    async start() {
      if (self.busy()) return;
      if ((active && active !== self) || externalBusy()) return fail("busy_elsewhere");
      if (!supported()) return fail(window.isSecureContext ? "unsupported" : "insecure");
      take = null;
      const my = ++gen;
      active = self;
      rec = new Recorder({
        onTick: (ms) => {
          if (my !== gen) return;
          st.ms = ms;
          try { onTick?.(ms); } catch { /* ignore */ }
          if (ms >= maxMs && st.phase === "recording") self.stop();
        },
        onAutoStop: () => { if (my === gen) self.stop(); }, // the recorder's own 60 s limit or the track ending
      });
      set({ phase: "starting", ms: 0, code: null, message: null, retry: false, confirm: null });
      let ok;
      try { ok = await rec.start(); }
      catch (e) { if (my !== gen) return; rec = null; if (active === self) active = null; return fail(e?.code || "failed"); }
      if (my !== gen || !ok) return; // cancelled while the browser was asking for the microphone
      set({ phase: "recording" });
    },

    async stop() {
      if (st.phase !== "recording" || !rec) return;
      const my = gen, r = rec;
      set({ phase: "stopping" }); // "Checking the recording…": the recorder finalises the file and analyses it offline
      const t = await r.stop();
      if (my !== gen) return;
      rec = null;
      if (active === self) active = null; // the microphone is released at this point
      if (!t || t.error) return fail("capture_failed");
      if (!t.blob?.size || t.ms < MIN_MS) return fail("too_short");
      if (t.blob.size > MAX_BYTES) return fail("audio_too_large");
      take = t;
      if (t.silent) return set({ phase: "confirm", confirm: "silent" });                                   // no upload without a tap
      if (t.dropouts?.length || t.interruptions?.length) return set({ phase: "confirm", confirm: "dropout" }); // no upload without a tap
      return self.send();
    },

    // Exactly one upload per call. Called by stop() for a clean recording, otherwise only by an explicit tap (Send anyway / Try again).
    async send() {
      if (!take || st.phase === "uploading") return;
      const my = gen, t = take;
      set({ phase: "uploading", confirm: null, code: null, message: null, retry: false });
      const fd = new FormData();
      fd.append("audio", t.blob, "recording." + extFor(t.mime));
      fd.append("hint", "auto"); // people mix languages; a single-language hint could force words into the wrong language
      fd.append("duration_ms", String(Math.round(t.ms)));
      try { fd.append("lang", lang()); } catch { /* optional metadata */ }
      try {
        const r = await transport(fd);
        if (my !== gen) return;
        if (r?.empty || !r?.text) { take = null; return fail("no_speech"); }
        take = null; // the audio is not kept once it has been transcribed
        set({ phase: "idle", ms: 0 });
        try { onText?.(r.text, r); } catch { /* ignore */ }
      } catch (e) {
        if (my !== gen) return;
        const retry = RETRYABLE.includes(e?.code) || (e?.status || 0) >= 500;
        if (!retry) take = null;
        fail(e?.code || "network", e?.message, retry);
      }
    },

    // Record again / Cancel from the confirmation, or dismissing an error: the held recording is dropped, nothing is uploaded.
    discard() { take = null; set({ phase: "idle", ms: 0, confirm: null, code: null, message: null, retry: false }); },

    // Stops everything immediately: an active recording is thrown away (never uploaded); a pending upload's result is ignored.
    cancel() {
      gen++;
      if (rec) { try { rec.cancel(); } catch { /* ignore */ } rec = null; }
      if (active === self) active = null;
      take = null;
      if (st.phase !== "idle" || st.ms) set({ phase: "idle", ms: 0, confirm: null, code: null, message: null, retry: false });
    },

    holdsMic: () => MIC_PHASES.includes(st.phase),
  };
  all.add(self);
  return self;
}

// Leaving or hiding the page cancels any dictation (it is not uploaded while the user is away).
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") cancelAllDictation(); });
  window.addEventListener("pagehide", cancelAllDictation);
}
