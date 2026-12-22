import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Volume2, Pause, Play, Square, Headphones } from "lucide-react";
import { VoiceSettingsPopover } from "@/components/VoiceSettingsPopover";
import { useVoicePrefs, useSpeechVoices, pickVoice as pickBestVoice, speechLangMap } from "@/lib/voicePrefs";
import { backendApi } from "@/integrations/api/client";

interface Props {
  /** Plain text to read aloud. */
  text: string;
  lang?: string;
  /** Optional: word currently spoken — emit index. */
  onWordIndex?: (index: number | null) => void;
  autoScroll?: boolean;
  onDone?: () => void;
}

export interface KaraokeReadModeHandle {
  toggleRead: () => void;
  togglePause: () => void;
  pause: () => void;
  resume: () => void;
}

/** Tokenise text into [{word, start}] using char offsets in the original string. */
export function tokenizeWords(text: string): { word: string; start: number; end: number }[] {
  const out: { word: string; start: number; end: number }[] = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) out.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

export const KaraokeReadMode = forwardRef<KaraokeReadModeHandle, Props>(function KaraokeReadMode({ text, lang = "en", onWordIndex, autoScroll = true, onDone }, ref) {
  const voices = useSpeechVoices();
  const [prefs] = useVoicePrefs();
  const [state, setState] = useState<"idle" | "playing" | "paused">("idle");
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  const utterIdRef = useRef(0);
  const startCharRef = useRef(0);
  const stopRequestedRef = useRef(false);
  const aiAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsUrlCacheRef = useRef<Map<string, string>>(new Map());
  const activeEngineRef = useRef<"ai" | "browser">("browser");

  const stopAiAudio = useCallback(() => {
    if (aiAudioRef.current) {
      aiAudioRef.current.onended = null;
      aiAudioRef.current.onerror = null;
      aiAudioRef.current.ontimeupdate = null;
      aiAudioRef.current.pause();
      aiAudioRef.current.removeAttribute("src");
    }
  }, []);

  const tokens = useMemo(() => tokenizeWords(text), [text]);
  const speechLang = speechLangMap[lang] || lang || "en-US";
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;


  useEffect(() => {
    stopRequestedRef.current = true;
    utterIdRef.current += 1;
    stopAiAudio();
    if (supported) window.speechSynthesis.cancel();
    utterRef.current = null;
    setState("idle");
    onWordIndex?.(null);
  }, [supported, text, onWordIndex, stopAiAudio]);

  const pickVoice = useCallback(() => pickBestVoice(voices, prefs, lang), [voices, prefs, lang]);


  const startFrom = useCallback((charOffset: number) => {
    if (!text.trim()) return;
    const utterId = utterIdRef.current + 1;
    utterIdRef.current = utterId;
    stopRequestedRef.current = true;
    stopAiAudio();
    if (supported) window.speechSynthesis.cancel();
    stopRequestedRef.current = false;
    startCharRef.current = charOffset;

    const runBrowserSpeech = () => {
      if (utterIdRef.current !== utterId || !supported) {
        setState("idle");
        return;
      }
      activeEngineRef.current = "browser";
      const slice = text.slice(charOffset);
      const u = new SpeechSynthesisUtterance(slice);
      const v = pickVoice();
      if (v) u.voice = v;
      u.lang = v?.lang || speechLang;
      u.rate = prefs.rate;
      u.pitch = prefs.pitch;
      u.onboundary = (ev: SpeechSynthesisEvent) => {
        if (utterIdRef.current !== utterId) return;
        if (ev.name && ev.name !== "word") return;
        const absChar = startCharRef.current + (ev.charIndex || 0);
        let lo = 0, hi = tokens.length - 1, found = -1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const t = tokens[mid];
          if (absChar < t.start) hi = mid - 1;
          else if (absChar >= t.end) lo = mid + 1;
          else { found = mid; break; }
        }
        if (found === -1) {
          for (let i = 0; i < tokens.length; i++) if (tokens[i].start >= absChar) { found = i; break; }
        }
        const wordIndex = found >= 0 ? found : null;
        onWordIndex?.(wordIndex);
        if (autoScroll && wordIndex !== null) {
          window.requestAnimationFrame(() => {
            document.querySelector(`[data-w="${wordIndex}"]`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
          });
        }
      };
      u.onend = () => {
        if (utterIdRef.current !== utterId) return;
        const wasStopped = stopRequestedRef.current;
        setState("idle");
        onWordIndex?.(null);
        if (!wasStopped) onDone?.();
      };
      u.onerror = () => {
        if (utterIdRef.current !== utterId) return;
        setState("idle");
        onWordIndex?.(null);
      };
      utterRef.current = u;
      window.setTimeout(() => {
        if (utterIdRef.current !== utterId) return;
        window.speechSynthesis.speak(u);
        setState("playing");
      }, 40);
    };

    const useAiVoice = prefs.aiVoiceEnabled !== false && (typeof navigator === "undefined" || navigator.onLine !== false);
    if (useAiVoice) {
      activeEngineRef.current = "ai";
      setState("playing");
      const shortLang = lang.toLowerCase().split(/[-_]/)[0];
      const preferredVoice = prefs.aiVoiceName && prefs.aiVoiceName.toLowerCase().startsWith(`${shortLang}-`)
        ? prefs.aiVoiceName
        : undefined;

      // Split into <= 2000-char chunks at sentence boundaries so long pages read completely.
      const slice = text.slice(charOffset);
      const chunks: Array<{ text: string; startChar: number; endChar: number }> = [];
      let cursor = 0;
      while (cursor < slice.length) {
        let end = Math.min(slice.length, cursor + 2000);
        if (end < slice.length) {
          const lastBreak = Math.max(
            slice.lastIndexOf(". ", end),
            slice.lastIndexOf("। ", end),
            slice.lastIndexOf("\n", end),
          );
          if (lastBreak > cursor + 400) end = lastBreak + 1;
        }
        const chunkText = slice.slice(cursor, end).trim();
        if (chunkText) {
          chunks.push({ text: chunkText, startChar: charOffset + cursor, endChar: charOffset + end });
        }
        cursor = end;
      }

      const fetchChunkUrl = async (chunkText: string) => {
        const norm = chunkText.replace(/\s+/g, " ").trim();
        const cacheKey = `${lang}::${preferredVoice || "auto"}::${norm}`;
        const cached = ttsUrlCacheRef.current.get(cacheKey);
        if (cached) return cached;
        const res = await backendApi.media.synthesizeTts(norm, { lang, voice: preferredVoice });
        if (res.url) {
          ttsUrlCacheRef.current.set(cacheKey, res.url);
          return res.url;
        }
        if (res.audioBase64) {
          return `data:${res.mimeType || "audio/mpeg"};base64,${res.audioBase64}`;
        }
        return "";
      };

      let lastWordIdx: number | null = null;
      const playChunkAt = async (cIdx: number) => {
        if (utterIdRef.current !== utterId) return;
        if (cIdx >= chunks.length) {
          const wasStopped = stopRequestedRef.current;
          setState("idle");
          onWordIndex?.(null);
          if (!wasStopped) onDone?.();
          return;
        }
        const chunk = chunks[cIdx];
        try {
          const audioSrc = await fetchChunkUrl(chunk.text);
          if (utterIdRef.current !== utterId) return;
          if (!audioSrc) {
            runBrowserSpeech();
            return;
          }
          // Prefetch next chunk in background.
          if (cIdx + 1 < chunks.length) {
            fetchChunkUrl(chunks[cIdx + 1].text).catch(() => undefined);
          }

          const startTokIdx = tokens.findIndex((t) => t.end > chunk.startChar);
          const endTokIdx = tokens.reduce((acc, t, idx) => (t.start < chunk.endChar ? idx : acc), Math.max(0, startTokIdx));
          const span = Math.max(1, endTokIdx - Math.max(0, startTokIdx) + 1);

          const audio = aiAudioRef.current || new Audio();
          aiAudioRef.current = audio;
          audio.src = audioSrc;
          audio.playbackRate = prefs.rate;

          audio.ontimeupdate = () => {
            if (utterIdRef.current !== utterId || !audio.duration || !Number.isFinite(audio.duration)) return;
            const ratio = Math.min(1, Math.max(0, audio.currentTime / audio.duration));
            const wordIndex = Math.max(0, startTokIdx) + Math.min(span - 1, Math.floor(ratio * span));
            if (wordIndex !== lastWordIdx) {
              lastWordIdx = wordIndex;
              onWordIndex?.(wordIndex);
              if (autoScroll && wordIndex % 6 === 0) {
                window.requestAnimationFrame(() => {
                  document.querySelector(`[data-w="${wordIndex}"]`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
                });
              }
            }
          };

          audio.onended = () => {
            if (utterIdRef.current !== utterId) return;
            playChunkAt(cIdx + 1);
          };

          audio.onerror = () => {
            if (utterIdRef.current !== utterId) return;
            runBrowserSpeech();
          };

          await audio.play();
          if (utterIdRef.current !== utterId) {
            audio.pause();
            audio.removeAttribute("src");
          }
        } catch {
          if (utterIdRef.current === utterId) {
            runBrowserSpeech();
          }
        }
      };

      playChunkAt(0);
      return;
    }

    runBrowserSpeech();
  }, [autoScroll, lang, onDone, onWordIndex, pickVoice, prefs.aiVoiceEnabled, prefs.aiVoiceName, prefs.pitch, prefs.rate, speechLang, stopAiAudio, supported, text, tokens]);

  const start = useCallback(() => startFrom(0), [startFrom]);

  /** Public: jump to word index */
  const seekTo = useCallback((wordIdx: number) => {
    const t = tokens[wordIdx];
    if (!t) return;
    startFrom(t.start);
  }, [startFrom, tokens]);

  // Expose seek through a custom event so non-React code (renderer) can trigger it
  useEffect(() => {
    const handler = (e: Event) => {
      const idx = (e as CustomEvent<number>).detail;
      if (typeof idx === "number") seekTo(idx);
    };
    window.addEventListener("karaoke:seek", handler as EventListener);
    return () => window.removeEventListener("karaoke:seek", handler as EventListener);
  }, [seekTo]);

  const togglePause = useCallback(() => {
    if (activeEngineRef.current === "ai" && aiAudioRef.current) {
      if (state === "playing") {
        aiAudioRef.current.pause();
        setState("paused");
      } else if (state === "paused") {
        aiAudioRef.current.play().catch(() => undefined);
        setState("playing");
      }
      return;
    }
    if (!supported) return;
    if (state === "playing") { window.speechSynthesis.pause(); setState("paused"); }
    else if (state === "paused") { window.speechSynthesis.resume(); setState("playing"); }
  }, [state, supported]);

  const stop = useCallback(() => {
    stopRequestedRef.current = true;
    utterIdRef.current += 1;
    stopAiAudio();
    if (supported) window.speechSynthesis.cancel();
    utterRef.current = null;
    setState("idle");
    onWordIndex?.(null);
  }, [onWordIndex, stopAiAudio, supported]);

  const toggleRead = useCallback(() => {
    if (state === "idle") start();
    else stop();
  }, [start, state, stop]);

  useImperativeHandle(ref, () => ({
    toggleRead,
    togglePause,
    pause: () => {
      if (!supported || state !== "playing") return;
      window.speechSynthesis.pause();
      setState("paused");
    },
    resume: () => {
      if (!supported || state !== "paused") return;
      window.speechSynthesis.resume();
      setState("playing");
    },
  }), [state, supported, togglePause, toggleRead]);

  if (!supported) {
    return (
      <div className="text-xs text-muted-foreground flex items-center gap-1">
        <Headphones className="h-3.5 w-3.5" /> Read mode not supported in this browser
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      {state === "idle" ? (
        <Button variant="neon" size="sm" onClick={start} disabled={!text.trim()} title="Read aloud (click any word to jump)" className="px-2 sm:px-3">
          <Volume2 className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Read</span>
        </Button>
      ) : (
        <>
          <Button variant="neon" size="sm" onClick={togglePause}>
            {state === "playing" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={stop}><Square className="h-4 w-4" /></Button>
        </>
      )}
      <VoiceSettingsPopover align="end" compact />

    </div>
  );
});

/** Helper: dispatch a seek to a global karaoke instance */
export function karaokeSeek(wordIdx: number) {
  window.dispatchEvent(new CustomEvent("karaoke:seek", { detail: wordIdx }));
}
