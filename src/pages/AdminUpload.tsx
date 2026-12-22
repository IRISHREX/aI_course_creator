import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useIsAdmin } from "@/hooks/useAdmin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { backendApi } from "@/integrations/api/client";
import { toast } from "sonner";
import { ArrowLeft, Check, FileText, Loader2, Lock, Settings, Sparkles, Upload, X } from "lucide-react";
import { extractTextFromFile, uint8ArrayToBase64 } from "@/lib/extractText";

const API_URL = (import.meta.env.VITE_API_URL || "https://ai-course-creator-be.onrender.com").replace(/\/$/, "");
const TOKEN_KEY = "ignouprep.auth.token";

type LessonInput = { title: string; summary: string };
type UnitInput = { unit: number; title: string; lessons: LessonInput[] };
type ManualParsed = { title: string; description: string; emojiValue: string; units: UnitInput[] };
type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function readString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function readArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function readLesson(rawLesson: unknown): LessonInput {
  const lesson = asRecord(rawLesson);
  return {
    title: (typeof rawLesson === "string" ? rawLesson : readString(lesson.title)).trim(),
    summary: (typeof rawLesson === "string" ? "" : readString(lesson.summary)).trim(),
  };
}

function normalizeUnits(units: UnitInput[]) {
  const grouped = units.reduce<UnitInput[]>((acc, unit) => {
    const unitNumber = Number(unit.unit) || acc.length + 1;
    const existing = acc.find((item) => item.unit === unitNumber);
    const lessons = unit.lessons.filter((lesson) => lesson.title);
    if (!lessons.length) return acc;
    if (existing) existing.lessons.push(...lessons);
    else acc.push({ unit: unitNumber, title: unit.title || `Unit ${unitNumber}`, lessons });
    return acc;
  }, []);

  return grouped
    .sort((a, b) => a.unit - b.unit)
    .map((unit, index) => ({
      ...unit,
      unit: unit.unit || index + 1,
      title: unit.title || `Unit ${unit.unit || index + 1}`,
    }));
}

async function apiCall(path: string, init: RequestInit = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers || {}),
  };
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(readString(asRecord(data).error) || `API request failed (${res.status})`) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return data;
}

export default function AdminUpload() {
  const { isAdmin, loading } = useIsAdmin();
  const nav = useNavigate();
  const [uploadMode, setUploadMode] = useState<"ai" | "manual">("ai");
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState("📘");
  const [docsUrl, setDocsUrl] = useState("");
  const [rawText, setRawText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [suggestingMeta, setSuggestingMeta] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const [manualTitle, setManualTitle] = useState("");
  const [manualDescription, setManualDescription] = useState("");
  const [manualIndex, setManualIndex] = useState("");
  const [manualJson, setManualJson] = useState("");
  const [manualMode, setManualMode] = useState<"outline" | "json">("outline");
  const [manualBusy, setManualBusy] = useState(false);
  const manualRequestRef = useRef(false);

  if (loading) return <div className="container py-20 text-muted-foreground">Loading…</div>;
  if (!isAdmin) return (
    <div className="container max-w-md py-20 text-center">
      <Lock className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
      <h1 className="font-display text-2xl font-bold">Admins only</h1>
      <p className="text-muted-foreground mt-2">Only administrators can upload courses.</p>
      <Button asChild variant="hero" className="mt-4"><Link to="/courses">Back</Link></Button>
    </div>
  );

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setRawText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFile = async (file: File) => {
    setSelectedFile(file);
    try {
      toast.info(`Reading ${file.name}…`);
      let text = "";
      try {
        text = await extractTextFromFile(file);
      } catch (localErr) {
        if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
          toast.info(`Using AI to read scanned PDF ${file.name}…`);
          const b64 = uint8ArrayToBase64(new Uint8Array(await file.arrayBuffer()));
          const { data, error } = await backendApi.functions.invoke("extract-pdf-text", {
            body: { base64: b64, mimeType: file.type || "application/pdf" },
          });
          if (error) throw error;
          text = String(data?.text || "");
        } else {
          throw localErr;
        }
      }
      if (!text.trim()) throw new Error("No text extracted");
      setRawText(text);
      toast.success(`Extracted ${text.length.toLocaleString()} characters from ${file.name}`);

      setSuggestingMeta(true);
      try {
        const { data: meta } = await backendApi.functions.invoke("suggest-course-meta", {
          body: { text, fileName: file.name },
        });
        if (meta?.title) {
          setTitle((prev) => prev.trim() ? prev : meta.title);
          setManualTitle((prev) => prev.trim() ? prev : meta.title);
        }
        if (meta?.emoji) {
          setEmoji(meta.emoji);
        }
      } catch {
        // Best-effort title/emoji suggestion; ignore if AI key isn't configured yet.
      } finally {
        setSuggestingMeta(false);
      }
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not read file"));
    }
  };

  const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || `course-${Date.now()}`;

  const parseManualIndex = (text: string) => {
    const units: Array<{ unit: number; title: string; lessons: Array<{ title: string; summary: string }> }> = [];
    let currentUnit = { unit: 1, title: "Unit 1", lessons: [] as Array<{ title: string; summary: string }> };
    let unitCount = 0;
    let hasUnitHeading = false;

    text.split(/\r?\n/).forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      const headingMatch = line.match(/^(?:Unit|Chapter|Section)\s*(\d+)\s*[:\-–—]?\s*(.*)$/i);
      if (headingMatch) {
        if (currentUnit.lessons.length || currentUnit.title !== `Unit ${unitCount + 1}`) units.push(currentUnit);
        const unitNumber = Number(headingMatch[1]) || unitCount + 1;
        currentUnit = { unit: unitNumber, title: headingMatch[2].trim() || `Unit ${unitNumber}`, lessons: [] };
        unitCount = Math.max(unitCount, unitNumber);
        hasUnitHeading = true;
        return;
      }

      const cleanLine = line
        .replace(/^[-*\u2022]\s*/, "")
        .replace(/^\d+(?:\.\d+)?[\.)]?\s*/, "")
        .trim();
      const [titlePart, ...summaryParts] = cleanLine.split(/\s*(?:::|--)\s*/);
      const lessonTitle = titlePart.trim();
      if (!lessonTitle) return;
      if (!hasUnitHeading && currentUnit.title === `Unit ${unitCount + 1}` && currentUnit.lessons.length === 0) {
        currentUnit.title = `Unit ${unitCount + 1}`;
      }
      currentUnit.lessons.push({ title: lessonTitle, summary: summaryParts.join(" ").trim() });
    });

    if (currentUnit.lessons.length || units.length === 0) units.push(currentUnit);
    return normalizeUnits(units.map((unit, index) => ({ ...unit, unit: unit.unit || index + 1, title: unit.title || `Unit ${index + 1}` })));
  };

  const parseManualJson = (text: string): ManualParsed => {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error("Manual JSON is not valid.");
    }

    const root = asRecord(payload);
    const course = asRecord(root.course);
    const source = Object.keys(course).length ? { ...course, ...root } : root;
    const title = (readString(source.title) || manualTitle).trim();
    const description = (readString(source.description) || manualDescription).trim();
    const emojiValue = (readString(source.emoji) || readString(source.coverEmoji) || emoji).trim() || emoji;
    const rawUnits = readArray(source.units).length ? readArray(source.units) : readArray(source.toc);
    const flatLessons = readArray(source.lessons).length ? readArray(source.lessons) : readArray(source.topics);

    const units = rawUnits.length
      ? rawUnits.map((rawUnit, unitIndex): UnitInput => {
          const unit = asRecord(rawUnit);
          const rawLessons = readArray(unit.lessons).length ? readArray(unit.lessons) : readArray(unit.topics);
          return {
            unit: Number(unit.unit) || unitIndex + 1,
            title: (readString(unit.title) || `Unit ${unitIndex + 1}`).trim(),
            lessons: rawLessons.map(readLesson).filter((lesson) => lesson.title),
          };
        }).filter((unit) => unit.lessons.length)
      : flatLessons.map((rawLesson): UnitInput => {
          const lesson = asRecord(rawLesson);
          const unitNumber = Number(lesson.unit) || 1;
          const parsedLesson = readLesson(rawLesson);
          return {
            unit: unitNumber,
            title: (readString(lesson.unitTitle) || `Unit ${unitNumber}`).trim(),
            lessons: [parsedLesson],
          };
        }).filter((unit) => unit.lessons[0].title);

    return { title, description, emojiValue, units: normalizeUnits(units) };
  };

  const createManualCourse = async () => {
    if (manualRequestRef.current || manualBusy) return;

    let parsedManual: ManualParsed;
    try {
      parsedManual = manualMode === "json"
        ? parseManualJson(manualJson.trim())
        : {
            title: manualTitle.trim(),
            description: manualDescription.trim(),
            emojiValue: emoji,
            units: parseManualIndex(manualIndex.trim()),
          };
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not read manual course input"));
      return;
    }

    const { title: courseTitle, description: courseDescription, emojiValue, units } = parsedManual;
    if (!courseTitle) { toast.error("Course title required"); return; }
    if (!courseDescription) { toast.error("Course description required"); return; }
    if (manualMode === "outline" && !manualIndex.trim()) { toast.error("Course index required"); return; }
    if (manualMode === "json" && !manualJson.trim()) { toast.error("Course JSON required"); return; }

    const lessonCount = units.reduce((sum, u) => sum + u.lessons.length, 0);
    if (lessonCount === 0) { toast.error("Enter at least one lesson in the course index."); return; }

    manualRequestRef.current = true;
    setManualBusy(true);
    let createdCourseId: string | null = null;
    try {
      let candidate = slugify(courseTitle);
      let suffix = 1;
      while (true) {
        try {
          await apiCall(`/courses/${encodeURIComponent(candidate)}`);
          candidate = `${slugify(courseTitle)}-${suffix++}`;
        } catch (e: unknown) {
          if ((e as { status?: number })?.status === 404) break;
          throw e;
        }
      }

      const toc = units.map((unit) => ({ unit: unit.unit, title: unit.title, summary: "", lessons: unit.lessons.map((lesson) => ({ title: lesson.title, summary: lesson.summary })) }));
      
      const createdCourseResponse = asRecord(await apiCall("/courses", {
        method: "POST",
        body: JSON.stringify({
          slug: candidate,
          title: courseTitle,
          description: courseDescription,
          coverEmoji: emojiValue,
          orderIndex: Date.now() % 1000,
          sourceText: (manualMode === "json" ? manualJson : manualIndex).trim().slice(0, 200000),
          generationStatus: "ready",
          toc: toc,
        }),
      }));
      
      const createdCourse = asRecord(createdCourseResponse.course);
      if (!createdCourse.id) throw new Error("Failed to create course");
      createdCourseId = readString(createdCourse.id);

      const rows: Array<Record<string, unknown>> = [];
      const slugCounts = new Map<string, number>();
      units.forEach((unit) => {
        unit.lessons.forEach((lesson, lessonIndex) => {
          const baseSlug = `${candidate}-${slugify(lesson.title)}`;
          const seen = slugCounts.get(baseSlug) || 0;
          slugCounts.set(baseSlug, seen + 1);
          const lessonSlug = seen ? `${baseSlug}-${seen + 1}` : baseSlug;
          rows.push({
            courseId: createdCourseId,
            slug: lessonSlug,
            unit: unit.unit,
            orderIndex: lessonIndex,
            title: lesson.title,
            summary: lesson.summary || "",
            content: [],
            quiz: [],
            generationStatus: "ready",
          });
        });
      });

      await apiCall("/topics", {
        method: "POST",
        body: JSON.stringify(rows),
      });

      toast.success(`Course "${courseTitle}" created with ${lessonCount} lesson${lessonCount === 1 ? "" : "s"}.`);
      nav(`/course/${candidate}`);
    } catch (e: unknown) {
      if (createdCourseId) {
        try {
          await apiCall(`/courses/${encodeURIComponent(createdCourseId)}`, { method: "DELETE" });
        } catch {
          // Best-effort cleanup; keep the original creation error visible.
        }
      }
      toast.error(errorMessage(e, "Manual creation failed"));
    } finally {
      setManualBusy(false);
      manualRequestRef.current = false;
    }
  };

  const generate = async () => {
    if (!title.trim()) { toast.error("Course title required"); return; }
    if (!docsUrl.trim() && !rawText.trim()) { toast.error("Provide a Google Docs URL, paste text, or upload a file"); return; }
    setBusy(true);
    try {
      const { data, error } = await backendApi.functions.invoke("create-course-from-doc", {
        body: { title, emoji, docsUrl: docsUrl.trim() || undefined, rawText: rawText.trim() || undefined },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success(`Course "${title}" created with ${data.topicCount} lessons${data.scannedChunks ? ` after scanning ${data.scannedChunks} chunk${data.scannedChunks === 1 ? "" : "s"}` : ""}`);
      nav(`/course/${data.slug}`);
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Generation failed"));
    } finally { setBusy(false); }
  };

  return (
    <div className="container max-w-3xl py-10">
      <Button asChild variant="ghost" size="sm" className="mb-4">
        <Link to="/courses"><ArrowLeft className="h-4 w-4 mr-1" /> Courses</Link>
      </Button>
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
            {uploadMode === "ai" ? <>Upload <span className="text-gradient">New Course</span></> : <>Manual <span className="text-gradient">Course Editor</span></>}
          </h1>
          <p className="text-muted-foreground">
            {uploadMode === "ai"
              ? "AI will read your document and structure it into lessons, quizzes, and visualizations."
              : "Create a course directly with title, description, and a lesson index outline."}
          </p>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" title="Switch upload mode" aria-label="Upload mode settings">
              <Settings className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Upload mode</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setUploadMode("ai")} className="flex items-center justify-between cursor-pointer">
              <span>AI upload</span>
              {uploadMode === "ai" && <Check className="h-4 w-4 text-primary" />}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setUploadMode("manual")} className="flex items-center justify-between cursor-pointer">
              <span>Manual upload</span>
              {uploadMode === "manual" && <Check className="h-4 w-4 text-primary" />}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {uploadMode === "ai" ? (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-[1fr_120px] gap-3">
            <div>
              <Label className="flex items-center gap-2">
                Course title
                {suggestingMeta && <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Suggesting…</span>}
              </Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Cloud Computing" />
            </div>
            <div>
              <Label>Emoji</Label>
              <Input value={emoji} onChange={e => setEmoji(e.target.value)} maxLength={2} className="text-center text-xl" />
            </div>
          </div>

          <div className="glass rounded-2xl p-5">
            <div className="font-display font-bold flex items-center gap-2 mb-3"><FileText className="h-4 w-4 text-primary" /> Source material</div>

            <Label className="text-xs">Option A — Google Docs URL (shared as "Anyone with the link")</Label>
            <Input value={docsUrl} onChange={e => setDocsUrl(e.target.value)} placeholder="https://docs.google.com/document/d/..." className="mt-1" />

            <div className="my-4 text-center text-xs text-muted-foreground">— or —</div>

            <Label className="text-xs">Option B — Upload .txt / .md / .pdf / .docx</Label>
            <div className="relative flex items-center mt-1">
              <Input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.pdf,.docx"
                onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
                className={selectedFile ? "pr-10" : ""}
              />
              {selectedFile && (
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  title="Remove selected file"
                  aria-label="Remove selected file"
                  className="absolute right-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="my-4 text-center text-xs text-muted-foreground">— or —</div>

            <Label className="text-xs">Option C — Paste raw text</Label>
            <Textarea rows={8} value={rawText.startsWith("__FILE__") ? "[file attached]" : rawText} onChange={e => setRawText(e.target.value)} placeholder="Paste your course material here…" className="mt-1 font-mono text-xs" />
          </div>

          <Button onClick={generate} variant="hero" size="lg" disabled={busy} className="w-full">
            {busy ? <><Sparkles className="h-4 w-4 mr-1 animate-pulse" /> AI is structuring your course…</> : <><Upload className="h-4 w-4 mr-1" /> Generate course with AI</>}
          </Button>
        </div>
      ) : (
        <div className="glass rounded-2xl p-5 space-y-5">
          <div className="grid sm:grid-cols-[1fr_120px] gap-3">
            <div>
              <Label>Course title</Label>
              <Input value={manualTitle} onChange={e => setManualTitle(e.target.value)} placeholder="e.g. Cloud Computing" />
            </div>
            <div>
              <Label>Emoji</Label>
              <Input value={emoji} onChange={e => setEmoji(e.target.value)} maxLength={2} className="text-center text-xl" />
            </div>
          </div>

          <div>
            <Label>Description</Label>
            <Textarea rows={3} value={manualDescription} onChange={e => setManualDescription(e.target.value)} placeholder="Write a short course description…" />
          </div>

          <Tabs value={manualMode} onValueChange={(value) => setManualMode(value as "outline" | "json")}>
            <div className="flex items-center justify-between gap-3">
              <Label>Course index</Label>
              <TabsList>
                <TabsTrigger value="outline">Outline</TabsTrigger>
                <TabsTrigger value="json">JSON</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="outline" className="mt-2">
              <Textarea rows={8} value={manualIndex} onChange={e => setManualIndex(e.target.value)} placeholder="Add lesson titles here, one per line. Use Unit headings like 'Unit 1: Fundamentals' if you want grouping." className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground mt-2">One lesson title per line is enough. Optional unit headers can be used to group lessons.</p>
            </TabsContent>
            <TabsContent value="json" className="mt-2">
              <Textarea rows={12} value={manualJson} onChange={e => setManualJson(e.target.value)} placeholder='{"title":"Cloud Computing","description":"...","units":[{"unit":1,"title":"Fundamentals","lessons":[{"title":"Introduction","summary":""}]}]}' className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground mt-2">JSON can include title, description, emoji or coverEmoji, and either units/toc with lessons or a flat lessons/topics array.</p>
            </TabsContent>
          </Tabs>

          <Button onClick={createManualCourse} variant="secondary" size="lg" disabled={manualBusy} className="w-full">
            {manualBusy ? <><Sparkles className="h-4 w-4 mr-1 animate-pulse" /> Creating manual course…</> : "Create course manually"}
          </Button>
        </div>
      )}
    </div>
  );
}
