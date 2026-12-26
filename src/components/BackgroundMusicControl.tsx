import { useCallback, useEffect, useRef, useState } from "react";
import { Music, Shuffle, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { backendApi } from "@/integrations/api/client";
import { getCustomSoundUrl, playLessonSound, setCustomSoundUrl, useSoundSettings } from "@/lib/lessonExperience";

type MusicTrack = { key: string; name: string; url: string; size: number };

const MUSIC_PREF_KEY = "signal-play-bg-music";
const MUSIC_EVENT = "signal:music-prefs";

let sharedAudioEl: HTMLAudioElement | null = null;
let activeAudioOwner: symbol | null = null;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = "none";
  }
  return sharedAudioEl;
}

type MusicPrefs = { enabled?: boolean; url?: string; volume?: number; shuffle?: boolean };

function readMusicPrefs(): MusicPrefs {
  try {
    return JSON.parse(localStorage.getItem(MUSIC_PREF_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function BackgroundMusicControl({
  active = true,
  triggerClassName = "text-white/70 hover:bg-white/10 hover:text-white",
  inline = false,
  headless = false,
}: {
  active?: boolean;
  triggerClassName?: string;
  inline?: boolean;
  headless?: boolean;
}) {
  const ownerRef = useRef<symbol>(Symbol("music-control"));
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [enabled, setEnabled] = useState<boolean>(() => readMusicPrefs().enabled === true);
  const [shuffle, setShuffle] = useState<boolean>(() => readMusicPrefs().shuffle === true);
  const [selectedUrl, setSelectedUrl] = useState<string>(() => readMusicPrefs().url || "");
  const [volume, setVolume] = useState<number>(() => {
    const v = Number(readMusicPrefs().volume);
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 0.22;
  });
  const [whooshUrl, setWhooshUrl] = useState(() => getCustomSoundUrl("whoosh"));
  const [soundSettings] = useSoundSettings();

  useEffect(() => {
    backendApi.media
      .listMusic()
      .then((res) => {
        const list = res.tracks || [];
        setTracks(list);
        if (list.length > 0 && (!selectedUrl || !list.some((t) => t.url === selectedUrl))) {
          setSelectedUrl(list[0].url);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateMusicPrefs = useCallback((patch: MusicPrefs) => {
    const next = { ...readMusicPrefs(), ...patch };
    try {
      localStorage.setItem(MUSIC_PREF_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    window.dispatchEvent(new CustomEvent(MUSIC_EVENT, { detail: next }));
  }, []);

  useEffect(() => {
    const onSync = (e: Event) => {
      const next = (e as CustomEvent<MusicPrefs>).detail || readMusicPrefs();
      if (typeof next.enabled === "boolean") setEnabled(next.enabled);
      if (typeof next.shuffle === "boolean") setShuffle(next.shuffle);
      if (typeof next.url === "string") setSelectedUrl(next.url);
      if (typeof next.volume === "number" && Number.isFinite(next.volume)) setVolume(next.volume);
    };
    window.addEventListener(MUSIC_EVENT, onSync);
    return () => window.removeEventListener(MUSIC_EVENT, onSync);
  }, []);

  useEffect(() => {
    if (inline) return;
    const el = getSharedAudio();
    if (!el) return;
    audioRef.current = el;
    const owner = ownerRef.current;

    el.volume = Math.min(1, Math.max(0, volume * soundSettings.volume));
    if (active && enabled && soundSettings.enabled && selectedUrl) {
      activeAudioOwner = owner;
      if (el.src !== selectedUrl) el.src = selectedUrl;
      el.loop = !shuffle || tracks.length <= 1;
      el.play().catch(() => undefined);
    } else if (activeAudioOwner === owner) {
      el.pause();
    }
  }, [active, enabled, inline, selectedUrl, shuffle, soundSettings.enabled, soundSettings.volume, tracks.length, volume]);

  const handleTrackEnded = useCallback(() => {
    const el = getSharedAudio();
    if (!el || activeAudioOwner !== ownerRef.current || !active || !enabled || !soundSettings.enabled) return;
    if (shuffle && tracks.length > 1) {
      const others = tracks.filter((t) => t.url !== selectedUrl);
      const next = others[Math.floor(Math.random() * others.length)] || tracks[0];
      if (next) {
        updateMusicPrefs({ url: next.url });
        return;
      }
    }
    el.currentTime = 0;
    el.play().catch(() => undefined);
  }, [active, enabled, selectedUrl, shuffle, soundSettings.enabled, tracks, updateMusicPrefs]);

  useEffect(() => {
    if (inline) return;
    const el = getSharedAudio();
    if (!el) return;
    el.addEventListener("ended", handleTrackEnded);
    return () => {
      el.removeEventListener("ended", handleTrackEnded);
    };
  }, [handleTrackEnded, inline]);

  useEffect(() => () => {
    if (!inline && activeAudioOwner === ownerRef.current) {
      sharedAudioEl?.pause();
      activeAudioOwner = null;
    }
  }, [inline]);

  const panelBody = (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold">Background music</Label>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={shuffle ? "hero" : "outline"}
            disabled={tracks.length <= 1}
            onClick={() => {
              const next = !shuffle;
              setShuffle(next);
              updateMusicPrefs({ shuffle: next });
            }}
            title={tracks.length > 1 ? "Shuffle tracks" : "Add multiple tracks to shuffle"}
            className="h-7 px-2 text-xs"
          >
            <Shuffle className="mr-1 h-3 w-3" />
            Shuffle
          </Button>
          <Button
            type="button"
            size="sm"
            variant={enabled ? "neon" : "outline"}
            disabled={!tracks.length}
            onClick={() => {
              const next = !enabled;
              setEnabled(next);
              updateMusicPrefs({ enabled: next });
            }}
            className="h-7 px-2.5 text-xs"
          >
            {enabled ? <><Volume2 className="mr-1 h-3.5 w-3.5" /> On</> : <><VolumeX className="mr-1 h-3.5 w-3.5" /> Off</>}
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Volume</span>
          <span className="font-mono">{Math.round(volume * 100)}%</span>
        </div>
        <Slider
          min={0.05}
          max={0.8}
          step={0.01}
          value={[volume]}
          onValueChange={(v) => {
            setVolume(v[0]);
            updateMusicPrefs({ volume: v[0] });
          }}
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <Label className="text-[11px] text-muted-foreground">Tracks ({tracks.length})</Label>
          <span className="text-[10px] text-muted-foreground">
            {shuffle && tracks.length > 1 ? "Shuffling" : "Loops from start"}
          </span>
        </div>
        {tracks.length > 0 ? (
          <div className="max-h-36 space-y-1 overflow-auto pr-1">
            {tracks.map((track) => {
              const isSelected = track.url === selectedUrl;
              return (
                <button
                  key={track.key}
                  type="button"
                  onClick={() => {
                    setSelectedUrl(track.url);
                    setEnabled(true);
                    updateMusicPrefs({ url: track.url, enabled: true });
                  }}
                  className={`w-full truncate rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                    isSelected
                      ? "border-primary/50 bg-primary/15 text-primary font-medium"
                      : "border-border/60 bg-background/40 hover:bg-muted/60"
                  }`}
                >
                  {track.name}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-border/70 p-2.5 text-center text-[11px] text-muted-foreground">
            No tracks uploaded yet. Admins can upload music from the Admin Dashboard.
          </p>
        )}
      </div>

      <div className="space-y-1.5 border-t border-border/60 pt-2">
        <div className="flex items-center justify-between">
          <Label className="text-[11px] text-muted-foreground">Lesson transition / share whoosh</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            onClick={() => playLessonSound("whoosh", true)}
          >
            Test
          </Button>
        </div>
        <Input
          value={whooshUrl}
          onChange={(e) => {
            setWhooshUrl(e.target.value);
            setCustomSoundUrl("whoosh", e.target.value);
          }}
          placeholder="Built-in whoosh (or paste custom audio URL)"
          className="h-8 text-xs"
        />
      </div>
    </div>
  );

  if (headless || inline) {
    return inline ? panelBody : null;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={enabled && selectedUrl ? "h-8 w-8 text-cyan-300 hover:bg-white/10" : `h-8 w-8 ${triggerClassName}`}
          title="Background music setup"
          aria-label="Background music setup"
        >
          <Music className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="z-[130] w-72" align="end">
        {panelBody}
      </PopoverContent>
    </Popover>
  );
}
