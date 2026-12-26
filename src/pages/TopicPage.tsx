import { type ComponentProps, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { backendApi } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";
import { useIsAdmin } from "@/hooks/useAdmin";
import { useProgress, type Topic } from "@/hooks/useTopics";
import { useCourseBySlug } from "@/hooks/useCourses";
import { Visualization } from "@/components/Visualization";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { KaraokeReadMode, karaokeSeek, type KaraokeReadModeHandle } from "@/components/KaraokeReadMode";
import { LessonPYQButton } from "@/components/LessonPYQButton";
import { BlockRenderer, blockToText, countWords } from "@/components/BlockRenderer";
import { paginate, pageBalanceStats, pageReadable } from "@/lib/lessonPaging";
import { Mindmap } from "@/components/Mindmap";
import { LessonTerrainBackground } from "@/components/LessonTerrainBackground";
import { ThreeParticleBackground } from "@/components/ThreeParticleBackground";
import ThreePageBackground from "@/components/ThreePageBackground";
import { PlayModeThreeBackground } from "@/components/PlayModeThreeBackground";
import { BackgroundMusicControl } from "@/components/BackgroundMusicControl";
import { SphericalLoader } from "@/components/SphericalLoader";
import { ArrowLeft, ArrowRight, Atom, Bird, Bookmark, Brain, ChevronsRight, Clock, Dna, Edit3, Feather, Flame, Info, Languages, Loader2, Lock, Minus, MonitorOff, MonitorPlay, MousePointer2, Orbit, Plane, Play, Plus, RotateCcw, Search, SearchCheck, Settings, Settings2, Shapes, Shuffle, Sparkles, Volume2, VolumeX, Waves } from "lucide-react";
import { AuthGateModal } from "@/components/AuthGateModal";
import { PlayMode } from "@/components/PlayMode";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { LESSON_LANGUAGES, languageByCode, normalizeTranslations } from "@/lib/lessonLanguages";
import { useCourseSettings, type LessonVisualStyle } from "@/lib/appSettings";
import { useVoicePrefs } from "@/lib/voicePrefs";
import { playLessonSound } from "@/lib/lessonExperience";
import { saveLessonReadingProgress } from "@/lib/readingProgress";

type MindmapData = ComponentProps<typeof Mindmap>["data"];
type TopicWithMindmap = Topic & { mindmap?: MindmapData };

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function ToolButton({
  label,
  children,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button aria-label={label} title={label} {...props}>{children}</Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export default function TopicPage() {
  const { courseSlug, slug } = useParams();
  const nav = useNavigate();
  const { user, accessStatus, trialDaysLeft, hasAccess, signOut } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { course } = useCourseBySlug(courseSlug);
  const [courseSettings, setCourseSettingsValue] = useCourseSettings(course?.id);
  const { progress, markViewed } = useProgress();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [neighbors, setNeighbors] = useState<{ prev?: Topic; next?: Topic }>({});
  const [generating, setGenerating] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [pageTurnDirection, setPageTurnDirection] = useState<"next" | "prev">("next");
  const [activeWord, setActiveWord] = useState<number | null>(null);
  const [genMindmap, setGenMindmap] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("en");
  const [generatingLanguage, setGeneratingLanguage] = useState(false);
  const [bookmarking, setBookmarking] = useState(false);
  const [readerZoom, setReaderZoom] = useState(100);
  const [autoAdvanceRead, setAutoAdvanceRead] = useState(false);
  const [autoScrollRead, setAutoScrollRead] = useState(true);
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [guestLimitSeconds, setGuestLimitSeconds] = useState<number>(120);
  const [guestSeconds, setGuestSeconds] = useState(() => {
    if (typeof window === "undefined") return 0;
    return Number(localStorage.getItem("ignouprep.guest.readSeconds") || "0");
  });
  const [guestLocked, setGuestLocked] = useState(false);
  const [playOpen, setPlayOpen] = useState(false);
  const [readState, setReadState] = useState<"idle" | "playing" | "paused">("idle");
  const [voicePrefs, setVoicePrefs] = useVoicePrefs();
  const [randomBgIdx, setRandomBgIdx] = useState(0);
  const readerRef = useRef<KaraokeReadModeHandle | null>(null);
  const mouseStrokeRef = useRef({ x: 0, y: 0, count: 0, lastAt: 0, dragging: false });

  // Resume from URL hash: #p=2&w=14
  useEffect(() => {
    const h = window.location.hash;
    const m = h.match(/p=(\d+)/);
    if (m) setPageIdx(Math.max(0, parseInt(m[1], 10) - 1));
  }, [slug]);

  useEffect(() => {
    if (!slug || !course?.id) return;
    setTopic(null);
    setNeighbors({});
    (async () => {
      const { data: all } = await backendApi.from("topics").select("*").eq("course_id", course.id).order("unit").order("order_index");
      const list = (all as unknown as Topic[]) ?? [];
      const idx = list.findIndex(t => t.slug === slug);
      if (idx >= 0) {
        setTopic(list[idx]);
        setNeighbors({ prev: list[idx - 1], next: list[idx + 1] });
        setPageIdx(0);
      }
    })();
  }, [slug, course?.id]);

  // markViewed is intentionally keyed to identity changes, not every progress refresh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    backendApi.auth.getGuestLimit()
      .then((res) => {
        if (typeof res?.guestReadLimitSeconds === "number") {
          setGuestLimitSeconds(res.guestReadLimitSeconds);
        }
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => { if (topic && user) markViewed(topic.id); }, [topic?.id, user?.id]);
  useEffect(() => {
    if (user || !topic) {
      setGuestLocked(false);
      return;
    }
    if (guestLimitSeconds <= 0 || guestSeconds >= guestLimitSeconds) {
      setGuestLocked(true);
      return;
    }
    setGuestLocked(false);
    const timer = window.setInterval(() => {
      setGuestSeconds((prev) => {
        const next = prev + 1;
        try { localStorage.setItem("ignouprep.guest.readSeconds", String(next)); } catch { /* ignore */ }
        if (next >= guestLimitSeconds) {
          setGuestLocked(true);
          window.clearInterval(timer);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [user, topic?.id, guestLimitSeconds, guestSeconds >= guestLimitSeconds]);

  const translations = useMemo(() => normalizeTranslations(topic?.translations), [topic?.translations]);
  const activeTranslation = useMemo(
    () => translations.find((translation) => translation.languageCode === selectedLanguage) || null,
    [selectedLanguage, translations],
  );
  const displayTopic = activeTranslation ? {
    title: activeTranslation.title,
    summary: activeTranslation.summary,
    content: activeTranslation.content,
    quiz: activeTranslation.quiz?.length ? activeTranslation.quiz : topic?.quiz || [],
    dir: activeTranslation.dir || languageByCode(selectedLanguage).dir || "ltr",
  } : {
    title: topic?.title || "",
    summary: topic?.summary || "",
    content: topic?.content || [],
    quiz: topic?.quiz || [],
    dir: "ltr" as const,
  };
  const pages = useMemo(() => paginate(displayTopic.content || []), [displayTopic.content]);
  const currentPage = pages[pageIdx];
  const pageText = useMemo(() => currentPage ? pageReadable(currentPage.blocks) : "", [currentPage]);

  // Reset active word on page change
  useEffect(() => { setActiveWord(null); }, [pageIdx]);
  useEffect(() => { setPageIdx(0); }, [selectedLanguage]);
  useEffect(() => {
    if (pages.length && pageIdx > pages.length - 1) setPageIdx(pages.length - 1);
  }, [pageIdx, pages.length]);
  useEffect(() => {
    if (!topic?.id || !pages.length || !(displayTopic.content || []).length) return;
    saveLessonReadingProgress(topic.id, pageIdx, pages.length);
  }, [topic?.id, pageIdx, pages.length, displayTopic.content]);

  const linkPrefix = `/course/${courseSlug}`;
  const goPreviousPage = useCallback(() => {
    if (pageIdx > 0) {
      playLessonSound("page", courseSettings.lessonSoundsEnabled);
      setPageTurnDirection("prev");
      setPageIdx((p) => p - 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (neighbors.prev) nav(`${linkPrefix}/topic/${neighbors.prev.slug}`);
  }, [courseSettings.lessonSoundsEnabled, linkPrefix, nav, neighbors.prev, pageIdx]);
  const goNextPage = useCallback(() => {
    if (pageIdx < pages.length - 1) {
      playLessonSound("page", courseSettings.lessonSoundsEnabled);
      setPageTurnDirection("next");
      setPageIdx((p) => p + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (neighbors.next) nav(`${linkPrefix}/topic/${neighbors.next.slug}`);
  }, [courseSettings.lessonSoundsEnabled, linkPrefix, nav, neighbors.next, pageIdx, pages.length]);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return Boolean(element?.closest("input, textarea, select, [contenteditable='true']"));
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        setAutoScrollRead((value) => {
          const next = !value;
          toast.info(`Auto scroll ${next ? "on" : "off"}`);
          return next;
        });
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "i") {
        event.preventDefault();
        readerRef.current?.toggleRead();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goNextPage();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPreviousPage();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNextPage, goPreviousPage]);

  const lessonGraphicsOn = courseSettings.threeDEnabled && courseSettings.lessonGraphicsEnabled;
  const TOPIC_RANDOM_PRESETS: Array<Exclude<LessonVisualStyle, "random">> = [
    "ocean", "birds", "aeroplane", "butterfly", "molecules", "explosion", "dna", "shapeshift", "orbit", "particles", "terrain",
  ];
  useEffect(() => {
    if (!lessonGraphicsOn || courseSettings.lessonVisualStyle !== "random") return;
    const id = window.setInterval(() => {
      setRandomBgIdx((prev) => (prev + 1) % TOPIC_RANDOM_PRESETS.length);
    }, 20000);
    return () => window.clearInterval(id);
  }, [lessonGraphicsOn, courseSettings.lessonVisualStyle]);

  if (!topic) return <SphericalLoader className="container py-20" label="Loading lesson" />;

  if (user && !hasAccess) {
    return (
      <div className="container max-w-lg py-20 text-center">
        <div className="glass rounded-2xl p-8 space-y-4">
          <Lock className="h-10 w-10 mx-auto text-destructive" />
          <h1 className="font-display text-2xl font-bold">
            {accessStatus === "blocked" ? "Access Restricted" : "7-Day Free Trial Ended"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {accessStatus === "blocked"
              ? "Your account access has been paused by the administrator."
              : "Your 7-day free trial has ended. Please ask the administrator to approve your account or open your approval link."}
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Button asChild variant="outline"><Link to={`/course/${courseSlug}`}>Back to course</Link></Button>
            <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </div>
      </div>
    );
  }
  const p = progress[topic.id];

  const generateExtraQuiz = async () => {
    if (!isAdmin) return;
    setGenerating(true);
    try {
      const { data, error } = await backendApi.functions.invoke("generate-quiz", {
        body: { title: topic.title, summary: topic.summary, content: topic.content },
      });
      if (error) throw error;
      if (data?.questions?.length) {
        const fresh = data.questions.slice(0, 10);
        const hadQuiz = Boolean(topic.quiz?.length);
        await backendApi.from("topics").update({ quiz: fresh }).eq("id", topic.id);
        setTopic({ ...topic, quiz: fresh });
        toast.success(
          hadQuiz
            ? `Replaced old MCQs with ${fresh.length} fresh question${fresh.length === 1 ? "" : "s"}`
            : `Created ${fresh.length} MCQ question${fresh.length === 1 ? "" : "s"}`
        );
      }
    } catch (e: unknown) { toast.error(errorMessage(e, "AI generation failed")); }
    finally { setGenerating(false); }
  };

  const generateMindmap = async () => {
    if (!isAdmin) return;
    setGenMindmap(true);
    try {
      const { data, error } = await backendApi.functions.invoke("generate-mindmap", { body: { topicId: topic.id, courseId: course?.id } });
      if (error) throw error;
      if (data?.removed) {
        setTopic({ ...topic, mindmap: null } as TopicWithMindmap);
        throw new Error(data.error || "Invalid mind map was discarded");
      }
      if (data?.error) throw new Error(data.error);
      setTopic({ ...topic, mindmap: data.mindmap } as TopicWithMindmap);
      toast.success("Mind map generated");
    } catch (e: unknown) { toast.error(errorMessage(e, "Failed")); }
    finally { setGenMindmap(false); }
  };

  const generateLanguageVersion = async () => {
    if (!isAdmin || !topic || selectedLanguage === "en") return;
    const language = languageByCode(selectedLanguage);
    setGeneratingLanguage(true);
    try {
      const { data, error } = await backendApi.functions.invoke("translate-lesson", {
        body: {
          topicId: topic.id,
          languageCode: language.code,
          languageName: language.label,
          dir: language.dir || "ltr",
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setTopic({
        ...topic,
        translations: data.translations || [...translations.filter((item) => item.languageCode !== language.code), data.translation],
      });
      toast.success(`${language.label} lesson version generated`);
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Translation failed"));
    } finally {
      setGeneratingLanguage(false);
    }
  };

  const addBookmark = async () => {
    if (!user) { toast.info("Sign in to bookmark"); return; }
    if (!topic || !course) return;
    setBookmarking(true);
    try {
      const label = window.prompt("Bookmark label (optional):", `${topic.title} — page ${pageIdx + 1}`) || null;
      const { error } = await backendApi.from("bookmarks").insert({
        user_id: user.id,
        topic_id: topic.id,
        course_id: course.id,
        page_index: pageIdx,
        word_index: activeWord ?? 0,
        label,
      });
      if (error) throw error;
      toast.success("Bookmarked");
    } catch (e: unknown) { toast.error(errorMessage(e, "Bookmark failed")); }
    finally { setBookmarking(false); }
  };

  const saveFlowchartCode = async (block: any, code: string) => {
    if (!topic) return;
    if (activeTranslation) {
      const nextContent = activeTranslation.content.map((item) => item === block || (item?.type === "flowchart" && item?.code === block?.code && item?.title === block?.title) ? { ...item, code } : item);
      const nextTranslations = translations.map((translation) =>
        translation.languageCode === activeTranslation.languageCode ? { ...translation, content: nextContent } : translation
      );
      await backendApi.from("topics").update({ translations: nextTranslations } as any).eq("id", topic.id);
      setTopic({ ...topic, translations: nextTranslations } as any);
      return;
    }

    const nextContent = (topic.content || []).map((item) => item === block || (item?.type === "flowchart" && item?.code === block?.code && item?.title === block?.title) ? { ...item, code } : item);
    await backendApi.from("topics").update({ content: nextContent } as any).eq("id", topic.id);
    setTopic({ ...topic, content: nextContent });
  };

  const repairFlowchart = async (block: any, mermaidError: string) => {
    if (!isAdmin || !topic) return;
    try {
      const { data, error } = await backendApi.functions.invoke("repair-mermaid", {
        body: {
          code: block?.code,
          title: block?.title,
          error: mermaidError,
          lessonTitle: displayTopic.title || topic.title,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      await saveFlowchartCode(block, data.code);
      toast.success("Graph repaired");
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Graph repair failed"));
    }
  };

  const manualFixFlowchart = async (block: any) => {
    if (!isAdmin) return;
    const nextCode = window.prompt("Paste valid Mermaid flowchart syntax:", block?.code || "graph TD\n  A[Start] --> B[End]");
    if (nextCode === null) return;
    if (!nextCode.trim()) {
      toast.error("Mermaid code cannot be empty");
      return;
    }
    try {
      await saveFlowchartCode(block, nextCode.trim());
      toast.success("Graph updated");
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Graph update failed"));
    }
  };

  const canGoPrevious = pageIdx > 0 || Boolean(neighbors.prev);
  const canGoNext = pageIdx < pages.length - 1 || Boolean(neighbors.next);
  const detectPageBalance = () => {
    const stats = pageBalanceStats(pages);
    if (stats.pages <= 1) {
      toast.info("Single page lesson; no balancing needed");
      return;
    }
    const balanced = stats.spread <= 120;
    const message = `${balanced ? "Pages look balanced" : "Balanced split applied"}: ${stats.pages} pages, ${stats.min}-${stats.max} words each`;
    if (balanced) toast.success(message);
    else toast.info(message);
  };

  const isInteractiveTarget = (target: EventTarget | null) => {
    const element = target as HTMLElement | null;
    return Boolean(element?.closest("button, a, input, textarea, select, [role='button'], [contenteditable='true']"));
  };

  const toggleReaderPause = () => readerRef.current?.togglePause();

  const handleReaderDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (isInteractiveTarget(event.target)) return;
    toggleReaderPause();
  };

  const handleReaderMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (isInteractiveTarget(event.target)) return;
    mouseStrokeRef.current = { x: event.clientX, y: event.clientY, count: mouseStrokeRef.current.count, lastAt: mouseStrokeRef.current.lastAt, dragging: true };
  };

  const handleReaderMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const stroke = mouseStrokeRef.current;
    if (!stroke.dragging || isInteractiveTarget(event.target)) return;
    const dx = event.clientX - stroke.x;
    const dy = event.clientY - stroke.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 90) return;
    const now = Date.now();
    stroke.count = now - stroke.lastAt < 900 ? stroke.count + 1 : 1;
    stroke.lastAt = now;
    stroke.x = event.clientX;
    stroke.y = event.clientY;
    if (stroke.count >= 2) {
      stroke.count = 0;
      toggleReaderPause();
    }
  };

  const handleReaderMouseUp = () => {
    mouseStrokeRef.current.dragging = false;
  };

  const updateCourseExperience = (patch: Partial<typeof courseSettings>) => {
    const next = { ...courseSettings, ...patch };
    setCourseSettingsValue(next);
    playLessonSound("tap", next.lessonSoundsEnabled);
  };

  const effectiveVisualStyle: Exclude<LessonVisualStyle, "random"> =
    courseSettings.lessonVisualStyle === "random"
      ? TOPIC_RANDOM_PRESETS[randomBgIdx % TOPIC_RANDOM_PRESETS.length]
      : courseSettings.lessonVisualStyle;
  const bgPaused = readState === "paused";

  const lessonBackground = !lessonGraphicsOn ? null : (
    effectiveVisualStyle === "ocean" ||
    effectiveVisualStyle === "birds" ||
    effectiveVisualStyle === "aeroplane" ||
    effectiveVisualStyle === "butterfly" ||
    effectiveVisualStyle === "molecules" ||
    effectiveVisualStyle === "explosion" ||
    effectiveVisualStyle === "dna" ||
    effectiveVisualStyle === "shapeshift" ? <PlayModeThreeBackground preset={effectiveVisualStyle} paused={bgPaused} className="fixed opacity-55" /> :
    effectiveVisualStyle === "particles" ? <ThreeParticleBackground paused={bgPaused} className="fixed opacity-45" /> :
    effectiveVisualStyle === "orbit" ? <ThreePageBackground paused={bgPaused} className="fixed opacity-60" /> :
    <LessonTerrainBackground paused={bgPaused} className="opacity-35" />
  );

  return (
    <div
      className="container relative max-w-6xl overflow-hidden px-2 py-6 sm:px-4 sm:py-10"
      onDoubleClick={handleReaderDoubleClick}
      onMouseDown={handleReaderMouseDown}
      onMouseMove={handleReaderMouseMove}
      onMouseUp={handleReaderMouseUp}
      onMouseLeave={handleReaderMouseUp}
    >
      {lessonBackground}
      <BackgroundMusicControl headless active={!playOpen && readState !== "paused"} />
      {/* Top distraction-free reading bar */}
      {user && accessStatus === "trial" && !isAdmin && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-primary">
          <span className="flex items-center gap-1.5 font-medium">
            <Clock className="h-3.5 w-3.5" />
            7-Day Free Trial · {trialDaysLeft} day{trialDaysLeft === 1 ? "" : "s"} left
          </span>
          <span className="text-muted-foreground">Full permanent access unlocks once approved by admin.</span>
        </div>
      )}
      {!user && !guestLocked && guestLimitSeconds > 0 && (() => {
        const rem = Math.max(0, guestLimitSeconds - guestSeconds);
        const hrs = Math.floor(rem / 3600);
        const mins = Math.floor((rem % 3600) / 60);
        const secs = rem % 60;
        const label = hrs > 0 ? `${hrs}h ${mins}m` : mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
        return (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
            <span>Free preview · {label} remaining before sign-in prompt</span>
            <button type="button" onClick={() => setGuestLocked(true)} className="font-medium text-primary hover:underline">
              Sign in / 7-day trial
            </button>
          </div>
        );
      })()}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Button asChild variant="ghost" size="sm" className="max-w-[220px] justify-start px-2 text-muted-foreground hover:text-foreground">
            <Link to={linkPrefix} className="min-w-0">
              <ArrowLeft className="h-4 w-4 shrink-0 mr-1.5" />
              <span className="truncate">{course?.title || "Course"}</span>
            </Link>
          </Button>
        </div>

        {/* Outside primary reading controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <KaraokeReadMode ref={readerRef} text={pageText} lang={selectedLanguage} onWordIndex={setActiveWord} autoScroll={autoScrollRead} onDone={autoAdvanceRead ? goNextPage : undefined} onStateChange={setReadState} />

          <ToolButton
            label={lessonGraphicsOn ? "Lesson graphics: On" : "Lesson graphics: Off"}
            variant={lessonGraphicsOn ? "secondary" : "ghost"}
            size="icon"
            onClick={() => updateCourseExperience({ lessonGraphicsEnabled: !courseSettings.lessonGraphicsEnabled })}
          >
            {lessonGraphicsOn ? <MonitorPlay className="h-4 w-4" /> : <MonitorOff className="h-4 w-4" />}
          </ToolButton>

          {course && <LessonPYQButton topicId={topic.id} courseId={course.id} />}

          <ToolButton label="Bookmark this page" variant="ghost" size="icon" onClick={addBookmark} disabled={bookmarking}>
            {bookmarking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bookmark className="h-4 w-4" />}
          </ToolButton>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" title="Zoom" aria-label="Zoom">
                <Search className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-48 p-3">
              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setReaderZoom((z) => Math.max(85, z - 10))}
                  aria-label="Decrease zoom"
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <button
                  type="button"
                  onClick={() => setReaderZoom(100)}
                  className="font-mono text-xs font-medium text-foreground hover:text-primary"
                  title="Reset to 100%"
                >
                  {readerZoom}%
                </button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setReaderZoom((z) => Math.min(130, z + 10))}
                  aria-label="Increase zoom"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {pages.length > 0 && (
            <span className="rounded-md border border-border/70 bg-muted/40 px-2.5 py-1 font-mono text-xs text-foreground">
              Page {pageIdx + 1} / {pages.length}
            </span>
          )}

          <ToolButton
            label="Reading settings"
            variant={toolbarOpen ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setToolbarOpen(true)}
          >
            <Settings className="h-4 w-4" />
          </ToolButton>
        </div>
      </header>

      {/* Reading Settings Dialog */}
      <Dialog open={toolbarOpen} onOpenChange={setToolbarOpen}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-primary" /> Reading Settings
            </DialogTitle>
            <DialogDescription>
              Customize language, playback, scrolling, and lesson tools.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            <div className="rounded-xl border border-border/70 p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Languages className="h-4 w-4 text-primary" /> Lesson Language
              </div>
              <p className="text-xs text-muted-foreground">
                Switch the language used to display and read this lesson.
              </p>
              <div className="flex items-center gap-2">
                <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
                  <SelectTrigger className="h-9 flex-1" aria-label="Lesson language">
                    <SelectValue placeholder="Language" />
                  </SelectTrigger>
                  <SelectContent>
                    {LESSON_LANGUAGES.map((language) => {
                      const ready = language.code === "en" || translations.some((translation) => translation.languageCode === language.code);
                      return (
                        <SelectItem key={language.code} value={language.code}>
                          {language.label} - {language.nativeLabel}{ready ? "" : " - AI"}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                {selectedLanguage !== "en" && !activeTranslation && isAdmin && (
                  <Button variant="outline" size="sm" onClick={generateLanguageVersion} disabled={generatingLanguage}>
                    {generatingLanguage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
                    Generate
                  </Button>
                )}
              </div>
              {selectedLanguage !== "en" && !activeTranslation && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  {languageByCode(selectedLanguage).label} version is not generated yet.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
              <div>
                <div className="text-sm font-medium flex items-center gap-2">
                  <Play className="h-4 w-4 text-primary" /> Play Mode (Cinema)
                </div>
                <p className="text-xs text-muted-foreground">
                  Launch a full-screen slide-by-slide walkthrough with narration.
                </p>
              </div>
              <Button variant="hero" size="sm" onClick={() => { setToolbarOpen(false); setPlayOpen(true); }}>
                Open
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
              <div>
                <div className="text-sm font-medium flex items-center gap-2">
                  <ChevronsRight className="h-4 w-4 text-primary" /> Auto Next After Read
                </div>
                <p className="text-xs text-muted-foreground">
                  Automatically turn to the next page when Read mode finishes.
                </p>
              </div>
              <Switch checked={autoAdvanceRead} onCheckedChange={setAutoAdvanceRead} />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
              <div>
                <div className="text-sm font-medium flex items-center gap-2">
                  {courseSettings.lessonSoundsEnabled ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
                  Sound Effects
                </div>
                <p className="text-xs text-muted-foreground">
                  Play subtle audio cues when interacting with lesson controls.
                </p>
              </div>
              <Switch
                checked={courseSettings.lessonSoundsEnabled}
                onCheckedChange={(checked) => updateCourseExperience({ lessonSoundsEnabled: checked })}
              />
            </div>

            <div className="rounded-xl border border-border/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" /> Word Tracker Sync
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Auto-weights word timing, or shift the highlight backward/forward if it drifts.
                  </p>
                </div>
                <Switch
                  checked={voicePrefs.autoWordSync !== false}
                  onCheckedChange={(checked) => setVoicePrefs({ ...voicePrefs, autoWordSync: checked })}
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs text-muted-foreground">Manual word offset</span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setVoicePrefs({ ...voicePrefs, wordSyncOffset: Math.max(-10, (voicePrefs.wordSyncOffset ?? 0) - 1) })}
                  >
                    <Minus className="h-3 w-3 mr-0.5" /> 1
                  </Button>
                  <span className="min-w-12 text-center font-mono text-xs">
                    {(voicePrefs.wordSyncOffset ?? 0) > 0 ? `+${voicePrefs.wordSyncOffset}` : voicePrefs.wordSyncOffset ?? 0}w
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setVoicePrefs({ ...voicePrefs, wordSyncOffset: Math.min(10, (voicePrefs.wordSyncOffset ?? 0) + 1) })}
                  >
                    <Plus className="h-3 w-3 mr-0.5" /> 1
                  </Button>
                  {(voicePrefs.wordSyncOffset ?? 0) !== 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title="Reset word offset"
                      onClick={() => setVoicePrefs({ ...voicePrefs, wordSyncOffset: 0 })}
                    >
                      <RotateCcw className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium flex items-center gap-2">
                  {lessonGraphicsOn ? <MonitorPlay className="h-4 w-4 text-primary" /> : <MonitorOff className="h-4 w-4 text-muted-foreground" />}
                  Background Graphic
                </div>
                <Switch
                  checked={courseSettings.lessonGraphicsEnabled}
                  onCheckedChange={(checked) => updateCourseExperience({ lessonGraphicsEnabled: checked })}
                />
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
                  const active = courseSettings.lessonVisualStyle === option.value && lessonGraphicsOn;
                  return (
                    <Button
                      key={option.value}
                      type="button"
                      size="sm"
                      variant={active ? "hero" : "outline"}
                      className="h-auto flex-col gap-1 px-1 py-1.5 text-[10px]"
                      onClick={() => updateCourseExperience({ threeDEnabled: true, lessonGraphicsEnabled: true, lessonVisualStyle: option.value })}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {option.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-border/70 p-3">
              <BackgroundMusicControl inline />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
              <div>
                <div className="text-sm font-medium flex items-center gap-2">
                  <MousePointer2 className="h-4 w-4 text-primary" /> Auto Scroll
                </div>
                <p className="text-xs text-muted-foreground">
                  Keep the currently spoken sentence centered in view (Ctrl+O).
                </p>
              </div>
              <Switch checked={autoScrollRead} onCheckedChange={setAutoScrollRead} />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
              <div>
                <div className="text-sm font-medium flex items-center gap-2">
                  <SearchCheck className="h-4 w-4 text-primary" /> Page Balance Check
                </div>
                <p className="text-xs text-muted-foreground">
                  Inspect how evenly text is distributed across pages.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={detectPageBalance}>
                Check
              </Button>
            </div>

            {isAdmin && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
                <div>
                  <div className="text-sm font-medium flex items-center gap-2">
                    <Edit3 className="h-4 w-4 text-primary" /> Edit Lesson
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Modify lesson blocks, visualizations, or quizzes.
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link to={`${linkPrefix}/topic/${topic.slug}/edit`}>Edit</Link>
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <div className="hidden">
        <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
          <SelectTrigger className="w-full sm:w-56" aria-label="Lesson language">
            <SelectValue placeholder="Lesson language" />
          </SelectTrigger>
          <SelectContent>
            {LESSON_LANGUAGES.map((language) => {
              const ready = language.code === "en" || translations.some((translation) => translation.languageCode === language.code);
              return (
                <SelectItem key={language.code} value={language.code}>
                  {language.label} · {language.nativeLabel}{ready ? "" : " · AI"}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        {selectedLanguage !== "en" && !activeTranslation && (
          <div className="flex flex-1 flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{languageByCode(selectedLanguage).label} version is not generated yet.</span>
            {isAdmin && (
              <Button variant="neon" size="sm" onClick={generateLanguageVersion} disabled={generatingLanguage}>
                {generatingLanguage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
                Generate version
              </Button>
            )}
          </div>
        )}
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} dir={displayTopic.dir}>
        <div className="text-xs font-mono text-primary tracking-widest mb-2">UNIT {topic.unit} · LESSON {topic.order_index}</div>
        <div className="flex max-w-5xl items-start gap-2">
          <h1 className="font-display text-2xl font-bold leading-tight sm:text-3xl md:text-5xl">{displayTopic.title}</h1>
          {displayTopic.summary && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-1 h-8 w-8 flex-none rounded-full text-muted-foreground hover:text-primary sm:mt-2 md:mt-3"
                  aria-label="Lesson description"
                  title="Lesson description"
                >
                  <Info className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" side="bottom" className="w-[min(28rem,calc(100vw-2rem))] text-sm leading-6 text-muted-foreground">
                {displayTopic.summary}
              </PopoverContent>
            </Popover>
          )}
        </div>
      </motion.div>

      <div className="my-5 sm:my-8"><Visualization kind={topic.visualization} /></div>

      {pages.length > 0 && (
        <>
          <Button
            variant="ghost"
            size="icon"
            disabled={!canGoPrevious}
            onClick={goPreviousPage}
            aria-label={pageIdx > 0 ? "Previous page" : "Previous lesson"}
            className="fixed left-1 top-1/2 z-40 h-11 w-11 -translate-y-1/2 rounded-full border border-border/70 bg-background/85 text-foreground shadow-lg shadow-black/10 backdrop-blur-md transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary disabled:pointer-events-none disabled:opacity-25 sm:left-5 sm:h-14 sm:w-14 sm:bg-background/90 sm:shadow-xl"
          >
            <ArrowLeft className="h-6 w-6" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={!canGoNext}
            onClick={goNextPage}
            aria-label={pageIdx < pages.length - 1 ? "Next page" : "Next lesson"}
            className="fixed right-1 top-1/2 z-40 h-11 w-11 -translate-y-1/2 rounded-full border border-border/70 bg-background/85 text-foreground shadow-lg shadow-black/10 backdrop-blur-md transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary disabled:pointer-events-none disabled:opacity-25 sm:right-5 sm:h-14 sm:w-14 sm:bg-background/90 sm:shadow-xl"
          >
            <ArrowRight className="h-6 w-6" />
          </Button>
        </>
      )}

      {/* Render current page with karaoke offsets */}
      <div style={{ fontSize: `${readerZoom}%` }} dir={displayTopic.dir}>
        <motion.div
          key={pageIdx}
          initial={{ opacity: 0, x: pageTurnDirection === "next" ? 18 : -18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="space-y-5"
        >
          {currentPage && (() => {
            let off = 0;
            return currentPage.blocks.map((b: unknown, i: number) => {
              const wo = off;
              off += countWords(blockToText(b));
              return (
                <BlockRenderer
                  key={i}
                  block={b}
                  wordOffset={wo}
                  activeWordIndex={activeWord}
                  onWordClick={(idx) => karaokeSeek(idx)}
                  isAdmin={isAdmin}
                  onRepairFlowchart={repairFlowchart}
                  onManualFixFlowchart={manualFixFlowchart}
                />
              );
            });
          })()}
        </motion.div>
      </div>

      {/* Mindmap (only on last page) */}
      {pageIdx === pages.length - 1 && (
        <div className="mt-10 glass rounded-2xl p-6">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="font-display font-bold text-xl flex items-center gap-2"><Brain className="h-5 w-5 text-primary" /> Lesson Mind Map</div>
            {isAdmin && (
              <Button variant="neon" size="sm" onClick={generateMindmap} disabled={genMindmap}>
                {genMindmap ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
                {(topic as TopicWithMindmap).mindmap ? "Regenerate" : "Generate"} mind map
              </Button>
            )}
          </div>
          {(topic as TopicWithMindmap).mindmap ? <Mindmap data={(topic as TopicWithMindmap).mindmap} fitView /> : (
            <p className="text-sm text-muted-foreground">No mind map yet{isAdmin ? " — click generate." : "."}</p>
          )}
        </div>
      )}

      {(displayTopic.quiz.length > 0 || isAdmin) && pageIdx === pages.length - 1 && (
        <div className="mt-6 glass rounded-2xl p-6 flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="font-display font-bold text-xl flex items-center gap-2"><Brain className="h-5 w-5 text-primary" /> Test yourself</div>
            {displayTopic.quiz.length > 0 ? (
              <div className="text-sm text-muted-foreground">{displayTopic.quiz.length} questions · pass with 70%+ {p?.passed && <span className="text-success">· Passed at {p.best_quiz_score}%</span>}</div>
            ) : (
              <div className="text-sm text-muted-foreground">No MCQs yet for this lesson — create questions with AI or in the editor.</div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <Button variant="neon" size="sm" onClick={generateExtraQuiz} disabled={generating}>
                <Sparkles className="h-4 w-4 mr-1" /> {generating ? "Generating..." : displayTopic.quiz.length > 0 ? "AI: regenerate MCQs" : "AI: create MCQs"}
              </Button>
            )}
            {displayTopic.quiz.length > 0 ? (
              <Button variant="hero" size="lg" onClick={() => nav(`${linkPrefix}/topic/${topic.slug}/quiz`)}>
                Start quiz <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            ) : isAdmin ? (
              <Button asChild variant="outline" size="sm">
                <Link to={`/admin/topic/${topic.id}`}>Edit MCQs</Link>
              </Button>
            ) : null}
          </div>
        </div>
      )}



      {/* Elegant Previous / Next Lesson Navigation */}
      <nav aria-label="Lesson navigation" className="mt-10 grid gap-3 border-t border-border/70 pt-6 sm:grid-cols-2">
        {neighbors.prev ? (
          <button
            type="button"
            onClick={() => nav(`${linkPrefix}/topic/${neighbors.prev!.slug}`)}
            className="group flex items-center gap-3 rounded-2xl border border-border/70 bg-card/80 p-4 text-left transition hover:border-primary/40 hover:bg-primary/5"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition group-hover:bg-primary/10 group-hover:text-primary">
              <ArrowLeft className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">Previous lesson</div>
              <div className="truncate font-medium text-sm text-foreground group-hover:text-primary">{neighbors.prev.title}</div>
            </div>
          </button>
        ) : (
          <div className="flex items-center rounded-2xl border border-dashed border-border/50 p-4 text-xs text-muted-foreground">
            Start of course
          </div>
        )}

        {neighbors.next ? (
          <button
            type="button"
            onClick={() => nav(`${linkPrefix}/topic/${neighbors.next!.slug}`)}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/80 p-4 text-right transition hover:border-primary/40 hover:bg-primary/5 sm:flex-row-reverse"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition group-hover:bg-primary/10 group-hover:text-primary">
              <ArrowRight className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">Next lesson</div>
              <div className="truncate font-medium text-sm text-foreground group-hover:text-primary">{neighbors.next.title}</div>
            </div>
          </button>
        ) : (
          <div className="flex items-center justify-end rounded-2xl border border-dashed border-border/50 p-4 text-xs text-muted-foreground">
            End of course
          </div>
        )}
      </nav>

      <PlayMode
        open={playOpen}
        onClose={() => setPlayOpen(false)}
        title={displayTopic.title}
        subtitle={displayTopic.summary}
        slides={pages.map((p: any) => ({ blocks: p?.blocks ?? p }))}
        lang={selectedLanguage}
        initialIndex={pageIdx}
      />

      {!user && (
        <AuthGateModal
          open={guestLocked}
          locked={true}
          redirectTo={`${linkPrefix}/topic/${topic.slug}`}
        />
      )}
    </div>
  );
}
