import { useEffect, useState } from "react";

export type SoundKind =
  | "tap"
  | "success"
  | "error"
  | "page"
  | "complete"
  | "keystroke"
  | "whoosh"
  | "theme"
  | "reload";

export interface GlobalSoundSettings {
  enabled: boolean;
  volume: number;
  uiSounds: boolean;
}

const CUSTOM_SOUNDS_KEY = "signal-custom-sounds";
const GLOBAL_SOUND_KEY = "signal-sound-settings";
const SOUND_EVENT = "signal:sound";

export const DEFAULT_SOUND_SETTINGS: GlobalSoundSettings = {
  enabled: true,
  volume: 0.75,
  uiSounds: true,
};

export function getSoundSettings(): GlobalSoundSettings {
  if (typeof window === "undefined") return DEFAULT_SOUND_SETTINGS;
  try {
    const raw = JSON.parse(localStorage.getItem(GLOBAL_SOUND_KEY) || "{}");
    const volume = Number(raw.volume);
    return {
      enabled: raw.enabled !== false,
      volume: Number.isFinite(volume) && volume >= 0 && volume <= 1 ? volume : DEFAULT_SOUND_SETTINGS.volume,
      uiSounds: raw.uiSounds !== false,
    };
  } catch {
    return DEFAULT_SOUND_SETTINGS;
  }
}

export function setSoundSettings(next: GlobalSoundSettings) {
  if (typeof window === "undefined") return;
  const normalized: GlobalSoundSettings = {
    enabled: Boolean(next.enabled),
    volume: Math.max(0, Math.min(1, Number.isFinite(next.volume) ? next.volume : DEFAULT_SOUND_SETTINGS.volume)),
    uiSounds: Boolean(next.uiSounds),
  };
  try {
    localStorage.setItem(GLOBAL_SOUND_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota
  }
  window.dispatchEvent(new Event(SOUND_EVENT));
}

export function useSoundSettings() {
  const [settings, setSettingsState] = useState<GlobalSoundSettings>(getSoundSettings);

  useEffect(() => {
    const refresh = () => setSettingsState(getSoundSettings());
    window.addEventListener(SOUND_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(SOUND_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const update = (patch: Partial<GlobalSoundSettings>) => {
    const next = { ...getSoundSettings(), ...patch };
    setSettingsState(next);
    setSoundSettings(next);
  };

  return [settings, update] as const;
}

const SOUND_PATTERNS: Record<Exclude<SoundKind, "whoosh">, Array<{ frequency: number; duration: number; delay?: number; gain?: number; type?: OscillatorType }>> = {
  tap: [{ frequency: 520, duration: 0.045, gain: 0.035 }],
  page: [{ frequency: 360, duration: 0.05, gain: 0.028 }, { frequency: 520, duration: 0.06, delay: 0.045, gain: 0.025 }],
  keystroke: [{ frequency: 880, duration: 0.024, gain: 0.018, type: "triangle" }],
  success: [{ frequency: 540, duration: 0.07, gain: 0.035 }, { frequency: 760, duration: 0.09, delay: 0.06, gain: 0.035 }],
  error: [{ frequency: 240, duration: 0.09, gain: 0.035 }, { frequency: 180, duration: 0.11, delay: 0.07, gain: 0.03 }],
  complete: [{ frequency: 440, duration: 0.08, gain: 0.035 }, { frequency: 660, duration: 0.08, delay: 0.07, gain: 0.035 }, { frequency: 880, duration: 0.12, delay: 0.14, gain: 0.03 }],
  theme: [{ frequency: 420, duration: 0.05, gain: 0.03, type: "triangle" }, { frequency: 630, duration: 0.07, delay: 0.04, gain: 0.028, type: "sine" }],
  reload: [{ frequency: 480, duration: 0.045, gain: 0.03, type: "triangle" }, { frequency: 720, duration: 0.065, delay: 0.04, gain: 0.028, type: "sine" }],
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

function getThemeAudioShape(defaultType: OscillatorType): { type: OscillatorType; pitchScale: number } {
  if (typeof document === "undefined") return { type: defaultType, pitchScale: 1 };
  const activeTheme = document.documentElement.getAttribute("data-theme");
  if (activeTheme === "retro") return { type: "square", pitchScale: 1.05 };
  if (activeTheme === "doom") return { type: "sawtooth", pitchScale: 0.72 };
  if (activeTheme === "futuristic") return { type: "triangle", pitchScale: 1.15 };
  if (activeTheme === "meta") return { type: "sine", pitchScale: 1 };
  return { type: defaultType, pitchScale: 1 };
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

function playWhoosh(context: AudioContext, volumeScale: number) {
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
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.085 * volumeScale), context.currentTime + duration * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(context.destination);
  source.start();
  source.stop(context.currentTime + duration + 0.02);
}

export function playLessonSound(kind: SoundKind, enabled = true) {
  if (!enabled || typeof window === "undefined") return;
  const globalSound = getSoundSettings();
  if (!globalSound.enabled || globalSound.volume <= 0) return;

  const customUrl = getCustomSoundUrl(kind);
  if (customUrl) {
    const audio = new Audio(customUrl);
    audio.volume = Math.min(1, Math.max(0, 0.45 * globalSound.volume));
    audio.play().catch(() => undefined);
    return;
  }

  const context = getAudioContext();
  if (!context) return;

  if (kind === "whoosh") {
    playWhoosh(context, globalSound.volume);
    return;
  }

  const now = context.currentTime;
  SOUND_PATTERNS[kind].forEach(({ frequency, duration, delay = 0, gain = 0.03, type = "sine" }) => {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const themeShape = getThemeAudioShape(type);
    oscillator.type = themeShape.type;
    const jitter = kind === "keystroke" ? (Math.random() - 0.5) * 90 : 0;
    oscillator.frequency.setValueAtTime(Math.max(80, frequency * themeShape.pitchScale + jitter), now + delay);
    const scaledGain = Math.max(0.0002, gain * globalSound.volume * (themeShape.type === "square" || themeShape.type === "sawtooth" ? 0.65 : 1));
    envelope.gain.setValueAtTime(0.0001, now + delay);
    envelope.gain.exponentialRampToValueAtTime(scaledGain, now + delay + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(now + delay);
    oscillator.stop(now + delay + duration + 0.02);
  });
}
