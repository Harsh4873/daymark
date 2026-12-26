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
