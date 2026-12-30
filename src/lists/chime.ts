const SETTING_KEY = 'daymark-timer-sound';

let context: AudioContext | null = null;

export function isChimeOn() {
  try {
    return localStorage.getItem(SETTING_KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveChime(on: boolean) {
  try {
    if (on) localStorage.setItem(SETTING_KEY, 'on');
    else localStorage.removeItem(SETTING_KEY);
  } catch {
    // The choice lasts until the page closes.
  }
}

/** Browsers only allow sound that starts with a tap, so this runs when a timer is started. */
export function readyChime() {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
  } catch {
    context = null;
  }
}

function playNote(audio: AudioContext, frequency: number, delay: number, length: number) {
  const start = audio.currentTime + delay;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(frequency, start);
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(0.12, start + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
  tone.connect(volume).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length + 0.02);
}

export function playChime() {
  readyChime();
  if (!context) return;
  playNote(context, 659.25, 0, 0.4);
  playNote(context, 880, 0.18, 0.5);
}

const POP_SETTING_KEY = 'daymark-check-sound';

/** The short sound when something is checked off. On unless turned off on this device. */
export function isPopOn() {
  try {
    return localStorage.getItem(POP_SETTING_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function savePop(on: boolean) {
  try {
    if (on) localStorage.removeItem(POP_SETTING_KEY);
    else localStorage.setItem(POP_SETTING_KEY, 'off');
  } catch {
    // The choice lasts until the page closes.
  }
}

/** A rising pair of notes, longer for a cleared part of the day and longest for a perfect day. */
export function playPop(tier: 'normal' | 'combo' | 'section' | 'perfect') {
  readyChime();
  if (!context) return;
  if (tier === 'perfect') {
    [523.25, 659.25, 783.99, 1046.5].forEach((note, index) => playNote(context!, note, index * 0.09, 0.32));
  } else if (tier === 'section') {
    [587.33, 783.99, 987.77].forEach((note, index) => playNote(context!, note, index * 0.08, 0.26));
  } else if (tier === 'combo') {
    playNote(context, 659.25, 0, 0.14);
    playNote(context, 987.77, 0.06, 0.2);
  } else {
    playNote(context, 587.33, 0, 0.12);
    playNote(context, 880, 0.05, 0.16);
  }
}
