import { useEffect, useRef, useState } from "react";
import { Music, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { backendApi } from "@/integrations/api/client";
import { getCustomSoundUrl, playLessonSound, setCustomSoundUrl } from "@/lib/lessonExperience";

type MusicTrack = { key: string; name: string; url: string; size: number };

const MUSIC_PREF_KEY = "signal-play-bg-music";

export function BackgroundMusicControl({
  active = true,
  triggerClassName = "text-white/70 hover:bg-white/10 hover:text-white",
}: {
  active?: boolean;
  triggerClassName?: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [enabled, setEnabled] = useState<boolean>(() => {
    try {
      return JSON.parse(localStorage.getItem(MUSIC_PREF_KEY) || "{}").enabled === true;
    } catch {
      return false;
    }
  });
  const [selectedUrl, setSelectedUrl] = useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem(MUSIC_PREF_KEY) || "{}").url || "";
    } catch {
      return "";
    }
  });
  const [volume, setVolume] = useState<number>(() => {
    try {
      const v = Number(JSON.parse(localStorage.getItem(MUSIC_PREF_KEY) || "{}").volume);
      return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 0.22;
    } catch {
      return 0.22;
    }
  });
  const [whooshUrl, setWhooshUrl] = useState(() => getCustomSoundUrl("whoosh"));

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

  useEffect(() => {
    try {
      localStorage.setItem(MUSIC_PREF_KEY, JSON.stringify({ enabled, url: selectedUrl, volume }));
    } catch {
      // ignore storage quota
    }
  }, [enabled, selectedUrl, volume]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = volume;
    if (active && enabled && selectedUrl) {
      if (el.src !== selectedUrl) el.src = selectedUrl;
      el.loop = true;
      el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, [active, enabled, selectedUrl, volume]);

  useEffect(() => () => {
    audioRef.current?.pause();
  }, []);

  return (
    <>
      <audio ref={audioRef} preload="none" />
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={enabled && selectedUrl ? "text-cyan-300 hover:bg-white/10" : triggerClassName}
            title="Background music"
            aria-label="Background music"
          >
            <Music className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="z-[130] w-72 space-y-3" align="end">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-semibold">Background music</Label>
            <Button
              type="button"
              size="sm"
              variant={enabled ? "neon" : "outline"}
              disabled={!tracks.length}
              onClick={() => setEnabled((v) => !v)}
            >
              {enabled ? <><Volume2 className="mr-1 h-3.5 w-3.5" /> On</> : <><VolumeX className="mr-1 h-3.5 w-3.5" /> Off</>}
            </Button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Volume</span>
              <span className="font-mono">{Math.round(volume * 100)}%</span>
            </div>
            <Slider min={0.05} max={0.8} step={0.01} value={[volume]} onValueChange={(v) => setVolume(v[0])} />
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Tracks</Label>
            {tracks.length > 0 ? (
              <div className="max-h-40 space-y-1 overflow-auto pr-1">
                {tracks.map((track) => {
                  const isSelected = track.url === selectedUrl;
                  return (
                    <button
                      key={track.key}
                      type="button"
                      onClick={() => {
                        setSelectedUrl(track.url);
                        setEnabled(true);
                      }}
                      className={`w-full truncate rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                        isSelected
                          ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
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
        </PopoverContent>
      </Popover>
    </>
  );
}
