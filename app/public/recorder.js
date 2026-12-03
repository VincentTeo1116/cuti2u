// Microphone recording for the voice helper (R37). The microphone is requested only when the user presses Record, and every track is
// stopped as soon as recording ends (the browser's mic indicator turns off). Nothing is uploaded from here.
// Chrome / Android record WebM-Opus; iPhone Safari records MP4-AAC. ILMU accepts both (the server checks the bytes).
// NO live audio processing while recording: a live AudioContext on the microphone stream was proven (A/B console test, Chrome on
// Windows + Realtek mic) to cause ~0.75 s capture dropouts that MediaRecorder recorded as silence. Instead, the finished file is
// analysed AFTER the microphone is released, with an OfflineAudioContext (decodes in memory, opens no audio device):
//   - silence check (so a silent recording can be caught BEFORE it costs an ASR call),
//   - dropout check (near-digital-zero gaps inside the speech), plus track mute/unmute events recorded during capture.

export const MAX_MS = 60000;
export const MIN_MS = 700;
export const MAX_BYTES = 1_500_000;
const SILENCE_RMS = 0.012;
const START_TIMEOUT_MS = 2000;  // the "start" event normally fires within ~100 ms
const STOP_TIMEOUT_MS = 10000;  // finalising a 60 s file on a slow phone can take a while; after this we report capture_failed
const LATE_DATA_MS = 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// offline analysis
const ANALYSIS_RATE = 16000;          // decode at 16 kHz: plenty for level analysis, 3x less work than 48 kHz
const RMS_WIN_MS = 20;                // silence check: loudest 20 ms RMS window, same scale as the old live meter
const LEVEL_WIN_MS = 250;             // debug loudness string: one symbol per 0.25 s (same symbols as the console test)
const ZERO_ABS = 1e-4;                // "near-digital-zero": real room silence, even with noise suppression, stays well above this
const DROPOUT_MIN_MS = 250;           // shortest gap reported as a dropout
const AUDIO_ABS = 0.01;               // a 250 ms window louder than this counts as "actual audio" around a gap
const MUTE_MIN_MS = 0;                // any mute event while recording counts as an interruption

export const supported = () => typeof window !== "undefined" && !!(navigator.mediaDevices?.getUserMedia) && typeof window.MediaRecorder === "function";

export function pickMime() {
  const list = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2"];
  for (const m of list) { try { if (MediaRecorder.isTypeSupported?.(m)) return m; } catch { /* keep looking */ } }
  return ""; // let the browser choose
}

// Maps getUserMedia / MediaRecorder failures to stable codes the UI translates
export function errorCode(e) {
  const n = e?.name || "";
  if (!window.isSecureContext) return "insecure";
  if (n === "NotAllowedError" || n === "PermissionDeniedError" || n === "SecurityError") return "denied";
  if (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "OverconstrainedError") return "no_mic";
  if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "busy";
  if (n === "NotSupportedError" || n === "TypeError") return "unsupported";
  return "failed";
}

export class Recorder {
  // audioOverrides: debug only (?voicedebug=1&ns=0 / &agc=0), to compare processing by ear in the free local preview.
  constructor({ onTick, onAutoStop, audioOverrides = null } = {}) {
    this.onTick = onTick; this.onAutoStop = onAutoStop; this.audioOverrides = audioOverrides;
    this.chunks = []; this.state = "idle"; this.settings = null; this.mutes = []; this.label = "";
  }

  async start() {
    if (!supported()) { const e = new Error("unsupported"); e.code = window.isSecureContext ? "unsupported" : "insecure"; throw e; }
    this.state = "starting";
    try {
      // Echo cancellation is OFF: it exists to remove a far-end call signal, and while we record nothing is playing, so it can only
      // attenuate the person we want (it treats steady far-field speech as echo/residual). Noise suppression stays ON (helps at noisy
      // stalls and roads; ILMU also claims noise robustness) and auto gain stays ON (a vendor across a counter is quieter than the phone owner).
      // These are "ideal" (non-required) constraints, so a browser that cannot honour one still records.
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true, ...(this.audioOverrides || {}) } });
    } catch (e) { this.state = "idle"; const err = new Error(e?.message || "mic"); err.code = errorCode(e); throw err; }
    // what the browser actually applied (it may ignore an "ideal" constraint): shown in the debug panel
    try { const s = this.stream.getAudioTracks()[0]?.getSettings?.() || {}; this.settings = { echoCancellation: s.echoCancellation, noiseSuppression: s.noiseSuppression, autoGainControl: s.autoGainControl, sampleRate: s.sampleRate, channelCount: s.channelCount }; } catch { this.settings = null; }
    try { this.label = this.stream.getAudioTracks()[0]?.label || ""; } catch { this.label = ""; }
    if (this.cancelled) { this.release(); return false; }
    const mime = pickMime();
    try {
      this.rec = new MediaRecorder(this.stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
    } catch (e) { this.release(); this.state = "idle"; const err = new Error("recorder"); err.code = "unsupported"; throw err; }
    this.mime = this.rec.mimeType || mime || "audio/webm";
    this.chunks = []; this.recError = null; this.mutes = [];
    this.rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) this.chunks.push(ev.data); this.onData?.(); };
    this.rec.onerror = (ev) => { this.recError = ev?.error?.name || "recorder_error"; };
    this.done = new Promise((resolve) => { this.rec.onstop = () => resolve(true); });
    // the track can end on its own (phone call, mic unplugged, iOS backgrounding): MediaRecorder then stops itself and we keep the file
    for (const tr of this.stream.getAudioTracks()) {
      tr.onended = () => { if (this.state === "recording") { this.stop(); this.onAutoStop?.("ended"); } };
      // the OS/browser can pause the source without ending it; those moments are silence in the file, so they are remembered
      tr.onmute = () => { if (this.state === "recording") this.mutes.push({ at: Math.round(performance.now() - this.t0), end: null }); };
      tr.onunmute = () => { const m = this.mutes[this.mutes.length - 1]; if (m && m.end == null) m.end = Math.round(performance.now() - this.t0); };
    }
    // NO timeslice: the browser delivers ONE complete file at stop (a single WebM on Chrome, a regular non-fragmented MP4 on Safari)
    // instead of 1-second pieces that some decoders read only partly.
    const started = new Promise((resolve) => { this.rec.onstart = () => resolve(true); setTimeout(() => resolve(false), START_TIMEOUT_MS); });
    this.rec.start();
    await started; // "Recording" is shown only once the encoder really runs, so the first syllable is not spoken into nothing
    if (this.cancelled) { this.release(); return false; }
    this.t0 = performance.now(); this.state = "recording";
    this.timer = setInterval(() => {
      const ms = performance.now() - this.t0;
      this.onTick?.(ms);
      if (ms >= MAX_MS) { this.stop(); this.onAutoStop?.("limit"); }
    }, 200);
    return true;
  }

  // Resolves with { blob, ms, mime, silent } (silent is null when the level could not be measured).
  // Idempotent: the 60-second auto-stop and the user's own tap can arrive together and must get the same result.
  stop() {
    if (this.stopP) return this.stopP;
    if (this.state !== "recording") return Promise.resolve(this.result || null);
    this.stopP = this.finish();
    return this.stopP;
  }

  // The file is built only after the recorder's "stop" event, which the spec fires AFTER the final "dataavailable".
  // If the stop event never comes, or no audio arrived, or the recorder reported an error, the result is { error: "capture_failed" }:
  // a possibly incomplete file is never returned (and so never uploaded).
  async finish() {
    this.state = "stopping";
    const ms = Math.min(MAX_MS, performance.now() - this.t0);
    clearInterval(this.timer);
    try { if (this.rec.state !== "inactive") this.rec.stop(); } catch { /* already stopped: this.done is (or will be) resolved */ }
    const stopped = await Promise.race([this.done, sleep(STOP_TIMEOUT_MS).then(() => false)]);
    // some older Safari builds fired "stop" before the last "dataavailable": give a late final chunk a moment to arrive
    if (stopped && !this.chunks.length) await Promise.race([new Promise((r) => { this.onData = r; }), sleep(LATE_DATA_MS)]);
    this.onData = null;
    this.release();
    this.state = "stopped";
    if (!stopped || this.recError || !this.chunks.length) {
      this.result = { error: "capture_failed", reason: !stopped ? "no_stop_event" : this.recError || "no_data", ms, mime: this.mime };
      return this.result;
    }
    const blob = new Blob(this.chunks, { type: (this.mime || "audio/webm").split(";")[0] });
    const interruptions = this.mutes.map((m) => ({ at: m.at, ms: (m.end ?? Math.round(ms)) - m.at })).filter((m) => m.ms >= MUTE_MIN_MS);
    // the microphone is already released (above): analysis touches only the bytes in memory, never an audio device
    const an = await analyse(blob);
    this.result = { blob, ms, mime: this.mime, size: blob.size, settings: this.settings, label: this.label, interruptions,
      analysis: an ? "ok" : "unavailable", silent: an ? an.peakRms < SILENCE_RMS : null, peak: an ? an.peakRms : null,
      levels: an ? an.levels : null, dropouts: an ? an.dropouts : null };
    return this.result;
  }

  cancel() {
    this.cancelled = true;
    clearInterval(this.timer);
    try { if (this.rec && this.rec.state !== "inactive") this.rec.stop(); } catch { /* ignore */ }
    this.state = "idle"; this.chunks = [];
    this.release();
  }

  release() {
    try { this.stream?.getTracks().forEach((t) => { t.onmute = t.onunmute = t.onended = null; t.stop(); }); } catch { /* ignore */ }
    this.stream = null;
  }
}

// ---------- offline analysis of a finished recording (local, after the microphone is released) ----------
// Returns null when the browser cannot decode the file: then nothing is blocked, the upload works as before.
async function decodeOffline(blob) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) return null;
  const ctx = new OAC(1, 1, ANALYSIS_RATE);
  const bytes = await blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(bytes, resolve, reject); // callback form for older Safari, promise form elsewhere
    if (p && typeof p.then === "function") p.then(resolve, reject);
  });
}

export async function analyse(blob) {
  let buf;
  try { buf = await Promise.race([decodeOffline(blob), sleep(5000).then(() => null)]); } catch { return null; }
  if (!buf || !buf.length) return null;
  const rate = buf.sampleRate;
  // mono mix of all channels
  const n = buf.length, x = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }

  // 1) silence check: loudest 20 ms RMS window
  const rw = Math.max(1, Math.round((rate * RMS_WIN_MS) / 1000));
  let peakRms = 0;
  for (let i = 0; i < n; i += rw) { let s2 = 0, e = Math.min(n, i + rw); for (let j = i; j < e; j++) s2 += x[j] * x[j]; const r = Math.sqrt(s2 / (e - i)); if (r > peakRms) peakRms = r; }

  // 2) loudness per 0.25 s (peak), as a string: _ silent (<0.003), . quiet, o speech, O loud
  const lw = Math.max(1, Math.round((rate * LEVEL_WIN_MS) / 1000)), peaks = [];
  for (let i = 0; i < n; i += lw) { let m = 0; for (let j = i; j < Math.min(n, i + lw); j++) { const v = Math.abs(x[j]); if (v > m) m = v; } peaks.push(m); }
  const levels = peaks.map((v) => (v < 0.003 ? "_" : v < 0.03 ? "." : v < 0.15 ? "o" : "O")).join("");

  // 3) dropouts: runs of near-digital-zero samples (|x| < ZERO_ABS) lasting >= DROPOUT_MIN_MS, with actual audio BOTH before and after.
  //    Ordinary pauses keep a noise floor far above ZERO_ABS, and leading/trailing silence is never "surrounded", so neither is flagged.
  const minRun = Math.round((rate * DROPOUT_MIN_MS) / 1000), dropouts = [];
  const audioAt = (fromSample, toSample) => { // any 0.25 s window in [from, to) louder than AUDIO_ABS?
    for (let w = Math.max(0, Math.floor(fromSample / lw)); w < Math.min(peaks.length, Math.ceil(toSample / lw)); w++) if (peaks[w] >= AUDIO_ABS) return true;
    return false;
  };
  let runStart = -1;
  for (let i = 0; i <= n; i++) {
    const zero = i < n && Math.abs(x[i]) < ZERO_ABS;
    if (zero) { if (runStart < 0) runStart = i; continue; }
    if (runStart >= 0) {
      const len = i - runStart;
      if (len >= minRun && audioAt(0, runStart) && audioAt(i, n)) dropouts.push({ at: Math.round((runStart / rate) * 1000), ms: Math.round((len / rate) * 1000) });
      runStart = -1;
    }
  }
  return { peakRms, levels, dropouts, duration: buf.duration };
}
