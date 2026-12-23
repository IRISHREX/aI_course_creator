import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { backendApi } from "@/integrations/api/client";
import { useIsAdmin } from "@/hooks/useAdmin";
import type { Topic } from "@/hooks/useTopics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BlockEditor, type Block } from "@/components/BlockEditor";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ArrowLeft, FileText, History, Languages, Lightbulb, List, Loader2, Lock, Maximize2, Minimize2, RefreshCw, RotateCcw, Save, Sparkles, Trash2, Wand2, Zap } from "lucide-react";
import { toast } from "sonner";
import { LESSON_LANGUAGES, languageByCode, normalizeTranslations } from "@/lib/lessonLanguages";

type TransformAction = "simplify" | "expand" | "bullets" | "analogy" | "bigger" | "smaller" | "level";

export default function TopicEdit() {
  const { courseSlug, slug } = useParams();
  const nav = useNavigate();
  const { isAdmin, loading: aLoad } = useIsAdmin();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [contentJson, setContentJson] = useState("");
  const [quizJson, setQuizJson] = useState("");
  const [docsUrl, setDocsUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [level, setLevel] = useState<number>(5);
  const [customInstruction, setCustomInstruction] = useState("");
  const [translationLanguage, setTranslationLanguage] = useState("bn");
  const [translationInstruction, setTranslationInstruction] = useState("");
  const [versions, setVersions] = useState<any[]>([]);
  const [vLoading, setVLoading] = useState(false);

  const reload = async () => {
    const { data } = await backendApi.from("topics").select("*").eq("slug", slug!).maybeSingle();
    const t = data as any as Topic;
    setTopic(t);
    setContentJson(JSON.stringify(t?.content ?? [], null, 2));
    setQuizJson(JSON.stringify(t?.quiz ?? [], null, 2));
    setLevel((t as any)?.difficulty_level ?? 5);
  };

  useEffect(() => { reload(); /* eslint-disable-next-line */ }, [slug]);

  if (aLoad) return <div className="container py-20 text-muted-foreground">Loading…</div>;
  if (!isAdmin) return (
    <div className="container max-w-md py-20 text-center">
      <Lock className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
      <h1 className="font-display text-2xl font-bold">Admins only</h1>
      <p className="text-muted-foreground mt-2">Only administrators can edit lessons.</p>
      <Button asChild variant="hero" className="mt-4"><Link to={`/course/${courseSlug}/topic/${slug}`}>Back</Link></Button>
    </div>
  );
  if (!topic) return <div className="container py-20 text-muted-foreground">Loading…</div>;

  const save = async () => {
    setSaving(true);
    try {
      const content = JSON.parse(contentJson);
      const parsedQuiz = JSON.parse(quizJson);
      const quiz = (Array.isArray(parsedQuiz) ? parsedQuiz : []).slice(0, 10);
      // Snapshot previous state to history before update
      await backendApi.from("topic_versions").insert({
        topic_id: topic.id,
        title: topic.title,
        summary: topic.summary,
        content: topic.content as any,
        quiz: topic.quiz as any,
        visualization: topic.visualization,
        mindmap: (topic as any).mindmap ?? null,
        note: "auto-save",
      });
      const { error } = await backendApi.from("topics").update({
        title: topic.title, summary: topic.summary, content, quiz, difficulty_level: level,
      }).eq("id", topic.id);
      if (error) throw error;
      toast.success("Lesson saved (snapshot taken)");
      nav(`/course/${courseSlug}/topic/${topic.slug}`);
    } catch (e: any) {
      toast.error(e.message || "Save failed — check JSON syntax");
    } finally { setSaving(false); }
  };

  const loadVersions = async () => {
    setVLoading(true);
    const { data } = await backendApi.from("topic_versions").select("*").eq("topic_id", topic.id).order("created_at", { ascending: false }).limit(50);
    setVersions(data || []);
    setVLoading(false);
  };

  const restoreVersion = async (v: any) => {
    if (!confirm(`Restore version from ${new Date(v.created_at).toLocaleString()}? Current state will also be snapshotted.`)) return;
    await backendApi.from("topic_versions").insert({
      topic_id: topic.id, title: topic.title, summary: topic.summary,
      content: topic.content as any, quiz: topic.quiz as any,
      visualization: topic.visualization, mindmap: (topic as any).mindmap ?? null,
      note: "before-restore",
    });
    const { error } = await backendApi.from("topics").update({
      title: v.title, summary: v.summary, content: v.content, quiz: v.quiz,
      visualization: v.visualization, mindmap: v.mindmap,
    }).eq("id", topic.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Restored");
    await reload();
    await loadVersions();
  };

  const importDoc = async () => {
    if (!docsUrl.trim()) { toast.error("Paste a Google Docs share URL"); return; }
    setImporting(true);
    try {
      const { data, error } = await backendApi.functions.invoke("import-doc", { body: { url: docsUrl } });
      if (error) throw error;
      if (data?.content) {
        setContentJson(JSON.stringify(data.content, null, 2));
        if (data.summary) setTopic({ ...topic, summary: data.summary });
        toast.success("Imported and structured by AI");
      }
    } catch (e: any) {
      toast.error(e.message || "Import failed");
    } finally { setImporting(false); }
  };

  const generateFresh = async () => {
    setAiBusy("generate");
    try {
      const { data, error } = await backendApi.functions.invoke("generate-lesson", { body: { topicId: topic.id, level } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success("Fresh lesson generated");
      await reload();
    } catch (e: any) {
      toast.error(e.message || "Generation failed");
    } finally { setAiBusy(null); }
  };

  const transform = async (action: TransformAction, customLevel?: number) => {
    setAiBusy(action);
    try {
      const body: any = { topicId: topic.id, action };
      if (action === "level") body.level = customLevel ?? level;
      if (customInstruction.trim()) body.customInstruction = customInstruction.trim();
      const { data, error } = await backendApi.functions.invoke("transform-content", { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (data?.content) setContentJson(JSON.stringify(data.content, null, 2));
      toast.success(`Applied: ${action}`);
      setCustomInstruction("");
    } catch (e: any) {
      toast.error(e.message || "Transform failed");
    } finally { setAiBusy(null); }
  };

  const generateTranslation = async (langCode = translationLanguage) => {
    if (!topic || langCode === "en") return;
    const language = languageByCode(langCode);
    setAiBusy(`translate-${language.code}`);
    try {
      const { data, error } = await backendApi.functions.invoke("translate-lesson", {
        body: {
          topicId: topic.id,
          languageCode: language.code,
          languageName: language.label,
          dir: language.dir || "ltr",
          customInstruction: translationInstruction.trim() || undefined,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setTopic({ ...topic, translations: data.translations || [] } as any);
      toast.success(`${language.label} version generated`);
    } catch (e: any) {
      toast.error(e.message || "Translation failed");
    } finally {
      setAiBusy(null);
    }
  };

  const deleteTranslation = async (languageCode: string) => {
    if (!topic) return;
    const language = languageByCode(languageCode);
    if (!confirm(`Delete ${language.label} version?`)) return;
    const translations = normalizeTranslations((topic as any).translations).filter((item) => item.languageCode !== languageCode);
    const { error } = await backendApi.from("topics").update({ translations } as any).eq("id", topic.id);
    if (error) {
      toast.error(error.message || "Delete failed");
      return;
    }
    setTopic({ ...topic, translations } as any);
    toast.success(`${language.label} version deleted`);
  };

  const ToolBtn = ({ id, icon: Icon, label }: { id: TransformAction; icon: any; label: string }) => (
    <Button variant="neon" size="sm" disabled={!!aiBusy} onClick={() => transform(id)}>
      {aiBusy === id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
      <span className="ml-1">{label}</span>
    </Button>
  );

  return (
    <div className="container max-w-4xl py-10">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/course/${courseSlug}/topic/${topic.slug}`}><ArrowLeft className="h-4 w-4 mr-1" /> Back to lesson</Link>
        </Button>
        <Popover onOpenChange={(o) => o && loadVersions()}>
          <PopoverTrigger asChild>
            <Button variant="neon" size="sm"><History className="h-4 w-4 mr-1" /> History</Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-96 max-h-96 overflow-auto">
            <div className="font-display font-bold mb-2">Saved versions</div>
            {vLoading && <div className="text-xs text-muted-foreground">Loading…</div>}
            {!vLoading && versions.length === 0 && <div className="text-xs text-muted-foreground">No history yet — versions are created on every save.</div>}
            <div className="space-y-2">
              {versions.map(v => (
                <div key={v.id} className="flex items-center justify-between gap-2 border border-border/50 rounded-lg p-2">
                  <div className="text-xs">
                    <div className="font-mono">{new Date(v.created_at).toLocaleString()}</div>
                    <div className="text-muted-foreground">{v.note}</div>
                  </div>
                  <Button size="sm" variant="hero" onClick={() => restoreVersion(v)}>
                    <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore
                  </Button>
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <h1 className="font-display text-3xl font-bold mb-6">Edit Lesson</h1>

      <div className="space-y-5">
        <div>
          <Label>Title</Label>
          <Input value={topic.title} onChange={e => setTopic({ ...topic, title: e.target.value })} />
        </div>
        <div>
          <Label>Summary</Label>
          <Textarea rows={2} value={topic.summary} onChange={e => setTopic({ ...topic, summary: e.target.value })} />
        </div>

        {/* AI Modify Toolbar */}
        <div className="glass rounded-2xl p-5 border border-primary/20">
          <div className="flex items-center gap-2 mb-3">
            <Wand2 className="h-5 w-5 text-primary" />
            <div className="font-display font-bold text-lg">AI Modify</div>
            <span className="text-xs text-muted-foreground ml-auto">Rewrites the content blocks below</span>
          </div>

          <div className="flex flex-wrap gap-2 mb-4">
            <ToolBtn id="simplify" icon={Lightbulb} label="Simplify" />
            <ToolBtn id="expand" icon={Maximize2} label="Add more" />
            <ToolBtn id="smaller" icon={Minimize2} label="Shorten" />
            <ToolBtn id="bigger" icon={Maximize2} label="Make bigger" />
            <ToolBtn id="bullets" icon={List} label="Point-wise" />
            <ToolBtn id="analogy" icon={Lightbulb} label="Add analogy" />
          </div>

          <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end mb-4">
            <div>
              <Label className="text-xs flex justify-between">
                <span>Difficulty level</span>
                <span className="font-mono text-primary">{level}/10 {level <= 3 ? "· beginner" : level <= 6 ? "· intermediate" : "· advanced"}</span>
              </Label>
              <Slider min={1} max={10} step={1} value={[level]} onValueChange={v => setLevel(v[0])} className="mt-2" />
            </div>
            <Button variant="neon" size="sm" disabled={!!aiBusy} onClick={() => transform("level", level)}>
              {aiBusy === "level" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              <span className="ml-1">Apply level</span>
            </Button>
          </div>

          <div>
            <Label className="text-xs">Custom instruction (optional — included with next action)</Label>
            <div className="flex gap-2 mt-1">
              <Input value={customInstruction} onChange={e => setCustomInstruction(e.target.value)} placeholder="e.g. Add a comparison table for 4G vs 5G" />
              <Button variant="hero" size="sm" disabled={!!aiBusy || !customInstruction.trim()} onClick={() => transform("expand")}>
                {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Sparkles className="h-4 w-4 mr-1" /> Apply</>}
              </Button>
            </div>
          </div>

          <div className="border-t border-border/50 mt-4 pt-4 flex items-center justify-between">
            <div className="text-xs text-muted-foreground">Replace everything with a fresh AI-generated lesson</div>
            <Button variant="hero" size="sm" disabled={!!aiBusy} onClick={generateFresh}>
              {aiBusy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Sparkles className="h-4 w-4 mr-1" /> Regenerate from source</>}
            </Button>
          </div>
        </div>

        <div className="glass rounded-2xl p-5 border border-primary/20">
          <div className="flex items-center gap-2 mb-3">
            <Languages className="h-5 w-5 text-primary" />
            <div className="font-display font-bold text-lg">Multi-language versions</div>
            <span className="text-xs text-muted-foreground ml-auto">Stored separately from the original lesson</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-[220px_1fr_auto] sm:items-end">
            <div>
              <Label className="text-xs">Target language</Label>
              <Select value={translationLanguage} onValueChange={setTranslationLanguage}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Language" />
                </SelectTrigger>
                <SelectContent>
                  {LESSON_LANGUAGES.filter((language) => language.code !== "en").map((language) => (
                    <SelectItem key={language.code} value={language.code}>{language.label} · {language.nativeLabel}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Translation prompt override (optional)</Label>
              <Input
                className="mt-1"
                value={translationInstruction}
                onChange={e => setTranslationInstruction(e.target.value)}
                placeholder="e.g. Keep technical terms in English with translated explanation"
              />
            </div>
            <Button variant="hero" size="sm" disabled={!!aiBusy} onClick={() => generateTranslation()}>
              {aiBusy?.startsWith("translate-") ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
              Generate / Regenerate
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[
              { label: "Terms in English", text: "Keep all key terms, technical terminology, and acronyms in English." },
              { label: "Headings & points in English", text: "Keep all headings, section titles, and key point labels in English." },
              { label: "Simple Cholito Bhasha", text: "Use simple, everyday, natural Cholito Bhasha (চলিত ভাষা) — avoid Sadhu Bhasha." },
            ].map((preset) => {
              const active = translationInstruction.includes(preset.text);
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setTranslationInstruction((prev) => {
                      const t = prev.trim();
                      if (t.includes(preset.text)) return t.replace(preset.text, "").replace(/\s{2,}/g, " ").trim();
                      return t ? `${t} ${preset.text}` : preset.text;
                    })
                  }
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border/70 bg-background/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  {active ? "✓ " : "+ "}
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {normalizeTranslations((topic as any).translations).length ? normalizeTranslations((topic as any).translations).map((translation) => (
              <div key={translation.languageCode} className="flex items-center gap-1.5 rounded-full border border-border/70 bg-background/40 px-3 py-1 text-xs">
                <span>{translation.languageName}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-primary"
                  disabled={!!aiBusy}
                  onClick={() => generateTranslation(translation.languageCode)}
                  title={`Regenerate ${translation.languageName} with current instruction`}
                >
                  {aiBusy === `translate-${translation.languageCode}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                </Button>
                <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" disabled={!!aiBusy} onClick={() => deleteTranslation(translation.languageCode)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )) : <div className="text-xs text-muted-foreground">No translated versions yet.</div>}
          </div>
        </div>

        <div className="glass rounded-2xl p-5">
          <div className="font-display font-bold text-lg flex items-center gap-2 mb-1"><FileText className="h-5 w-5 text-primary" /> Import from Google Docs</div>
          <p className="text-xs text-muted-foreground mb-3">Paste a public Google Docs link. AI will fetch and structure it.</p>
          <div className="flex gap-2">
            <Input placeholder="https://docs.google.com/document/d/..." value={docsUrl} onChange={e => setDocsUrl(e.target.value)} />
            <Button onClick={importDoc} variant="neon" disabled={importing}>
              <Sparkles className="h-4 w-4 mr-1" /> {importing ? "Importing…" : "Import"}
            </Button>
          </div>
        </div>

        <div>
          <Label>Content blocks</Label>
          <Tabs defaultValue="editor" className="mt-2">
            <TabsList>
              <TabsTrigger value="editor">Editor</TabsTrigger>
              <TabsTrigger value="json">JSON</TabsTrigger>
            </TabsList>
            <TabsContent value="editor" className="mt-3">
              {(() => {
                let parsed: Block[] = [];
                let parseError: string | null = null;
                try { parsed = JSON.parse(contentJson || "[]"); } catch (e: any) { parseError = e.message; }
                if (parseError) return (
                  <div className="glass rounded-xl p-4 text-sm text-destructive">
                    JSON is invalid — fix it in the JSON tab to use the editor.
                    <div className="font-mono text-xs mt-1 text-muted-foreground">{parseError}</div>
                  </div>
                );
                return (
                  <BlockEditor
                    blocks={parsed}
                    topicId={topic.id}
                    onChange={(b) => setContentJson(JSON.stringify(b, null, 2))}
                  />
                );
              })()}
            </TabsContent>
            <TabsContent value="json" className="mt-3">
              <Textarea rows={14} value={contentJson} onChange={e => setContentJson(e.target.value)} className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground mt-1">Block types: text, highlight, list, timeline, table, flowchart, chart, image, math, code. Use **word** for bold, `word` for blue, and ***word*** for red.</p>
            </TabsContent>
          </Tabs>
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <Label>Quiz (JSON: array of {"{q, options[], answer}"})</Label>
            <Button
              type="button"
              variant="neon"
              size="sm"
              disabled={aiBusy !== null}
              onClick={async () => {
                if (!topic) return;
                setAiBusy("quiz");
                try {
                  let parsedContent = topic.content;
                  try {
                    const next = JSON.parse(contentJson);
                    if (Array.isArray(next)) parsedContent = next;
                  } catch {
                    // keep existing topic.content if JSON editor has unsaved syntax issues
                  }
                  const { data, error } = await backendApi.functions.invoke("generate-quiz", {
                    body: { title: topic.title, summary: topic.summary, content: parsedContent },
                  });
                  if (error) throw error;
                  if (data?.questions?.length) {
                    const fresh = data.questions.slice(0, 10);
                    await backendApi.from("topics").update({ quiz: fresh }).eq("id", topic.id);
                    setTopic({ ...topic, quiz: fresh });
                    setQuizJson(JSON.stringify(fresh, null, 2));
                    toast.success(`Generated ${fresh.length} MCQ question${fresh.length === 1 ? "" : "s"}`);
                  } else {
                    toast.error("AI did not return any MCQ questions");
                  }
                } catch (e: any) {
                  toast.error(e?.message || "Failed to generate MCQs");
                } finally {
                  setAiBusy(null);
                }
              }}
            >
              {aiBusy === "quiz" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
              {aiBusy === "quiz" ? "Creating MCQs..." : quizJson.trim() && quizJson.trim() !== "[]" ? "AI: regenerate MCQs" : "AI: create MCQs"}
            </Button>
          </div>
          <Textarea rows={10} value={quizJson} onChange={e => setQuizJson(e.target.value)} className="font-mono text-xs" />
        </div>

        <Button onClick={save} variant="hero" size="lg" disabled={saving}>
          <Save className="h-4 w-4 mr-1" /> {saving ? "Saving…" : "Save lesson"}
        </Button>
      </div>
    </div>
  );
}
