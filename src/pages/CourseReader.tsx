import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Atom, AudioLines, Bird, BookOpen, Dna, FastForward, Feather, FileText, Flame, Gauge, Languages, ListTree, Maximize2, Minimize2, MonitorOff, MonitorPlay, Orbit, Pause, PenTool, Plane, Play, Rewind, RotateCcw, Settings2, Shapes, Share2, Shuffle, SkipBack, SkipForward, Sparkles, Square, Waves } from "lucide-react";
import { toast } from "sonner";
import { backendApi } from "@/integrations/api/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCourseBySlug } from "@/hooks/useCourses";
import { useTopics, type Topic } from "@/hooks/useTopics";
import { useIsAdmin } from "@/hooks/useAdmin";
import { LessonPresentationSlide } from "@/components/LessonPresentationSlide";
import { flattenMindmapCards } from "@/components/Mindmap";
import { ProReaderView } from "@/components/ProReaderView";
import { WhiteboardView, formatTableRowSpeech, type WhiteboardItem } from "@/components/WhiteboardView";
import { blockToText } from "@/components/BlockRenderer";
import { SphericalLoader } from "@/components/SphericalLoader";
import { LessonTerrainBackground } from "@/components/LessonTerrainBackground";
import { ThreeParticleBackground } from "@/components/ThreeParticleBackground";
import ThreePageBackground from "@/components/ThreePageBackground";
import { PlayModeThreeBackground } from "@/components/PlayModeThreeBackground";
import { VoiceSettingsPopover } from "@/components/VoiceSettingsPopover";
import { BackgroundMusicControl } from "@/components/BackgroundMusicControl";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { SoundControl } from "@/components/SoundControl";
import { playLessonSound } from "@/lib/lessonExperience";
import { AI_NEURAL_VOICES, useVoicePrefs, useSpeechVoices, pickVoice } from "@/lib/voicePrefs";
import { useCourseSettings, type LessonVisualStyle, type ProTransitionId, type ProTransitionMode } from "@/lib/appSettings";
import { hasPresentation, type PresentationSlide } from "@/lib/lessonPresentation";
import { languageByCode, normalizeTranslations } from "@/lib/lessonLanguages";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type TopicWithMindmap = Topic;
type SpeechState = "idle" | "playing" | "paused";
const ALL_PRO_TRANSITIONS: Array<{ id: ProTransitionId; label: string }> = [
  { id: "typewriter", label: "Typewriter" },
  { id: "slide-left", label: "From Left" },
  { id: "slide-right", label: "From Right" },
  { id: "scale-pop", label: "Scale Pop" },
];
const RANDOM_THREE_PRESETS: Array<Exclude<LessonVisualStyle, "random">> = [
  "ocean",
  "birds",
  "aeroplane",
  "butterfly",
  "molecules",
  "explosion",
  "dna",
  "shapeshift",
  "orbit",
  "particles",
  "terrain",
];
const READER_VOICE_KEY = "signal-reader-voice";

function lessonText(topic: TopicWithMindmap) {
  const body = (topic.content || []).map((block) => blockToText(block)).filter(Boolean).join(" ");
  return [topic.title, topic.summary, body]
    .filter(Boolean)
    .map((part) => String(part).replace(/\s+/g, " ").trim().replace(/[.。]+$/g, ""))
    .filter(Boolean)
    .join(". ")
    .trim();
}

function useSlideEntries(courseId?: string) {
  const storageKey = courseId ? `course-reader-entries:${courseId}` : "";
  const [entries, setEntries] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!storageKey) return;
    try {
      setEntries(JSON.parse(localStorage.getItem(storageKey) || "{}"));
    } catch {
      setEntries({});
    }
  }, [storageKey]);

  const updateEntry = useCallback((slideId: string, value: string) => {
    setEntries((current) => {
      const next = { ...current, [slideId]: value };
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota/privacy mode failures; the note still works for this session.
        }
      }
      return next;
    });
  }, [storageKey]);

  return { entries, updateEntry };
}

function elaborateCardFromTopic(
  card: { key: string; label: string; info: string; depth: number },
  topic?: TopicWithMindmap,
): { text: string; matchedKeys: Set<number> } {
  const base = card.info ? `${card.label}: ${card.info}` : card.label;
  const blocks = Array.isArray(topic?.content) ? (topic!.content as any[]) : [];
  const matchedKeys = new Set<number>();
  if (!blocks.length) return { text: base, matchedKeys };

  if (card.depth === 0) {
    const summary = String(topic?.summary || "").trim();
    const firstText = blocks.find((b) => b?.type === "text" && typeof b.value === "string")?.value || "";
    const firstSentences = String(firstText).split(/(?<=[.!?])\s+/).slice(0, 2).join(" ").trim();
    const combined = [card.label, summary || card.info, firstSentences && firstSentences !== summary ? firstSentences : ""]
      .filter(Boolean)
      .join(". ");
    return { text: combined, matchedKeys };
  }

  const stopWords = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "are", "was", "were", "have", "has"]);
  const keywords = `${card.label} ${card.info}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const candidates: Array<{ blockIdx: number; text: string; score: number; isHighlight: boolean }> = [];
  blocks.forEach((block, blockIdx) => {
    if (!block || typeof block !== "object") return;
    let raw = "";
    if (block.type === "text" || block.type === "highlight") raw = String(block.value || "").trim();
    else if (block.type === "list") raw = [block.title, ...(Array.isArray(block.items) ? block.items : [])].filter(Boolean).join(". ");
    else if (block.type === "timeline" && Array.isArray(block.items)) {
      raw = block.items.map((it: any) => [it?.label, it?.desc].filter(Boolean).join(": ")).join(". ");
    }
    if (!raw) return;

    if (block.type === "highlight") {
      const lower = raw.toLowerCase();
      let score = 0.5;
      for (const kw of keywords) {
        if (lower.includes(kw)) score += 1.5;
      }
      if (score >= 1.5) candidates.push({ blockIdx, text: raw, score, isHighlight: true });
      return;
    }

    const sentences = raw.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 20);
    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (lower.includes(kw)) score += 1;
      }
      if (score >= 1) candidates.push({ blockIdx, text: sentence, score, isHighlight: false });
    }
  });

  if (!candidates.length) return { text: base, matchedKeys };
  candidates.sort((a, b) => b.score - a.score);
  const picked: string[] = [];
  for (const c of candidates) {
    if (picked.includes(c.text)) continue;
    picked.push(c.text);
    matchedKeys.add(c.blockIdx);
    // Keep full highlight blocks intact; cap non-highlight elaboration to 3 complete sentences.
    if (!c.isHighlight && picked.length >= 3) break;
  }
  return { text: `${card.label}: ${picked.join(" ")}`, matchedKeys };
}

function collectRemainingKeyPoints(topic: TopicWithMindmap | undefined, coveredBlockIndices: Set<number>): string[] {
  const blocks = Array.isArray(topic?.content) ? (topic!.content as any[]) : [];
  const remaining: string[] = [];
  blocks.forEach((block, idx) => {
    if (!block || typeof block !== "object" || coveredBlockIndices.has(idx)) return;
    if (block.type === "highlight" && typeof block.value === "string" && block.value.trim()) {
      remaining.push(block.value.trim());
    }
  });
  return remaining;
}

function formatDuration(totalSeconds: number) {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec ? `${mins}m ${remSec}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

function countWordsInText(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export default function CourseReader() {
  const { courseSlug } = useParams();
  const { course, loading: courseLoading } = useCourseBySlug(courseSlug);
  const { topics, loading: topicsLoading } = useTopics(course?.id);
  const { isAdmin } = useIsAdmin();
  const [courseSettings, setCourseSettingsValue] = useCourseSettings(course?.id);
  const rootRef = useRef<HTMLDivElement>(null);
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  const readTokenRef = useRef(0);
  const voices = useSpeechVoices();
  const [prefs, setPrefs] = useVoicePrefs();
  const aiVoiceEnabled = prefs.aiVoiceEnabled !== false;
  const aiVoiceName = prefs.aiVoiceName || "en-US-AriaNeural";
  const [slideIndex, setSlideIndex] = useState(0);
  const [activeItem, setActiveItem] = useState(-1);
  const [slideSequence, setSlideSequence] = useState(0);
  const [autoSlide, setAutoSlide] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [speechState, setSpeechState] = useState<SpeechState>("idle");
  const [pendingRead, setPendingRead] = useState(false);
  const [slidesOpen, setSlidesOpen] = useState(false);
  const [contentOpen, setContentOpen] = useState(false);
  const [proMode, setProMode] = useState(false);
  const [whiteboardMode, setWhiteboardMode] = useState(false);
  const [highlightsMode, setHighlightsMode] = useState(false);
  const [mcqCountdown, setMcqCountdown] = useState<number | null>(null);
  const [mcqRevealedIndices, setMcqRevealedIndices] = useState<Record<number, boolean>>({});
  const [mcqUserGuesses, setMcqUserGuesses] = useState<Record<number, number>>({});
  const mcqIntervalRef = useRef<number | null>(null);
  const mcqUserGuessesRef = useRef<Record<number, number>>({});
  const [selectedLang, setSelectedLang] = useState("en");
  const [activeMindmapKey, setActiveMindmapKey] = useState<string | null>(null);
  const [activeLineText, setActiveLineText] = useState("");
  const [activeLineKey, setActiveLineKey] = useState<string | number>(0);
  const [activeRichBlock, setActiveRichBlock] = useState<any>(null);
  const [activeForceKeyPoint, setActiveForceKeyPoint] = useState(false);
  const [activeProMindmap, setActiveProMindmap] = useState<any>(null);
  const [typedWordCount, setTypedWordCount] = useState(0);
  const [typedCharCount, setTypedCharCount] = useState(0);
  const [hoverTrack, setHoverTrack] = useState<{ pct: number; label: string; timeSec: number } | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);
  const stepTimerRef = useRef<number | null>(null);
  const wordTimerRef = useRef<number | null>(null);
  const charTimerRef = useRef<number | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsUrlCacheRef = useRef<Map<string, string>>(new Map());
  const ttsInFlightRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const lastKeystrokeAtRef = useRef(0);
  const lastWordTickRef = useRef(-1);
  const currentSpokenRef = useRef<{
    fullText: string;
    wordIdx: number;
    onDone?: () => void;
    onWordChar?: (charIndex: number) => void;
    voiceOverride?: string;
  }>({ fullText: "", wordIdx: 0 });
  const resumeBookmarkRef = useRef<{
    slideId: string;
    modeKey: string;
    entryIdx: number;
    sentenceIdx: number;
    wordIdx: number;
  } | null>(null);
  const { entries, updateEntry } = useSlideEntries(course?.id);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
  }, []);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [revealControls]);

  const slides = useMemo<PresentationSlide[]>(
    () => topics.flatMap((topic) => {
      if (hasPresentation(topic.presentation)) return topic.presentation.slides;
      if (topic.mindmap) {
        return [{
          id: `${topic.id}-mindmap`,
          topicId: topic.id,
          topicSlug: topic.slug,
          eyebrow: `Unit ${topic.unit} / Lesson ${(topic.order_index ?? 0) + 1}`,
          title: topic.title,
          layout: "visual" as const,
          bullets: [],
          mindmap: topic.mindmap,
          narration: lessonText(topic),
        }];
      }
      const hasBlocks = Array.isArray(topic.content) && topic.content.length > 0;
      if (!hasBlocks && !topic.summary?.trim()) return [];
      return [{
        id: `${topic.id}-content`,
        topicId: topic.id,
        topicSlug: topic.slug,
        eyebrow: `Unit ${topic.unit} / Lesson ${(topic.order_index ?? 0) + 1}`,
        title: topic.title,
        layout: "summary" as const,
        bullets: topic.summary ? [topic.summary] : [],
        narration: lessonText(topic),
      }];
    }),
    [topics],
  );

  const availableLanguages = useMemo(() => {
    const map = new Map<string, { code: string; label: string; nativeLabel: string }>();
    map.set("en", { code: "en", label: "English", nativeLabel: "English" });
    topics.forEach((t) => {
      normalizeTranslations((t as any).translations).forEach((tr) => {
        if (!map.has(tr.languageCode)) {
          const meta = languageByCode(tr.languageCode);
          map.set(tr.languageCode, { code: tr.languageCode, label: meta.label, nativeLabel: meta.nativeLabel });
        }
      });
    });
    return Array.from(map.values());
  }, [topics]);

  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const rawCurrent = slides[Math.min(slideIndex, Math.max(slides.length - 1, 0))];
  const rawTopic = rawCurrent?.topicId ? topicById.get(rawCurrent.topicId) : undefined;
  const activeTranslation = useMemo(() => {
    if (selectedLang === "en" || !rawTopic) return null;
    return normalizeTranslations((rawTopic as any).translations).find((tr) => tr.languageCode === selectedLang) || null;
  }, [rawTopic, selectedLang]);

  const currentTopic = useMemo(() => {
    if (!rawTopic || !activeTranslation) return rawTopic;
    return {
      ...rawTopic,
      title: activeTranslation.title || rawTopic.title,
      summary: activeTranslation.summary || rawTopic.summary,
      content: activeTranslation.content?.length ? activeTranslation.content : rawTopic.content,
    };
  }, [activeTranslation, rawTopic]);

  const current = useMemo(() => {
    if (!rawCurrent || !activeTranslation) return rawCurrent;
    const translatedNarration = [
      activeTranslation.title,
      activeTranslation.summary,
      ...(Array.isArray(activeTranslation.content) ? activeTranslation.content.map((b) => blockToText(b)).filter(Boolean) : []),
    ]
      .filter(Boolean)
      .join(". ");
    return {
      ...rawCurrent,
      title: activeTranslation.title || rawCurrent.title,
      narration: translatedNarration || rawCurrent.narration,
    };
  }, [activeTranslation, rawCurrent]);

  const effectiveLang = activeTranslation ? selectedLang : "en";
  const activeLangMeta = languageByCode(effectiveLang);
  const effectiveAiVoice = aiVoiceName.toLowerCase().startsWith(`${effectiveLang.toLowerCase()}-`)
    ? aiVoiceName
    : undefined;
  const totalCourseWords = useMemo(() => {
    if (topics.length > 0) {
      return topics.reduce((sum, t) => {
        const blocks = Array.isArray(t.content) ? t.content : [];
        const text = blocks.length
          ? [t.title, t.summary, ...blocks.map((b) => blockToText(b))].filter(Boolean).join(" ")
          : lessonText(t);
        return sum + countWordsInText(text);
      }, 0);
    }
    return slides.reduce((sum, s) => sum + countWordsInText(s.narration || s.title || ""), 0);
  }, [slides, topics]);
  const customEntry = current ? entries[current.id] || "" : "";
  const readText = current ? [customEntry, current.narration].filter(Boolean).join(". ") : "";
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const selectedVoice = useMemo(() => pickVoice(voices, prefs, effectiveLang), [effectiveLang, prefs, voices]);
  const [randomBgIdx, setRandomBgIdx] = useState(0);

  useEffect(() => {
    if (!courseSettings.lessonGraphicsEnabled || courseSettings.lessonVisualStyle !== "random") return;
    const id = window.setInterval(() => {
      setRandomBgIdx((prev) => (prev + 1) % RANDOM_THREE_PRESETS.length);
    }, 20000);
    return () => window.clearInterval(id);
  }, [courseSettings.lessonGraphicsEnabled, courseSettings.lessonVisualStyle]);

  useEffect(() => {
    if (courseSettings.lessonVisualStyle === "random") {
      setRandomBgIdx((prev) => (prev + 1) % RANDOM_THREE_PRESETS.length);
    }
  }, [courseSettings.lessonVisualStyle, slideIndex]);

  const effectiveVisualStyle: Exclude<LessonVisualStyle, "random"> =
    courseSettings.lessonVisualStyle === "random"
      ? RANDOM_THREE_PRESETS[randomBgIdx % RANDOM_THREE_PRESETS.length]
      : courseSettings.lessonVisualStyle;

  const bgPaused = speechState !== "playing";

  const readerBackground = useMemo(() => {
    if (!courseSettings.lessonGraphicsEnabled) return null;
    if (
      effectiveVisualStyle === "molecules" ||
      effectiveVisualStyle === "explosion" ||
      effectiveVisualStyle === "dna" ||
      effectiveVisualStyle === "shapeshift" ||
      effectiveVisualStyle === "ocean" ||
      effectiveVisualStyle === "birds" ||
      effectiveVisualStyle === "aeroplane" ||
      effectiveVisualStyle === "butterfly"
    ) {
      return <PlayModeThreeBackground preset={effectiveVisualStyle} paused={bgPaused} className="fixed opacity-75" />;
    }
    if (effectiveVisualStyle === "particles") return <ThreeParticleBackground paused={bgPaused} className="fixed opacity-55" />;
    if (effectiveVisualStyle === "orbit") return <ThreePageBackground paused={bgPaused} className="fixed opacity-70" />;
    return <LessonTerrainBackground paused={bgPaused} className="fixed opacity-45" />;
  }, [bgPaused, courseSettings.lessonGraphicsEnabled, effectiveVisualStyle]);

  const proTransitionMode: ProTransitionMode = courseSettings.proTransitionMode || "auto";
  const selectedProTransitions: ProTransitionId[] =
    courseSettings.proTransitions && courseSettings.proTransitions.length > 0
      ? courseSettings.proTransitions
      : ["typewriter", "slide-left", "slide-right", "scale-pop"];

  const toggleProTransition = (id: ProTransitionId) => {
    const exists = selectedProTransitions.includes(id);
    if (exists && selectedProTransitions.length === 1) return;
    const next = exists
      ? selectedProTransitions.filter((item) => item !== id)
      : [...selectedProTransitions, id];
    setCourseSettingsValue({ ...courseSettings, proTransitions: next });
  };

  const activeProTransition: ProTransitionId = useMemo(() => {
    const idx = Math.max(0, activeItem) + slideIndex;
    if (proTransitionMode === "auto") {
      return ALL_PRO_TRANSITIONS[idx % ALL_PRO_TRANSITIONS.length].id;
    }
    if (proTransitionMode === "jumble") {
      const pool = selectedProTransitions;
      return pool[(idx * 7 + slideIndex * 3) % pool.length];
    }
    return selectedProTransitions[0] || "typewriter";
  }, [activeItem, proTransitionMode, selectedProTransitions, slideIndex]);

  const proVoiceJumbleEnabled = courseSettings.proVoiceJumbleEnabled === true;
  const selectedProVoices: string[] =
    courseSettings.proVoicePool && courseSettings.proVoicePool.length > 0
      ? courseSettings.proVoicePool
      : ["en-US-AriaNeural", "en-US-GuyNeural"];

  const toggleProVoice = (voiceId: string) => {
    const exists = selectedProVoices.includes(voiceId);
    if (exists && selectedProVoices.length === 1) return;
    const next = exists
      ? selectedProVoices.filter((v) => v !== voiceId)
      : [...selectedProVoices, voiceId];
    setCourseSettingsValue({ ...courseSettings, proVoicePool: next });
  };

  const pickProVoice = useCallback((idx: number): string | undefined => {
    if (!proVoiceJumbleEnabled || selectedProVoices.length === 0) return effectiveAiVoice;
    const langPrefix = `${effectiveLang.toLowerCase()}-`;
    const matching = selectedProVoices.filter((v) => v.toLowerCase().startsWith(langPrefix));
    const pool = matching.length > 0 ? matching : selectedProVoices;
    return pool[(idx * 5 + slideIndex * 3) % pool.length];
  }, [effectiveAiVoice, effectiveLang, proVoiceJumbleEnabled, selectedProVoices, slideIndex]);

  const updateVisualStyle = (lessonVisualStyle: LessonVisualStyle) => {
    setCourseSettingsValue({ ...courseSettings, lessonGraphicsEnabled: true, lessonVisualStyle });
  };




  useEffect(() => {
    if (slideIndex > slides.length - 1) setSlideIndex(Math.max(slides.length - 1, 0));
  }, [slideIndex, slides.length]);

  useEffect(() => {
    const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  const clearTimers = useCallback(() => {
    if (stepTimerRef.current) {
      window.clearTimeout(stepTimerRef.current);
      stepTimerRef.current = null;
    }
    if (wordTimerRef.current) {
      window.clearInterval(wordTimerRef.current);
      wordTimerRef.current = null;
    }
    if (charTimerRef.current) {
      window.clearInterval(charTimerRef.current);
      charTimerRef.current = null;
    }
    if (mcqIntervalRef.current) {
      window.clearInterval(mcqIntervalRef.current);
      mcqIntervalRef.current = null;
    }
    setMcqCountdown(null);
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current.ontimeupdate = null;
      ttsAudioRef.current.pause();
      ttsAudioRef.current.removeAttribute("src");
    }
  }, []);

  const stopReading = useCallback(() => {
    clearTimers();
    readTokenRef.current += 1;
    if (supported) window.speechSynthesis.cancel();
    utterRef.current = null;
    resumeBookmarkRef.current = null;
    setSpeechState("idle");
    setActiveMindmapKey(null);
    setActiveProMindmap(null);
    setTypedWordCount(0);
    setTypedCharCount(0);
  }, [clearTimers, supported]);

  useEffect(() => {
    setSlideIndex(0);
    setPendingRead(false);
    setMcqRevealedIndices({});
    setMcqUserGuesses({});
    mcqUserGuessesRef.current = {};
    stopReading();
  }, [course?.id, stopReading]);

  useEffect(() => {
    setMcqRevealedIndices({});
    setMcqUserGuesses({});
    mcqUserGuessesRef.current = {};
  }, [current?.id]);

  type ProItem = { text: string; richBlock?: any; forceKeyPoint?: boolean; mindmap?: any; mindmapCardKey?: string };

  const slideLines = useMemo<ProItem[]>(() => {
    if (!current) return [];
    const items: ProItem[] = [];
    if (customEntry.trim()) items.push({ text: customEntry.trim() });

    const blocks = Array.isArray(currentTopic?.content) ? (currentTopic!.content as any[]) : [];
    if (blocks.length > 0) {
      if (currentTopic?.title) items.push({ text: currentTopic.title.trim() });
      if (currentTopic?.summary?.trim()) items.push({ text: currentTopic.summary.trim() });

      for (const block of blocks) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "text" || block.type === "highlight") {
          const raw = String(block.value || "").trim();
          if (!raw) continue;
          const sentences = raw.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
          for (const s of sentences) {
            items.push({ text: s, forceKeyPoint: block.type === "highlight" });
          }
        } else if (block.type === "list") {
          if (block.title) items.push({ text: String(block.title).trim() });
          if (Array.isArray(block.items)) {
            for (const it of block.items) {
              const s = String(it || "").trim();
              if (s) items.push({ text: s });
            }
          }
        } else if (block.type === "timeline" && Array.isArray(block.items)) {
          for (const it of block.items) {
            const label = String(it?.label || "").trim();
            const desc = String(it?.desc || "").trim();
            const line = [label, desc].filter(Boolean).join(": ");
            if (line) items.push({ text: line });
          }
        } else if (block.type === "table") {
          const rowSummary = Array.isArray(block.rows)
            ? block.rows.map((r: any[]) => (Array.isArray(r) ? r.filter(Boolean).join(" — ") : "")).filter(Boolean).join(". ")
            : "";
          const text = [block.title || "Table", rowSummary].filter(Boolean).join(": ");
          items.push({ text, richBlock: block });
        } else if (block.type === "chart" || block.type === "flowchart" || block.type === "image" || block.type === "math" || block.type === "code") {
          const caption = String(block.title || block.caption || blockToText(block) || `${block.type} visual`).trim();
          items.push({ text: caption, richBlock: block });
        }
      }
    } else {
      const fallbackItems = (current.steps?.length ? current.steps : current.bullets?.length ? current.bullets : [])
        .map((s) => String(s).trim())
        .filter(Boolean);
      const base = fallbackItems.length
        ? fallbackItems
        : String(current.narration || "")
            .split(/(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean);
      if (current.title && (!base.length || base[0].toLowerCase() !== current.title.trim().toLowerCase())) {
        items.push({ text: current.title.trim() });
      }
      for (const b of base) items.push({ text: b });
    }

    const mm = current.mindmap || (currentTopic as any)?.mindmap;
    if (mm) {
      const cards = flattenMindmapCards(mm as Parameters<typeof flattenMindmapCards>[0]);
      for (const card of cards) {
        items.push({
          text: card.info ? `${card.label}: ${card.info}` : card.label,
          mindmap: mm,
          mindmapCardKey: card.key,
        });
      }
    }
    return items;
  }, [current, currentTopic, customEntry]);

  const whiteboardItems = useMemo<WhiteboardItem[]>(() => {
    if (!current) return [];
    const items: WhiteboardItem[] = [];
    const cleanMd = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1").trim();

    const parseLine = (raw: string, isKeyPoint = false): WhiteboardItem => {
      const trimmed = raw.trim();
      const boldMatch = trimmed.match(/^\*\*(.+?)\*\*[:\s—–-]*(.*)$/);
      if (boldMatch) {
        const heading = boldMatch[1].trim();
        const body = cleanMd(boldMatch[2]);
        return { kind: "point", heading, body, fullText: [heading, body].filter(Boolean).join(": "), isKeyPoint };
      }
      const colonMatch = trimmed.match(/^([A-Za-z0-9][^:]{1,52}):\s+(.+)$/);
      if (colonMatch && !/^https?$/i.test(colonMatch[1].trim())) {
        const heading = cleanMd(colonMatch[1]);
        const body = cleanMd(colonMatch[2]);
        return { kind: "point", heading, body, fullText: `${heading}: ${body}`, isKeyPoint };
      }
      const dashMatch = trimmed.match(/^(.{2,52}?)\s+[—–]\s+(.+)$/);
      if (dashMatch) {
        const heading = cleanMd(dashMatch[1]);
        const body = cleanMd(dashMatch[2]);
        return { kind: "point", heading, body, fullText: `${heading} — ${body}`, isKeyPoint };
      }
      const cleaned = cleanMd(trimmed);
      return { kind: "point", body: cleaned, fullText: cleaned, isKeyPoint };
    };

    const blocks = Array.isArray(currentTopic?.content) ? (currentTopic!.content as any[]) : [];
    if (blocks.length > 0) {
      if (currentTopic?.summary?.trim()) {
        const summaryText = cleanMd(currentTopic.summary);
        items.push({ kind: "point", heading: "Overview", body: summaryText, fullText: `Overview: ${summaryText}` });
      }
      for (const block of blocks) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "highlight") {
          const val = String(block.value || "").trim();
          if (val) items.push(parseLine(val, true));
        } else if (block.type === "text") {
          const val = String(block.value || "").trim();
          if (!val) continue;
          const sentences = val.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
          // Group every 2-3 sentences into a whiteboard node so the full lesson essence is read aloud.
          for (let i = 0; i < sentences.length; i += 3) {
            const chunk = sentences.slice(i, i + 3).join(" ");
            if (chunk) items.push(parseLine(chunk, false));
          }
        } else if (block.type === "list" && Array.isArray(block.items)) {
          const listTitle = String(block.title || "").trim();
          const cleanedBullets = block.items.map((it: any) => cleanMd(String(it || ""))).filter(Boolean);
          for (let i = 0; i < cleanedBullets.length; i += 4) {
            const slice = cleanedBullets.slice(i, i + 4);
            const heading = listTitle ? (i === 0 ? listTitle : `${listTitle} (cont.)`) : undefined;
            const fullText = [heading, slice.join(". ")].filter(Boolean).join(": ");
            items.push({ kind: "list", heading, body: slice.join(". "), fullText, bullets: slice });
          }
        } else if (block.type === "timeline" && Array.isArray(block.items)) {
          for (const it of block.items) {
            const label = cleanMd(String(it?.label || ""));
            const desc = cleanMd(String(it?.desc || ""));
            if (label || desc) {
              items.push({ kind: "point", heading: label || undefined, body: desc, fullText: [label, desc].filter(Boolean).join(": ") });
            }
          }
        } else if (block.type === "table" && Array.isArray(block.rows)) {
          const headers = Array.isArray(block.headers)
            ? block.headers.map((h: any) => cleanMd(String(h || ""))).filter(Boolean)
            : [];
          const rows = block.rows
            .filter((r: any) => Array.isArray(r) && r.length > 0)
            .map((r: any[]) => r.map((c) => cleanMd(String(c || ""))));
          if (rows.length > 0) {
            const tableTitle = cleanMd(String(block.title || headers.join(" vs ") || "Comparison Table"));
            const spokenRows = rows.map((r: string[]) => formatTableRowSpeech(r, headers)).filter(Boolean).join(". ");
            const fullText = [tableTitle, spokenRows].filter(Boolean).join(": ");
            items.push({
              kind: "table",
              heading: tableTitle,
              body: spokenRows,
              fullText,
              tableHeaders: headers.length ? headers : undefined,
              tableRows: rows,
            });
          }
        } else if (block.type === "flowchart" || block.type === "chart" || block.type === "math" || block.type === "code") {
          const caption = cleanMd(String(block.title || block.caption || ""));
          if (caption) items.push({ kind: "point", heading: block.type.toUpperCase(), body: caption, fullText: `${block.type}: ${caption}` });
        }
      }
    }

    if (items.length === 0) {
      const fallback = (current.steps?.length ? current.steps : current.bullets?.length ? current.bullets : [])
        .map((s) => String(s).trim())
        .filter(Boolean);
      const base = fallback.length
        ? fallback
        : String(current.narration || "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
      for (const line of base) items.push(parseLine(line, false));
    }

    if (courseSettings.whiteboardWithMcq !== false && Array.isArray(currentTopic?.quiz) && currentTopic.quiz.length > 0) {
      const validMcqs = currentTopic.quiz
        .slice(0, 10)
        .filter((q) => q?.q && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer));
      validMcqs.forEach((q, qi) => {
        const optSpeech = q.options
          .map((o, oi) => `Option ${String.fromCharCode(65 + oi)}: ${cleanMd(String(o || ""))}`)
          .join(". ");
        const ansIdx = Math.max(0, Math.min(q.options.length - 1, q.answer));
        const ansLetter = String.fromCharCode(65 + ansIdx);
        const ansOpt = cleanMd(String(q.options[ansIdx] || ""));
        const qText = cleanMd(String(q.q || ""));
        items.push({
          kind: "mcq",
          heading: `MCQ ${qi + 1} of ${validMcqs.length}`,
          body: qText,
          fullText: `Question ${qi + 1}: ${qText}. ${optSpeech}`,
          mcqQuestion: qText,
          mcqOptions: q.options.map((o) => cleanMd(String(o || ""))),
          mcqAnswerIndex: ansIdx,
          mcqAnswerText: `Time is up! The correct answer is Option ${ansLetter}: ${ansOpt}.`,
        });
      });
    }

    return items;
  }, [courseSettings.whiteboardWithMcq, current, currentTopic]);

  const whiteboardMcqStats = useMemo(() => {
    let total = 0;
    let completed = 0;
    let score = 0;
    whiteboardItems.forEach((item, idx) => {
      if (item.kind !== "mcq") return;
      total += 1;
      if (mcqRevealedIndices[idx]) {
        completed += 1;
        if (mcqUserGuesses[idx] === item.mcqAnswerIndex) {
          score += 1;
        }
      }
    });
    return { total, completed, score };
  }, [mcqRevealedIndices, mcqUserGuesses, whiteboardItems]);

  const activeLineWords = useMemo(() => countWordsInText(activeLineText), [activeLineText]);
  const proLineWordCounts = useMemo(() => slideLines.map((item) => countWordsInText(item.text)), [slideLines]);
  const totalProWords = useMemo(() => proLineWordCounts.reduce((a, b) => a + b, 0), [proLineWordCounts]);
  const whiteboardWordCounts = useMemo(() => whiteboardItems.map((item) => countWordsInText(item.fullText)), [whiteboardItems]);
  const totalWhiteboardWords = useMemo(() => whiteboardWordCounts.reduce((a, b) => a + b, 0), [whiteboardWordCounts]);
  const readTextWords = useMemo(() => countWordsInText(readText), [readText]);

  const activeMapForCount = current?.mindmap || (highlightsMode ? (currentTopic as any)?.mindmap : null);
  const totalMapCards = useMemo(
    () => (activeMapForCount ? flattenMindmapCards(activeMapForCount as Parameters<typeof flattenMindmapCards>[0]).length : 0),
    [activeMapForCount],
  );

  const { lessonProgress, lessonTotalWords } = useMemo(() => {
    if (whiteboardMode && totalWhiteboardWords > 0) {
      const doneIdx = Math.max(0, activeItem);
      let doneWords = 0;
      for (let i = 0; i < Math.min(doneIdx, whiteboardWordCounts.length); i++) {
        doneWords += whiteboardWordCounts[i];
      }
      if (speechState !== "idle" && activeItem >= 0) {
        doneWords += Math.min(whiteboardWordCounts[activeItem] || 0, typedWordCount);
      }
      const pct = speechState === "idle" && activeItem < 0
        ? 0
        : Math.min(100, Math.max(0, (doneWords / totalWhiteboardWords) * 100));
      return { lessonProgress: pct, lessonTotalWords: totalWhiteboardWords };
    }
    if (proMode && totalProWords > 0) {
      const doneIdx = Math.max(0, activeItem);
      let doneWords = 0;
      for (let i = 0; i < Math.min(doneIdx, proLineWordCounts.length); i++) {
        doneWords += proLineWordCounts[i];
      }
      if (speechState !== "idle" && activeItem >= 0) {
        doneWords += Math.min(proLineWordCounts[activeItem] || 0, typedWordCount);
      }
      const pct = speechState === "idle" && activeItem < 0
        ? 0
        : Math.min(100, Math.max(0, (doneWords / totalProWords) * 100));
      return { lessonProgress: pct, lessonTotalWords: totalProWords };
    }

    if (activeMapForCount && totalMapCards > 0) {
      const idx = Math.max(0, activeItem);
      const frac = activeLineWords > 0 ? Math.min(1, typedWordCount / activeLineWords) : 0;
      const pct = speechState === "idle" && activeItem < 0
        ? 0
        : Math.min(100, Math.max(0, ((idx + frac) / totalMapCards) * 100));
      return { lessonProgress: pct, lessonTotalWords: Math.max(readTextWords, totalMapCards * 18) };
    }

    const total = Math.max(1, readTextWords);
    const pct = speechState === "idle" && typedWordCount === 0
      ? 0
      : Math.min(100, Math.max(0, (typedWordCount / total) * 100));
    return { lessonProgress: pct, lessonTotalWords: total };
  }, [activeItem, activeLineWords, activeMapForCount, proLineWordCounts, proMode, readTextWords, speechState, totalMapCards, totalProWords, totalWhiteboardWords, typedWordCount, whiteboardMode, whiteboardWordCounts]);

  const wordsPerSecond = 2.5 * Math.max(0.5, speed);
  const lessonTotalSec = Math.max(1, Math.round(lessonTotalWords / wordsPerSecond));
  const lessonRemainingSec = Math.max(0, Math.round(lessonTotalSec * (1 - lessonProgress / 100)));
  const overallTotalSec = Math.max(1, Math.round(totalCourseWords / wordsPerSecond));

  useEffect(() => {
    if (!current) {
      setActiveLineText("");
      setActiveRichBlock(null);
      setActiveForceKeyPoint(false);
      return;
    }
    if (!proMode && current.mindmap) {
      const cards = flattenMindmapCards(current.mindmap as Parameters<typeof flattenMindmapCards>[0]);
      if (cards[0]) {
        setActiveLineText(cards[0].info ? `${cards[0].label}: ${cards[0].info}` : cards[0].label);
        setActiveLineKey(`${current.id}-card-0`);
      }
      setActiveRichBlock(null);
      setActiveForceKeyPoint(false);
    } else if (slideLines[0]) {
      setActiveLineText(slideLines[0].text);
      setActiveRichBlock(slideLines[0].richBlock || null);
      setActiveForceKeyPoint(Boolean(slideLines[0].forceKeyPoint));
      setActiveLineKey(`${current.id}-line-0`);
    } else {
      setActiveLineText("");
      setActiveRichBlock(null);
      setActiveForceKeyPoint(false);
    }
    setTypedWordCount(0);
    setTypedCharCount(0);
    setActiveProMindmap(null);
    setActiveMindmapKey(null);
  }, [current, proMode, slideLines]);

  const resolveTtsAudioSrc = useCallback((rawText: string, voiceOverride?: string): Promise<string | null> => {
    if (!aiVoiceEnabled || !rawText.trim()) return Promise.resolve(null);
    if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve(null);
    const targetVoice = voiceOverride ?? effectiveAiVoice;
    const normalizedKey = rawText.replace(/\s+/g, " ").trim().slice(0, 2500);
    if (!normalizedKey) return Promise.resolve(null);
    const cacheKey = `${effectiveLang}::${targetVoice || "auto"}::${normalizedKey}`;
    const cached = ttsUrlCacheRef.current.get(cacheKey);
    if (cached) return Promise.resolve(cached);
    const existing = ttsInFlightRef.current.get(cacheKey);
    if (existing) return existing;

    const promise = backendApi.media
      .synthesizeTts(normalizedKey, { lang: effectiveLang, voice: targetVoice })
      .then((res) => {
        const src = res.url
          ? res.url
          : res.audioBase64
            ? `data:${res.mimeType || "audio/mpeg"};base64,${res.audioBase64}`
            : null;
        if (src) ttsUrlCacheRef.current.set(cacheKey, src);
        return src;
      })
      .catch(() => null)
      .finally(() => {
        ttsInFlightRef.current.delete(cacheKey);
      });
    ttsInFlightRef.current.set(cacheKey, promise);
    return promise;
  }, [aiVoiceEnabled, effectiveAiVoice, effectiveLang]);

  const prefetchTts = useCallback((rawText?: string, voiceOverride?: string) => {
    if (!rawText?.trim()) return;
    void resolveTtsAudioSrc(rawText, voiceOverride);
  }, [resolveTtsAudioSrc]);

  const speakUtteranceWithWordTracking = useCallback((
    text: string,
    token: number,
    onDone: () => void,
    onWordChar?: (charIndex: number) => void,
    wordOffset = 0,
    fullLineText?: string,
    voiceOverride?: string,
  ) => {
    if (!supported || !text.trim()) {
      onDone();
      return;
    }
    if (wordTimerRef.current) {
      window.clearInterval(wordTimerRef.current);
      wordTimerRef.current = null;
    }
    if (charTimerRef.current) {
      window.clearInterval(charTimerRef.current);
      charTimerRef.current = null;
    }
    if (mcqIntervalRef.current) {
      window.clearInterval(mcqIntervalRef.current);
      mcqIntervalRef.current = null;
    }
    setMcqCountdown(null);

    const displayFull = fullLineText ?? text;
    const allWords = displayFull.trim().split(/\s+/).filter(Boolean);
    const words = text.trim().split(/\s+/).filter(Boolean);
    const baseCharOffset = wordOffset > 0
      ? allWords.slice(0, wordOffset).join(" ").length + 1
      : 0;

    currentSpokenRef.current = {
      fullText: displayFull,
      wordIdx: wordOffset,
      onDone,
      onWordChar,
      voiceOverride,
    };

    const runBrowserSpeech = () => {
      if (readTokenRef.current !== token) return;
      if (!supported) {
        onDone();
        return;
      }

      let boundarySeen = false;
      setTypedWordCount(Math.max(1, wordOffset + 1));

      // Smooth fallback timer in case the browser voice does not emit word boundary events.
      const msPerWord = Math.max(150, Math.round(330 / Math.max(speed, 0.5)));
      let fallbackCount = 1;
      wordTimerRef.current = window.setInterval(() => {
        if (readTokenRef.current !== token || boundarySeen) return;
        fallbackCount = Math.min(words.length, fallbackCount + 1);
        const totalWordPos = Math.min(allWords.length, wordOffset + fallbackCount);
        currentSpokenRef.current.wordIdx = Math.max(0, totalWordPos - 1);
        setTypedWordCount((prev) => (prev === totalWordPos ? prev : totalWordPos));
        if (fallbackCount >= words.length && wordTimerRef.current) {
          window.clearInterval(wordTimerRef.current);
          wordTimerRef.current = null;
        }
      }, msPerWord);

      const utter = new SpeechSynthesisUtterance(text);
      if (selectedVoice) {
        utter.voice = selectedVoice;
        utter.lang = selectedVoice.lang;
      }
      utter.rate = speed;
      utter.pitch = 1;

      utter.onboundary = (event) => {
        if (readTokenRef.current !== token || (event.name && event.name !== "word")) return;
        boundarySeen = true;
        const charIndex = (event.charIndex || 0) + baseCharOffset;
        const spokenPrefix = displayFull.slice(0, charIndex).trim();
        const wordCount = spokenPrefix ? spokenPrefix.split(/\s+/).length + 1 : 1;
        const clampedWord = Math.min(allWords.length, Math.max(1, wordCount));
        currentSpokenRef.current.wordIdx = Math.max(0, clampedWord - 1);
        setTypedWordCount((prev) => (prev === clampedWord ? prev : clampedWord));
        onWordChar?.(charIndex);
      };

      utter.onend = () => {
        if (readTokenRef.current !== token) return;
        if (wordTimerRef.current) {
          window.clearInterval(wordTimerRef.current);
          wordTimerRef.current = null;
        }
        setTypedWordCount(allWords.length);
        setTypedCharCount(displayFull.length);
        onDone();
      };

      utter.onerror = () => {
        if (readTokenRef.current !== token) return;
        if (wordTimerRef.current) {
          window.clearInterval(wordTimerRef.current);
          wordTimerRef.current = null;
        }
        setSpeechState("idle");
      };

      utterRef.current = utter;
      window.speechSynthesis.speak(utter);
    };

    if (aiVoiceEnabled && (typeof navigator === "undefined" || navigator.onLine !== false)) {
      const targetVoice = voiceOverride ?? effectiveAiVoice;
      setTypedWordCount(Math.max(1, wordOffset + 1));

      (async () => {
        try {
          const audioSrc = await resolveTtsAudioSrc(text, targetVoice);
          if (readTokenRef.current !== token) return;
          if (!audioSrc) {
            runBrowserSpeech();
            return;
          }

          const audio = ttsAudioRef.current || new Audio();
          ttsAudioRef.current = audio;
          audio.src = audioSrc;
          audio.playbackRate = speed;

          audio.ontimeupdate = () => {
            if (readTokenRef.current !== token || !audio.duration || !Number.isFinite(audio.duration)) return;
            const ratio = Math.min(1, Math.max(0, audio.currentTime / audio.duration));
            const wordPos = wordOffset + Math.max(1, Math.ceil(ratio * words.length));
            const clampedWord = Math.min(allWords.length, wordPos);
            if (clampedWord !== lastWordTickRef.current) {
              lastWordTickRef.current = clampedWord;
              currentSpokenRef.current.wordIdx = Math.max(0, clampedWord - 1);
              setTypedWordCount(clampedWord);
              const charPos = baseCharOffset + Math.max(1, Math.ceil(ratio * text.length));
              onWordChar?.(Math.min(displayFull.length, charPos));
            }
          };

          audio.onended = () => {
            if (readTokenRef.current !== token) return;
            setTypedWordCount(allWords.length);
            setTypedCharCount(displayFull.length);
            onDone();
          };

          audio.onerror = () => {
            if (readTokenRef.current !== token) return;
            runBrowserSpeech();
          };

          await audio.play();
          if (readTokenRef.current !== token) {
            audio.pause();
            audio.removeAttribute("src");
            return;
          }
        } catch {
          if (readTokenRef.current === token) {
            runBrowserSpeech();
          }
        }
      })();
      return;
    }

    runBrowserSpeech();
  }, [aiVoiceEnabled, effectiveAiVoice, effectiveLang, selectedVoice, speed, supported]);

  const skipWords = useCallback((delta: number) => {
    const active = currentSpokenRef.current;
    if (!supported || !active.fullText.trim()) return;
    const allWords = active.fullText.trim().split(/\s+/).filter(Boolean);
    if (!allWords.length) return;

    const nextIdx = active.wordIdx + delta;
    if (courseSettings.lessonSoundsEnabled) {
      playLessonSound("tap", true);
    }

    const token = readTokenRef.current + 1;
    readTokenRef.current = token;
    clearTimers();
    window.speechSynthesis.cancel();

    if (delta > 0 && nextIdx >= allWords.length) {
      setTypedWordCount(allWords.length);
      setTypedCharCount(active.fullText.length);
      active.onDone?.();
      return;
    }

    const clampedIdx = Math.max(0, Math.min(allWords.length - 1, nextIdx));
    const remainingText = allWords.slice(clampedIdx).join(" ");
    setSpeechState("playing");
    speakUtteranceWithWordTracking(
      remainingText,
      token,
      active.onDone || (() => setSpeechState("idle")),
      active.onWordChar,
      clampedIdx,
      active.fullText,
      active.voiceOverride,
    );
  }, [courseSettings.lessonSoundsEnabled, speakUtteranceWithWordTracking, supported]);

  const startReading = useCallback((
    text: string,
    onDone?: () => void,
    resumeFrom?: { slideId: string; modeKey: string; entryIdx: number; sentenceIdx: number; wordIdx: number } | null,
  ) => {
    if (!supported) return;
    clearTimers();
    const token = readTokenRef.current + 1;
    readTokenRef.current = token;
    window.speechSynthesis.cancel();
    setSpeechState("playing");

    const modeKey = whiteboardMode ? "whiteboard" : proMode ? "pro" : highlightsMode ? "highlights" : "standard";
    const validResume = resumeFrom && resumeFrom.slideId === current?.id && resumeFrom.modeKey === modeKey
      ? resumeFrom
      : null;

    // 0. Whiteboard Mode: write main points step by step with drawn arrows and marker cursor.
    if (whiteboardMode && whiteboardItems.length > 0) {
      const readBoardAt = (idx: number, startWordIdx = 0) => {
        if (readTokenRef.current !== token) return;
        if (idx >= whiteboardItems.length) {
          resumeBookmarkRef.current = null;
          setSpeechState("idle");
          setActiveItem(-1);
          onDone?.();
          return;
        }
        const item = whiteboardItems[idx];
        resumeBookmarkRef.current = {
          slideId: current?.id || "",
          modeKey,
          entryIdx: idx,
          sentenceIdx: 0,
          wordIdx: startWordIdx,
        };
        setActiveLineText(item.fullText);
        setActiveLineKey(`${current?.id || "slide"}-wb-${idx}`);
        setActiveItem(idx);
        const words = item.fullText.trim().split(/\s+/).filter(Boolean);
        const clampedStart = Math.max(0, Math.min(words.length - 1, startWordIdx));
        const textToSpeak = clampedStart > 0 ? words.slice(clampedStart).join(" ") : item.fullText;
        const lineVoice = pickProVoice(idx);
        const nextVoice1 = whiteboardItems[idx + 1] ? pickProVoice(idx + 1) : undefined;
        const nextVoice2 = whiteboardItems[idx + 2] ? pickProVoice(idx + 2) : undefined;
        if (whiteboardItems[idx + 1]?.fullText) prefetchTts(whiteboardItems[idx + 1].fullText, nextVoice1);
        if (whiteboardItems[idx + 2]?.fullText) prefetchTts(whiteboardItems[idx + 2].fullText, nextVoice2);
        stepTimerRef.current = window.setTimeout(() => {
          if (readTokenRef.current !== token) return;
          speakUtteranceWithWordTracking(
            textToSpeak,
            token,
            () => {
              if (readTokenRef.current !== token) return;
              if (item.kind === "mcq" && item.mcqAnswerText) {
                prefetchTts(item.mcqAnswerText, lineVoice);
                let remaining = 10;
                setMcqCountdown(remaining);
                mcqIntervalRef.current = window.setInterval(() => {
                  if (readTokenRef.current !== token) {
                    if (mcqIntervalRef.current) {
                      window.clearInterval(mcqIntervalRef.current);
                      mcqIntervalRef.current = null;
                    }
                    return;
                  }
                  remaining -= 1;
                  if (remaining > 0) {
                    setMcqCountdown(remaining);
                    return;
                  }
                  if (mcqIntervalRef.current) {
                    window.clearInterval(mcqIntervalRef.current);
                    mcqIntervalRef.current = null;
                  }
                  setMcqCountdown(null);
                  setMcqRevealedIndices((prev) => ({ ...prev, [idx]: true }));
                  const guessed = mcqUserGuessesRef.current[idx];
                  const isCorrectGuess = guessed !== undefined && guessed === item.mcqAnswerIndex;
                  const answerSpeech =
                    guessed !== undefined
                      ? isCorrectGuess
                        ? `Correct! ${item.mcqAnswerText.replace(/^Time is up!\s*/i, "")}`
                        : `Good try! ${item.mcqAnswerText.replace(/^Time is up!\s*/i, "")}`
                      : item.mcqAnswerText;
                  speakUtteranceWithWordTracking(
                    answerSpeech,
                    token,
                    () => {
                      if (readTokenRef.current !== token) return;
                      stepTimerRef.current = window.setTimeout(() => readBoardAt(idx + 1, 0), 420);
                    },
                    undefined,
                    0,
                    answerSpeech,
                    lineVoice,
                  );
                }, 1000);
                return;
              }
              stepTimerRef.current = window.setTimeout(() => readBoardAt(idx + 1, 0), 340);
            },
            undefined,
            clampedStart,
            item.fullText,
            lineVoice,
          );
        }, idx > 0 ? 420 : 120);
      };
      readBoardAt(validResume?.entryIdx ?? 0, validResume?.wordIdx ?? 0);
      return;
    }

    // 1. Read Like a Pro mode: read the entire lesson's headings, lines, key points, tables & graphs.
    if (proMode && slideLines.length > 0) {
      const readLineAt = (idx: number, startWordIdx = 0) => {
        if (readTokenRef.current !== token) return;
        if (idx >= slideLines.length) {
          resumeBookmarkRef.current = null;
          setSpeechState("idle");
          setActiveItem(-1);
          setActiveRichBlock(null);
          setActiveForceKeyPoint(false);
          onDone?.();
          return;
        }
        const item = slideLines[idx];
        resumeBookmarkRef.current = {
          slideId: current?.id || "",
          modeKey,
          entryIdx: idx,
          sentenceIdx: 0,
          wordIdx: startWordIdx,
        };
        setActiveLineText(item.text);
        setActiveRichBlock(item.richBlock || null);
        setActiveForceKeyPoint(Boolean(item.forceKeyPoint));
        setActiveProMindmap(item.mindmap || null);
        setActiveMindmapKey(item.mindmapCardKey || null);
        setActiveLineKey(`${current?.id || "slide"}-line-${idx}`);
        setActiveItem(idx);
        const startDelay = item.mindmapCardKey ? 320 : 0;
        const words = item.text.trim().split(/\s+/).filter(Boolean);
        const clampedStart = Math.max(0, Math.min(words.length - 1, startWordIdx));
        const textToSpeak = clampedStart > 0 ? words.slice(clampedStart).join(" ") : item.text;
        const lineVoice = pickProVoice(idx);
        const nextVoice1 = slideLines[idx + 1] ? pickProVoice(idx + 1) : undefined;
        const nextVoice2 = slideLines[idx + 2] ? pickProVoice(idx + 2) : undefined;
        if (slideLines[idx + 1]?.text) prefetchTts(slideLines[idx + 1].text, nextVoice1);
        if (slideLines[idx + 2]?.text) prefetchTts(slideLines[idx + 2].text, nextVoice2);
        stepTimerRef.current = window.setTimeout(() => {
          if (readTokenRef.current !== token) return;
          speakUtteranceWithWordTracking(
            textToSpeak,
            token,
            () => {
              if (readTokenRef.current !== token) return;
              if (item.mindmapCardKey) setActiveMindmapKey(null);
              stepTimerRef.current = window.setTimeout(() => readLineAt(idx + 1, 0), item.mindmapCardKey ? 500 : 260);
            },
            undefined,
            clampedStart,
            item.text,
            lineVoice,
          );
        }, startDelay);
      };
      readLineAt(validResume?.entryIdx ?? 0, validResume?.wordIdx ?? 0);
      return;
    }

    // 2. Standard Mindmap slide OR Read Highlights mode: zoom into each card while reading, zoom out between cards.
    const activeMap = current?.mindmap || (highlightsMode ? (currentTopic as any)?.mindmap : null);
    if (activeMap) {
      const cards = flattenMindmapCards(activeMap as Parameters<typeof flattenMindmapCards>[0]);
      if (cards.length > 0) {
        const coveredBlocks = new Set<number>();
        const highlightEntries = cards.map((card, idx) => {
          if (!highlightsMode) {
            return { key: card.key, text: card.info ? `${card.label}: ${card.info}` : card.label, idx };
          }
          const res = elaborateCardFromTopic(card, currentTopic);
          res.matchedKeys.forEach((k) => coveredBlocks.add(k));
          return { key: card.key, text: res.text, idx };
        });

        if (highlightsMode) {
          const extraKeyPoints = collectRemainingKeyPoints(currentTopic, coveredBlocks);
          extraKeyPoints.forEach((kp, kIdx) => {
            highlightEntries.push({
              key: cards[0].key,
              text: `Key Point: ${kp}`,
              idx: cards.length + kIdx,
            });
          });
        }

        const speakSentencesSequentially = (
          sentences: string[],
          sIdx: number,
          entryIdx: number,
          cardKey: string,
          startWordIdx: number,
          onAllSentencesDone: () => void,
        ) => {
          if (readTokenRef.current !== token) return;
          if (sIdx >= sentences.length) {
            onAllSentencesDone();
            return;
          }
          const fullSentence = sentences[sIdx];
          const sWords = fullSentence.trim().split(/\s+/).filter(Boolean);
          const clampedWord = Math.max(0, Math.min(sWords.length - 1, startWordIdx));
          const textToSpeak = clampedWord > 0 ? sWords.slice(clampedWord).join(" ") : fullSentence;
          resumeBookmarkRef.current = {
            slideId: current?.id || "",
            modeKey,
            entryIdx,
            sentenceIdx: sIdx,
            wordIdx: clampedWord,
          };
          setActiveLineText(fullSentence);
          setActiveLineKey(`${current.id}-${cardKey}-s-${sIdx}`);
          speakUtteranceWithWordTracking(
            textToSpeak,
            token,
            () => {
              if (readTokenRef.current !== token) return;
              speakSentencesSequentially(sentences, sIdx + 1, entryIdx, cardKey, 0, onAllSentencesDone);
            },
            undefined,
            clampedWord,
            fullSentence,
          );
        };

        const readEntryAt = (idx: number, startSentenceIdx = 0, startWordIdx = 0) => {
          if (readTokenRef.current !== token) return;
          if (idx >= highlightEntries.length) {
            resumeBookmarkRef.current = null;
            setActiveMindmapKey(null);
            setSpeechState("idle");
            stepTimerRef.current = window.setTimeout(() => {
              if (readTokenRef.current === token) onDone?.();
            }, 500);
            return;
          }
          const entry = highlightEntries[idx];
          const spokenFull = idx === 0 && customEntry.trim() ? `${customEntry.trim()}. ${entry.text}` : entry.text;
          const sentences = spokenFull.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
          const safeSentences = sentences.length ? sentences : [spokenFull];
          const sIdx = Math.min(startSentenceIdx, safeSentences.length - 1);
          setActiveMindmapKey(entry.key);
          setActiveItem(idx);
          setActiveLineText(safeSentences[sIdx]);
          setActiveLineKey(`${current.id}-card-${idx}-s-${sIdx}`);

          // Brief pause so the zoom-in animation settles before speaking.
          stepTimerRef.current = window.setTimeout(() => {
            if (readTokenRef.current !== token) return;
            speakSentencesSequentially(safeSentences, sIdx, idx, `card-${idx}`, startWordIdx, () => {
              if (readTokenRef.current !== token) return;
              // Auto zoom out, then move to next card.
              setActiveMindmapKey(null);
              stepTimerRef.current = window.setTimeout(() => readEntryAt(idx + 1, 0, 0), 550);
            });
          }, 320);
        };
        readEntryAt(validResume?.entryIdx ?? 0, validResume?.sentenceIdx ?? 0, validResume?.wordIdx ?? 0);
        return;
      }
    }

    // 3. Standard slide narration
    if (!text.trim()) {
      setSpeechState("idle");
      return;
    }
    const stdWords = text.trim().split(/\s+/).filter(Boolean);
    const stdStartWord = validResume ? Math.max(0, Math.min(stdWords.length - 1, validResume.wordIdx)) : 0;
    const stdTextToSpeak = stdStartWord > 0 ? stdWords.slice(stdStartWord).join(" ") : text;
    resumeBookmarkRef.current = {
      slideId: current?.id || "",
      modeKey,
      entryIdx: 0,
      sentenceIdx: 0,
      wordIdx: stdStartWord,
    };
    const narratedItems = current?.steps || current?.bullets || [];
    const itemOffsets = narratedItems.map((item) => text.toLowerCase().indexOf(item.toLowerCase()));
    speakUtteranceWithWordTracking(
      stdTextToSpeak,
      token,
      () => {
        resumeBookmarkRef.current = null;
        setSpeechState("idle");
        setActiveItem(-1);
        onDone?.();
      },
      (charIndex) => {
        let nextItem = -1;
        itemOffsets.forEach((offset, index) => {
          if (offset >= 0 && charIndex >= offset) nextItem = index;
        });
        setActiveItem(nextItem);
      },
      stdStartWord,
      text,
    );
  }, [clearTimers, current, currentTopic, customEntry, highlightsMode, proMode, slideLines, speakUtteranceWithWordTracking, supported]);

  const describeTrackAt = useCallback((ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const estTotal = Math.max(1, Math.round(lessonTotalWords / (2.5 * speed)));
    const timeSec = Math.round(clamped * estTotal);

    if (whiteboardMode && whiteboardItems.length > 0 && totalWhiteboardWords > 0) {
      const targetWord = Math.min(totalWhiteboardWords - 1, Math.floor(clamped * totalWhiteboardWords));
      let acc = 0;
      for (let i = 0; i < whiteboardItems.length; i++) {
        const wc = whiteboardWordCounts[i] || 1;
        if (targetWord < acc + wc || i === whiteboardItems.length - 1) {
          const item = whiteboardItems[i];
          const label = item.heading || item.body.slice(0, 38) || `Point ${i + 1}`;
          return { entryIdx: i, wordIdx: Math.max(0, targetWord - acc), label, timeSec, pct: clamped };
        }
        acc += wc;
      }
    }

    if (proMode && slideLines.length > 0 && totalProWords > 0) {
      const targetWord = Math.min(totalProWords - 1, Math.floor(clamped * totalProWords));
      let acc = 0;
      for (let i = 0; i < slideLines.length; i++) {
        const wc = proLineWordCounts[i] || 1;
        if (targetWord < acc + wc || i === slideLines.length - 1) {
          const label = slideLines[i].text.slice(0, 42) + (slideLines[i].text.length > 42 ? "…" : "");
          return { entryIdx: i, wordIdx: Math.max(0, targetWord - acc), label, timeSec, pct: clamped };
        }
        acc += wc;
      }
    }

    const words = readText.trim().split(/\s+/).filter(Boolean);
    const targetWord = words.length ? Math.min(words.length - 1, Math.floor(clamped * words.length)) : 0;
    const snippet = words.slice(targetWord, targetWord + 5).join(" ");
    return {
      entryIdx: 0,
      wordIdx: targetWord,
      label: snippet || current?.title || "Lesson",
      timeSec,
      pct: clamped,
    };
  }, [current?.title, lessonTotalWords, proLineWordCounts, proMode, readText, slideLines, speed, totalProWords, totalWhiteboardWords, whiteboardItems, whiteboardMode, whiteboardWordCounts]);

  const seekToRatio = useCallback((ratio: number) => {
    if (!current || !supported) return;
    const info = describeTrackAt(ratio);
    const modeKey = whiteboardMode ? "whiteboard" : proMode ? "pro" : highlightsMode ? "highlights" : "standard";
    if (courseSettings.lessonSoundsEnabled) {
      playLessonSound("tap", true);
    }

    if (whiteboardMode || proMode) {
      const resumeObj = {
        slideId: current.id,
        modeKey,
        entryIdx: info.entryIdx,
        sentenceIdx: 0,
        wordIdx: info.wordIdx,
      };
      startReading(readText, undefined, resumeObj);
      return;
    }

    const words = readText.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const clampedIdx = Math.max(0, Math.min(words.length - 1, info.wordIdx));
    const token = readTokenRef.current + 1;
    readTokenRef.current = token;
    clearTimers();
    window.speechSynthesis.cancel();
    setSpeechState("playing");
    speakUtteranceWithWordTracking(
      words.slice(clampedIdx).join(" "),
      token,
      () => setSpeechState("idle"),
      undefined,
      clampedIdx,
      readText,
    );
  }, [clearTimers, courseSettings.lessonSoundsEnabled, current, describeTrackAt, highlightsMode, proMode, readText, speakUtteranceWithWordTracking, startReading, supported, whiteboardMode]);

  const skipBySeconds = useCallback((deltaSeconds: number) => {
    if (!supported || !current) return;
    const deltaWords = Math.round(deltaSeconds * 2.5 * speed);

    if (whiteboardMode && whiteboardItems.length > 0 && totalWhiteboardWords > 0) {
      const curItem = Math.max(0, activeItem);
      let globalWord = 0;
      for (let i = 0; i < Math.min(curItem, whiteboardWordCounts.length); i++) {
        globalWord += whiteboardWordCounts[i];
      }
      globalWord += Math.max(0, currentSpokenRef.current.wordIdx);
      const nextGlobal = Math.max(0, Math.min(totalWhiteboardWords - 1, globalWord + deltaWords));
      seekToRatio(nextGlobal / Math.max(1, totalWhiteboardWords));
      return;
    }

    if (proMode && slideLines.length > 0 && totalProWords > 0) {
      const curItem = Math.max(0, activeItem);
      let globalWord = 0;
      for (let i = 0; i < Math.min(curItem, proLineWordCounts.length); i++) {
        globalWord += proLineWordCounts[i];
      }
      globalWord += Math.max(0, currentSpokenRef.current.wordIdx);
      const nextGlobal = Math.max(0, Math.min(totalProWords - 1, globalWord + deltaWords));
      seekToRatio(nextGlobal / Math.max(1, totalProWords));
      return;
    }

    skipWords(deltaWords);
  }, [activeItem, current, proLineWordCounts, proMode, seekToRatio, skipWords, slideLines.length, speed, supported, totalProWords, totalWhiteboardWords, whiteboardItems.length, whiteboardMode, whiteboardWordCounts]);

  const prevTopicIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!current?.topicId) return;
    if (prevTopicIdRef.current && prevTopicIdRef.current !== current.topicId) {
      playLessonSound("whoosh", courseSettings.lessonSoundsEnabled);
    }
    prevTopicIdRef.current = current.topicId;
  }, [current?.topicId, courseSettings.lessonSoundsEnabled]);

  const shareLesson = useCallback(async () => {
    playLessonSound("whoosh", courseSettings.lessonSoundsEnabled);
    const shareUrl = current?.topicSlug && course?.slug
      ? `${window.location.origin}/course/${course.slug}/topic/${current.topicSlug}`
      : window.location.href;
    const shareTitle = current?.title || course?.title || "AI Course Creator";
    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success("Lesson link copied!");
      }
    } catch {
      await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
      toast.success("Lesson link copied!");
    }
  }, [course?.slug, course?.title, courseSettings.lessonSoundsEnabled, current?.title, current?.topicSlug]);

  useEffect(() => {
    if (speechState === "playing" && typedWordCount > 0 && courseSettings.lessonSoundsEnabled) {
      const now = Date.now();
      if (now - lastKeystrokeAtRef.current >= 110) {
        lastKeystrokeAtRef.current = now;
        playLessonSound("keystroke", true);
      }
    }
  }, [typedWordCount, speechState, courseSettings.lessonSoundsEnabled]);

  const goToSlide = useCallback((index: number, read = true) => {
    const next = Math.min(Math.max(index, 0), Math.max(slides.length - 1, 0));
    if (next !== slideIndex && courseSettings.lessonSoundsEnabled) {
      playLessonSound("page", true);
    }
    stopReading();
    setActiveItem(-1);
    setSlideSequence((value) => value + 1);
    setSlideIndex(next);
    setPendingRead(read);
  }, [courseSettings.lessonSoundsEnabled, slideIndex, slides.length, stopReading]);

  useEffect(() => {
    if (!pendingRead || !current) return;
    setPendingRead(false);
    startReading(readText, () => {
      if (autoSlide && slideIndex < slides.length - 1) goToSlide(slideIndex + 1, true);
    });
  }, [autoSlide, current, goToSlide, pendingRead, readText, slideIndex, slides.length, startReading]);

  useEffect(() => () => stopReading(), [stopReading]);

  const playCurrent = useCallback(() => {
    if (!current || !supported) return;
    const resumeFrom = speechState === "paused" ? resumeBookmarkRef.current : null;
    startReading(
      readText,
      () => {
        if (autoSlide && slideIndex < slides.length - 1) goToSlide(slideIndex + 1, true);
      },
      resumeFrom,
    );
  }, [autoSlide, current, goToSlide, readText, slideIndex, slides.length, speechState, startReading, supported]);

  const restartReading = useCallback(() => {
    if (!current || !supported) return;
    resumeBookmarkRef.current = null;
    startReading(
      readText,
      () => {
        if (autoSlide && slideIndex < slides.length - 1) goToSlide(slideIndex + 1, true);
      },
      null,
    );
  }, [autoSlide, current, goToSlide, readText, slideIndex, slides.length, startReading, supported]);

  const pauseReading = useCallback(() => {
    if (!supported) return;
    if (speechState === "playing") {
      if (resumeBookmarkRef.current) {
        resumeBookmarkRef.current.wordIdx = currentSpokenRef.current.wordIdx;
      }
      readTokenRef.current += 1;
      clearTimers();
      window.speechSynthesis.cancel();
      setSpeechState("paused");
    } else if (speechState === "paused") {
      playCurrent();
    }
  }, [clearTimers, playCurrent, speechState, supported]);

  const toggleFullscreen = useCallback(async () => {
    if (!rootRef.current) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await rootRef.current.requestFullscreen();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (slidesOpen || contentOpen) return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goToSlide(slideIndex + 1, true);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToSlide(slideIndex - 1, true);
      } else if (event.key === " ") {
        event.preventDefault();
        if (speechState === "playing") pauseReading();
        else playCurrent();
      } else if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        setSlidesOpen(true);
      } else if (event.key.toLowerCase() === "c") {
        event.preventDefault();
        setContentOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [contentOpen, goToSlide, pauseReading, playCurrent, slideIndex, slidesOpen, speechState]);

  if (courseLoading || topicsLoading) return <SphericalLoader className="container py-20" label="Loading reader" />;
  if (!course) return <div className="container py-20 text-muted-foreground">Course not found.</div>;

  const showChrome = controlsVisible || slidesOpen || contentOpen;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[100] overflow-hidden bg-[#05070a] text-white"
      dir={activeLangMeta.dir || "ltr"}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      onClick={revealControls}
    >
      {readerBackground}
      <div className="pointer-events-none absolute inset-0 bg-black/45" />
      <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] [background-size:48px_48px]" />

      <header
        className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between border-b border-white/10 bg-black/55 px-3 backdrop-blur-xl transition-all duration-500 sm:px-5 ${
          whiteboardMode ? "h-11" : "h-16"
        } ${
          showChrome ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-4 opacity-0"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Button asChild variant="ghost" size="icon" className="text-white/75 hover:bg-white/10 hover:text-white" title="Back to course" aria-label="Back to course">
            <Link to={`/course/${course.slug}`}><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 text-xs text-white/85 hover:bg-white/15 hover:text-white"
            onClick={() => setSlidesOpen(true)}
            title="Content"
            aria-label="Content"
          >
            <ListTree className="h-3.5 w-3.5" />
            <span>Content</span>
          </Button>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white sm:text-base">{course.title}</div>
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-white/45">
              <span className={`h-1.5 w-1.5 rounded-full ${speechState === "playing" ? "animate-pulse bg-cyan-300" : "bg-white/30"}`} />
              {speechState === "playing" ? "Narrating" : speechState === "paused" ? "Narration paused" : "Ready"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !proMode;
              stopReading();
              setHighlightsMode(false);
              setWhiteboardMode(false);
              setProMode(next);
              if (next) setPendingRead(true);
            }}
            className={`h-8 gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
              proMode
                ? "border-cyan-300/60 bg-cyan-300/20 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.28)]"
                : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10 hover:text-white"
            }`}
            title="Toggle Pro Mode (read everything)"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Pro Mode</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !whiteboardMode;
              stopReading();
              setHighlightsMode(false);
              setProMode(false);
              setWhiteboardMode(next);
              if (next) setPendingRead(true);
            }}
            className={`h-8 gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
              whiteboardMode
                ? "border-emerald-300/60 bg-emerald-300/20 text-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.28)]"
                : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10 hover:text-white"
            }`}
            title="Toggle Whiteboard Mode (draw main points & arrows step-by-step)"
          >
            <PenTool className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Whiteboard</span>
          </Button>
          <div className="hidden rounded-md border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs text-white/70 sm:block">
            {slides.length ? `${String(slideIndex + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}` : "00 / 00"}
          </div>

          <BackgroundMusicControl active={speechState === "playing"} triggerClassName="rounded-full border border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white" />
          <SoundControl triggerClassName="h-8 w-8 rounded-full border border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white" />
          <ThemeSwitcher triggerClassName="h-8 w-8 rounded-full border border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white" />

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full border border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white"
                title="Player & video settings"
                aria-label="Player & video settings"
              >
                <Settings2 className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="z-[130] max-h-[82vh] w-80 overflow-y-auto space-y-4 p-4" align="end">
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="text-xs font-semibold text-foreground">
                  {whiteboardMode ? "Whiteboard Settings" : proMode ? "Pro Mode Settings" : highlightsMode ? "Highlights Settings" : "Normal Mode Settings"}
                </span>
                <span className="rounded-full bg-primary/15 px-2 py-0.5 font-mono text-[10px] text-primary">
                  {whiteboardMode ? "Whiteboard" : proMode ? "Pro Mode" : highlightsMode ? "Highlights" : "Normal"}
                </span>
              </div>

              {whiteboardMode && (
                <div className="space-y-3 border-b border-border/50 pb-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Board Surface</Label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["whiteboard", "checkerboard"] as const).map((surf) => (
                        <Button
                          key={surf}
                          type="button"
                          size="sm"
                          variant={(courseSettings.whiteboardSurface || "whiteboard") === surf ? "hero" : "outline"}
                          className="h-7 capitalize text-xs"
                          onClick={() => setCourseSettingsValue({ ...courseSettings, whiteboardSurface: surf })}
                        >
                          {surf}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Board Font</Label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        { id: "handwriting", label: "Handwriting" },
                        { id: "roboto", label: "Roboto" },
                        { id: "times", label: "Times New Roman" },
                        { id: "georgia", label: "Georgia" },
                      ] as const).map((f) => (
                        <Button
                          key={f.id}
                          type="button"
                          size="sm"
                          variant={(courseSettings.whiteboardFont || "handwriting") === f.id ? "hero" : "outline"}
                          className="h-7 text-[11px]"
                          onClick={() => setCourseSettingsValue({ ...courseSettings, whiteboardFont: f.id })}
                        >
                          {f.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Lesson MCQs (10s Guess)</Label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        { val: true, label: "With MCQ" },
                        { val: false, label: "Without MCQ" },
                      ] as const).map((opt) => (
                        <Button
                          key={opt.label}
                          type="button"
                          size="sm"
                          variant={(courseSettings.whiteboardWithMcq !== false) === opt.val ? "neon" : "outline"}
                          className="h-7 text-xs"
                          onClick={() => setCourseSettingsValue({ ...courseSettings, whiteboardWithMcq: opt.val })}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">3D Video Background</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant={courseSettings.lessonGraphicsEnabled ? "neon" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setCourseSettingsValue({ ...courseSettings, lessonGraphicsEnabled: !courseSettings.lessonGraphicsEnabled })}
                  >
                    {courseSettings.lessonGraphicsEnabled ? <MonitorPlay className="mr-1 h-3.5 w-3.5" /> : <MonitorOff className="mr-1 h-3.5 w-3.5" />}
                    {courseSettings.lessonGraphicsEnabled ? "On" : "Off"}
                  </Button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { value: "ocean" as const, label: "Ocean", icon: Waves },
                    { value: "birds" as const, label: "Birds", icon: Bird },
                    { value: "aeroplane" as const, label: "Plane", icon: Plane },
                    { value: "butterfly" as const, label: "Butterfly", icon: Feather },
                    { value: "molecules" as const, label: "Molecules", icon: Atom },
                    { value: "explosion" as const, label: "Explosion", icon: Flame },
                    { value: "dna" as const, label: "DNA", icon: Dna },
                    { value: "shapeshift" as const, label: "Morph", icon: Shapes },
                    { value: "terrain" as const, label: "Terrain", icon: Sparkles },
                    { value: "particles" as const, label: "Particles", icon: Settings2 },
                    { value: "orbit" as const, label: "Orbit", icon: Orbit },
                    { value: "random" as const, label: "Random", icon: Shuffle },
                  ].map((option) => {
                    const Icon = option.icon;
                    const active = courseSettings.lessonVisualStyle === option.value && courseSettings.lessonGraphicsEnabled;
                    return (
                      <Button
                        key={option.value}
                        type="button"
                        size="sm"
                        variant={active ? "hero" : "outline"}
                        className="h-auto flex-col gap-1 px-1 py-2 text-[10px]"
                        onClick={() => updateVisualStyle(option.value)}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {option.label}
                      </Button>
                    );
                  })}
                </div>
              </div>

              {proMode && (
                  <div className="space-y-2 border-t border-border/50 pt-3">
                    <Label className="text-xs font-semibold">Pro Letter Transitions</Label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        { id: "auto", label: "Auto Cycle" },
                        { id: "jumble", label: "Jumble" },
                        { id: "single", label: "Single" },
                      ] as const).map((m) => (
                        <Button
                          key={m.id}
                          type="button"
                          size="sm"
                          variant={proTransitionMode === m.id ? "hero" : "outline"}
                          className="h-7 px-2 text-[11px]"
                          onClick={() => setCourseSettingsValue({ ...courseSettings, proTransitionMode: m.id })}
                        >
                          {m.label}
                        </Button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ALL_PRO_TRANSITIONS.map((item) => {
                        const isPicked = selectedProTransitions.includes(item.id);
                        return (
                          <Button
                            key={item.id}
                            type="button"
                            size="sm"
                            variant={isPicked ? "neon" : "outline"}
                            className="h-7 justify-start px-2 text-[11px]"
                            onClick={() => {
                              if (proTransitionMode === "single") {
                                setCourseSettingsValue({ ...courseSettings, proTransitions: [item.id] });
                              } else {
                                toggleProTransition(item.id);
                              }
                            }}
                          >
                            {item.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
              )}

              {(proMode || whiteboardMode) && (
                  <div className="space-y-2 border-t border-border/50 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-semibold">AI Voice Jumble</Label>
                      <Button
                        type="button"
                        size="sm"
                        variant={proVoiceJumbleEnabled ? "neon" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        disabled={!aiVoiceEnabled}
                        onClick={() => setCourseSettingsValue({ ...courseSettings, proVoiceJumbleEnabled: !proVoiceJumbleEnabled })}
                      >
                        <Shuffle className="mr-1 h-3 w-3" />
                        {proVoiceJumbleEnabled ? "On" : "Off"}
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {AI_NEURAL_VOICES.map((v) => {
                        const picked = selectedProVoices.includes(v.id);
                        const shortLabel = v.label.replace(" — ", " · ").replace("English ", "");
                        return (
                          <Button
                            key={v.id}
                            type="button"
                            size="sm"
                            variant={picked ? "neon" : "outline"}
                            disabled={!aiVoiceEnabled}
                            className="h-7 justify-start truncate px-2 text-[10px]"
                            onClick={() => toggleProVoice(v.id)}
                            title={v.label}
                          >
                            {shortLabel}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
              )}

              <div className="space-y-2 border-t border-border/50 pt-3">
                <Label className="text-xs font-semibold">Audio & Language</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant={aiVoiceEnabled ? "neon" : "outline"}
                    size="sm"
                    onClick={() => {
                      const next = !aiVoiceEnabled;
                      setPrefs({ ...prefs, aiVoiceEnabled: next });
                      toast.success(next ? "AI Neural Voice enabled (S3 cached)" : "Switched to browser voice");
                    }}
                    className="h-8 gap-1.5 px-2.5 text-xs"
                  >
                    <AudioLines className="h-3.5 w-3.5" />
                    {aiVoiceEnabled ? "AI Voice" : "Browser Voice"}
                  </Button>
                  <VoiceSettingsPopover contentClassName="z-[140]" triggerClassName="h-8 w-8 border border-border/60" />
                </div>
                {availableLanguages.length > 1 && (
                  <Select
                    value={selectedLang}
                    onValueChange={(val) => {
                      const wasPlaying = speechState === "playing";
                      stopReading();
                      setSelectedLang(val);
                      if (wasPlaying) setPendingRead(true);
                    }}
                  >
                    <SelectTrigger className="h-8 w-full gap-1.5 text-xs">
                      <Languages className="h-3.5 w-3.5 text-cyan-400" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[140]">
                      {availableLanguages.map((lang) => (
                        <SelectItem key={lang.code} value={lang.code}>
                          {lang.label} - {lang.nativeLabel}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="space-y-2 border-t border-border/50 pt-3">
                <Label className="text-xs font-semibold">Lesson Tools</Label>
                <div className="grid grid-cols-3 gap-1.5">
                  <Button type="button" variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-[10px]" onClick={() => setContentOpen(true)}>
                    <FileText className="h-3.5 w-3.5" />Notes
                  </Button>
                  {current?.topicSlug && (
                    <Button asChild variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-[10px]">
                      <Link to={`/course/${course.slug}/topic/${current.topicSlug}`}><BookOpen className="h-3.5 w-3.5" />Read</Link>
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-[10px]" onClick={shareLesson}>
                    <Share2 className="h-3.5 w-3.5" />Share
                  </Button>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Button variant="ghost" size="icon" className="h-8 w-8 text-white/70 hover:bg-white/10 hover:text-white" onClick={toggleFullscreen} title={isFullscreen ? "Exit fullscreen" : "Fullscreen"} aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      <main
        className={`absolute inset-0 z-10 flex items-center justify-center overflow-hidden ${
          whiteboardMode ? "px-1 pt-12 pb-[60px] sm:px-2" : "px-1 py-2 sm:px-3 sm:py-4 lg:px-4"
        }`}
      >
        {current ? (
          <div
            className={whiteboardMode ? "relative h-full w-full" : "relative w-full max-w-[1580px]"}
            style={whiteboardMode ? undefined : { maxWidth: "min(1580px, calc((100vh - 24px) * 1.92))" }}
          >
            {whiteboardMode ? (
              <WhiteboardView
                title={currentTopic?.title || current.title}
                eyebrow={current.eyebrow}
                items={whiteboardItems}
                activeIndex={activeItem}
                typedWordCount={typedWordCount}
                isPlaying={speechState === "playing"}
                surface={courseSettings.whiteboardSurface || "whiteboard"}
                font={courseSettings.whiteboardFont || "handwriting"}
                mcqCountdown={mcqCountdown}
                mcqRevealedIndices={mcqRevealedIndices}
                mcqUserGuesses={mcqUserGuesses}
                mcqStats={whiteboardMcqStats}
                onSelectMcqOption={(itemIdx, optIdx) => {
                  mcqUserGuessesRef.current = { ...mcqUserGuessesRef.current, [itemIdx]: optIdx };
                  setMcqUserGuesses((prev) => ({ ...prev, [itemIdx]: optIdx }));
                }}
                onToggleSurface={() =>
                  setCourseSettingsValue({
                    ...courseSettings,
                    whiteboardSurface: (courseSettings.whiteboardSurface || "whiteboard") === "whiteboard" ? "checkerboard" : "whiteboard",
                  })
                }
              />
            ) : proMode ? (
              activeProMindmap ? (
                <>
                  <LessonPresentationSlide
                    slide={{ ...current, layout: "visual", mindmap: activeProMindmap }}
                    activeItem={activeItem}
                    sequence={slideSequence}
                    activeMindmapKey={activeMindmapKey}
                  />
                  {activeLineText && (
                    <div className="pointer-events-none absolute inset-x-4 bottom-4 z-30">
                      <ProReaderView
                        slideTitle={currentTopic?.title || current.title}
                        lineText={activeLineText}
                        typedWordCount={typedWordCount}
                        isPlaying={speechState === "playing"}
                        lineKey={activeLineKey}
                        transition={activeProTransition}
                        compact
                      />
                    </div>
                  )}
                </>
              ) : (
                <ProReaderView
                  slide={current}
                  richBlock={activeRichBlock}
                  forceKeyPoint={activeForceKeyPoint}
                  eyebrow={current.eyebrow}
                  slideTitle={currentTopic?.title || current.title}
                  lineText={activeLineText || currentTopic?.title || current.title}
                  typedWordCount={typedWordCount}
                  typedCharCount={typedCharCount}
                  speechSpeed={speed}
                  isPlaying={speechState === "playing"}
                  lineKey={activeLineKey}
                  transition={activeProTransition}
                />
              )
            ) : (
              <>
                <LessonPresentationSlide
                  slide={
                    highlightsMode && (current.mindmap || (currentTopic as any)?.mindmap)
                      ? { ...current, layout: "visual", mindmap: current.mindmap || (currentTopic as any)?.mindmap }
                      : current
                  }
                  activeItem={activeItem}
                  sequence={slideSequence}
                  activeMindmapKey={activeMindmapKey}
                />
                {highlightsMode && activeLineText && (
                  <div className="pointer-events-none absolute inset-x-4 bottom-4 z-30">
                    <ProReaderView
                      slideTitle={currentTopic?.title || current.title}
                      lineText={activeLineText}
                      typedWordCount={typedWordCount}
                      isPlaying={speechState === "playing"}
                      lineKey={activeLineKey}
                      compact
                    />
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid h-full place-items-center px-6 text-center text-white/55">
            No AI-generated lesson presentations are ready for this course.
          </div>
        )}
      </main>

      <footer
        className={`absolute inset-x-0 bottom-0 z-30 border-t border-white/10 bg-black/60 backdrop-blur-xl transition-all duration-500 ${
          whiteboardMode ? "px-2 pb-1.5 pt-1 sm:px-4" : "px-3 pb-3 pt-2 sm:px-6"
        } ${
          showChrome ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        <div className="mx-auto max-w-[1320px]">
          <div className={`flex flex-wrap items-center gap-2 sm:gap-3 ${whiteboardMode ? "mb-1" : "mb-2"}`}>
            <span className="hidden max-w-[32%] truncate text-xs text-white/65 sm:block">{current?.title || "Presentation"}</span>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Lesson playback progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(lessonProgress)}
              className="group relative flex h-4 min-w-[120px] flex-1 cursor-pointer items-center"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                setHoverTrack(describeTrackAt(ratio));
              }}
              onMouseLeave={() => setHoverTrack(null)}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                seekToRatio(ratio);
              }}
            >
              {hoverTrack && (
                <div
                  className="pointer-events-none absolute -top-9 z-40 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/15 bg-slate-950/95 px-2.5 py-1 text-[10px] font-medium text-white shadow-lg"
                  style={{ left: `${Math.min(94, Math.max(6, hoverTrack.pct * 100))}%` }}
                >
                  <span className="text-cyan-300">{hoverTrack.label}</span>
                  <span className="mx-1.5 text-white/40">·</span>
                  <span className="font-mono text-white/80">{formatDuration(hoverTrack.timeSec)}</span>
                </div>
              )}
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15 transition-all group-hover:h-2">
                <div
                  className="absolute inset-y-0 left-0 bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.8)] transition-all duration-150"
                  style={{ width: `${lessonProgress}%` }}
                />
                {hoverTrack && (
                  <div
                    className="absolute inset-y-0 w-0.5 bg-white/80"
                    style={{ left: `${hoverTrack.pct * 100}%` }}
                  />
                )}
              </div>
            </div>
            <span className="font-mono text-[10px] text-white/75">
              {Math.round(lessonProgress)}% · Lesson ~{formatDuration(lessonTotalSec)}
              {speechState !== "idle" ? ` (${formatDuration(lessonRemainingSec)} left)` : ""} · Course ~{formatDuration(overallTotalSec)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="hidden items-center gap-2 lg:flex">
              <button
                type="button"
                onClick={() => setAutoSlide((value) => !value)}
                className={`h-8 rounded-md border px-3 text-[11px] font-medium transition ${autoSlide ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-200" : "border-white/10 bg-white/5 text-white/50"}`}
              >
                Auto advance {autoSlide ? "on" : "off"}
              </button>
              <div className="flex w-36 items-center gap-2 text-white/55">
                <Gauge className="h-3.5 w-3.5 text-cyan-300" />
                <Slider min={0.6} max={1.8} step={0.05} value={[speed]} onValueChange={(value) => setSpeed(value[0])} />
                <span className="w-9 text-right font-mono text-[10px]">{speed.toFixed(1)}x</span>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center gap-1 sm:gap-2 lg:flex-none">
              <Button variant="ghost" size="icon" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={() => goToSlide(slideIndex - 1, true)} disabled={slideIndex <= 0} title="Previous slide" aria-label="Previous slide">
                <SkipBack className="h-5 w-5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 gap-1 rounded-full px-2 text-xs text-white/75 hover:bg-white/10 hover:text-white"
                onClick={() => skipBySeconds(-10)}
                disabled={speechState === "idle"}
                title="Rewind 10 seconds"
                aria-label="Rewind 10 seconds"
              >
                <Rewind className="h-4 w-4" />
                <span className="font-mono text-[10px]">10</span>
              </Button>
              {speechState === "playing" ? (
                <Button size="icon" onClick={pauseReading} className={`${whiteboardMode ? "h-9 w-9" : "h-12 w-12"} rounded-full bg-cyan-300 text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.38)] hover:bg-cyan-200`} title="Pause reading" aria-label="Pause reading"><Pause className={whiteboardMode ? "h-4 w-4" : "h-5 w-5"} /></Button>
              ) : (
                <Button size="icon" onClick={playCurrent} className={`${whiteboardMode ? "h-9 w-9" : "h-12 w-12"} rounded-full bg-cyan-300 text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.38)] hover:bg-cyan-200`} title={speechState === "paused" ? "Resume reading" : "Read slide"} aria-label={speechState === "paused" ? "Resume reading" : "Read slide"}><Play className={`ml-0.5 ${whiteboardMode ? "h-4 w-4" : "h-5 w-5"}`} /></Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-9 gap-1 rounded-full px-2 text-xs text-white/75 hover:bg-white/10 hover:text-white"
                onClick={() => skipBySeconds(10)}
                disabled={speechState === "idle"}
                title="Fast forward 10 seconds"
                aria-label="Fast forward 10 seconds"
              >
                <span className="font-mono text-[10px]">10</span>
                <FastForward className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="text-white/50 hover:bg-white/10 hover:text-white" onClick={restartReading} title="Restart from beginning" aria-label="Restart from beginning"><RotateCcw className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="text-white/50 hover:bg-white/10 hover:text-white" onClick={stopReading} title="Stop reading" aria-label="Stop reading"><Square className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={() => goToSlide(slideIndex + 1, true)} disabled={slideIndex >= slides.length - 1} title="Next slide" aria-label="Next slide">
                <SkipForward className="h-5 w-5" />
              </Button>
              <button
                type="button"
                onClick={() => {
                  const next = !highlightsMode;
                  stopReading();
                  setProMode(false);
                  setWhiteboardMode(false);
                  setHighlightsMode(next);
                  if (next) setPendingRead(true);
                }}
                className={`ml-1 h-9 rounded-full border px-3 text-xs font-medium transition ${
                  highlightsMode
                    ? "border-amber-300/60 bg-amber-300/20 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.28)]"
                    : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10 hover:text-white"
                }`}
                title="Zoom into mind map cards and read elaborated highlights from lesson content"
              >
                Read Highlights
              </button>
            </div>

            <div className="flex min-w-20 items-center justify-end gap-2">
              <span className={`h-2 w-2 rounded-full ${speechState === "playing" ? "animate-pulse bg-cyan-300" : speechState === "paused" ? "bg-amber-300" : "bg-white/25"}`} />
              <span className="hidden text-[10px] uppercase tracking-wider text-white/45 sm:inline">
                {speechState === "playing" ? "Speaking" : speechState === "paused" ? "Paused" : "Ready"}
              </span>
              <span className="font-mono text-xs text-white/70 sm:hidden">{slideIndex + 1}/{slides.length}</span>
            </div>
          </div>
        </div>
      </footer>

      <Sheet open={slidesOpen} onOpenChange={setSlidesOpen}>
        <SheetContent side="left" className="z-[120] w-[88vw] overflow-hidden p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border/70 p-5">
            <SheetTitle>Content</SheetTitle>
            <SheetDescription>{slides.length ? `${slideIndex + 1} of ${slides.length}` : "No content available"}</SheetDescription>
          </SheetHeader>
          <div className="h-[calc(100vh-100px)] overflow-auto p-3">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                onClick={() => {
                  goToSlide(index, true);
                  setSlidesOpen(false);
                }}
                className={`mb-1 w-full rounded-md px-3 py-2 text-left text-sm transition ${index === slideIndex ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                <span className="block truncate font-medium">{slide.title}</span>
                <span className={`block truncate text-[11px] ${index === slideIndex ? "text-primary-foreground/75" : "text-muted-foreground"}`}>{slide.eyebrow}</span>
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={contentOpen} onOpenChange={setContentOpen}>
        <SheetContent side="right" className="z-[120] w-[92vw] overflow-hidden p-0 sm:max-w-xl">
          <SheetHeader className="border-b border-border/70 p-5">
            <SheetTitle>Slide Content</SheetTitle>
            <SheetDescription>{current?.eyebrow || "Generated presentation content"}</SheetDescription>
          </SheetHeader>
          <div className="h-[calc(100vh-104px)] overflow-auto p-5">
            {isAdmin && current && (
              <div className="mb-4 rounded-lg border border-border/70 bg-background/50 p-3">
                <Textarea
                  value={customEntry}
                  onChange={(event) => updateEntry(current.id, event.target.value)}
                  placeholder="Custom slide entry"
                  className="min-h-28 resize-y bg-background/70"
                />
              </div>
            )}
            {current ? (
              <>
                {customEntry && <p className="mb-4 rounded-md border border-primary/30 bg-primary/10 p-3 text-sm leading-7">{customEntry}</p>}
                <p className="whitespace-pre-wrap text-base leading-8 text-foreground/90">{current.narration}</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No slide selected.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
