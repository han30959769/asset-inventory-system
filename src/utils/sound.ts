// Web Audio API 提示音與震動回饋（無須外部音檔，離線亦可正常運作）

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  delayMs = 0,
  volume = 0.22
) {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const startAt = ctx.currentTime + delayMs / 1000;
  const stopAt = startAt + durationMs / 1000;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, stopAt);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startAt);
  osc.stop(stopAt + 0.02);
}

/** 盤點正常：清脆雙音上升 + 短震動 */
export function playSuccessFeedback() {
  playTone(880, 90, 'sine', 0, 0.22);
  playTone(1320, 130, 'sine', 95, 0.24);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(70);
  }
}

/** 地點不符 / 需確認：警示雙音 + 雙震動 */
export function playWarningFeedback() {
  playTone(540, 140, 'triangle', 0, 0.28);
  playTone(420, 180, 'triangle', 160, 0.28);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([130, 70, 130]);
  }
}

/** 重複掃描：提示短雙音 */
export function playDuplicateFeedback() {
  playTone(680, 75, 'sine', 0, 0.18);
  playTone(680, 75, 'sine', 110, 0.18);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(45);
  }
}

/** 查無財產 / 異常警告：低頻長音 + 長震動 */
export function playErrorFeedback() {
  playTone(230, 260, 'sawtooth', 0, 0.2);
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([220, 80, 220]);
  }
}
