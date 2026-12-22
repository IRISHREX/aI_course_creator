type SoundKind = "tap" | "success" | "error" | "page" | "complete" | "keystroke" | "whoosh";

const CUSTOM_SOUNDS_KEY = "signal-custom-sounds";

const SOUND_PATTERNS: Record<Exclude<SoundKind, "whoosh">, Array<{ frequency: number; duration: number; delay?: number; gain?: number; type?: OscillatorType }>> = {
  tap: [{ frequency: 520, duration: 0.045, gain: 0.035 }],
  page: [{ frequency: 360, duration: 0.05, gain: 0.028 }, { frequency: 520, duration: 0.06, delay: 0.045, gain: 0.025 }],
  keystroke: [{ frequency: 880, duration: 0.024, gain: 0.018, type: "triangle" }],
  success: [{ frequency: 540, duration: 0.07, gain: 0.035 }, { frequency: 760, duration: 0.09, delay: 0.06, gain: 0.035 }],
  error: [{ frequency: 240, duration: 0.09, gain: 0.035 }, { frequency: 180, duration: 0.11, delay: 0.07, gain: 0.03 }],
  complete: [{ frequency: 440, duration: 0.08, gain: 0.035 }, { frequency: 660, duration: 0.08, delay: 0.07, gain: 0.035 }, { frequency: 880, duration: 0.12, delay: 0.14, gain: 0.03 }],
};

let audioContext: AudioContext | null = null;

function getAudioContext() {
  const AudioCtor = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtor) return null;
  audioContext ||= new AudioCtor();
  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => undefined);
  }
  return audioContext;
}

export function getCustomSoundUrl(kind: SoundKind): string {
  try {
    const map = JSON.parse(localStorage.getItem(CUSTOM_SOUNDS_KEY) || "{}");
    return typeof map[kind] === "string" ? map[kind] : "";
  } catch {
    return "";
  }
}

export function setCustomSoundUrl(kind: SoundKind, url: string) {
  try {
    const map = JSON.parse(localStorage.getItem(CUSTOM_SOUNDS_KEY) || "{}");
    if (url.trim()) map[kind] = url.trim();
    else delete map[kind];
    localStorage.setItem(CUSTOM_SOUNDS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

function playWhoosh(context: AudioContext) {
  const duration = 0.28;
  const sampleRate = context.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const buffer = context.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.65;
  }

  const source = context.createBufferSource();
  source.buffer = buffer;

  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(1.6, context.currentTime);
  filter.frequency.setValueAtTime(320, context.currentTime);
  filter.frequency.exponentialRampToValueAtTime(1450, context.currentTime + duration * 0.42);
  filter.frequency.exponentialRampToValueAtTime(420, context.currentTime + duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.085, context.currentTime + duration * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  source.start();
  source.stop(context.currentTime + duration + 0.02);
}

export function playLessonSound(kind: SoundKind, enabled = true) {
  if (!enabled || typeof window === "undefined") return;

  const customUrl = getCustomSoundUrl(kind);
  if (customUrl) {
    const audio = new Audio(customUrl);
    audio.volume = 0.45;
    audio.play().catch(() => undefined);
    return;
  }

  const context = getAudioContext();
  if (!context) return;

  if (kind === "whoosh") {
    playWhoosh(context);
    return;
  }

  const now = context.currentTime;
  SOUND_PATTERNS[kind].forEach(({ frequency, duration, delay = 0, gain = 0.03, type = "sine" }) => {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    const jitter = kind === "keystroke" ? (Math.random() - 0.5) * 90 : 0;
    oscillator.frequency.setValueAtTime(frequency + jitter, now + delay);
    envelope.gain.setValueAtTime(0.0001, now + delay);
    envelope.gain.exponentialRampToValueAtTime(gain, now + delay + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(now + delay);
    oscillator.stop(now + delay + duration + 0.02);
  });
}
