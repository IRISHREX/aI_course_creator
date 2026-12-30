import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Copy, Database, Link2, Loader2, Plus, RefreshCw, RotateCw, Send, ShieldCheck, Sparkles, Terminal, Trash2, Wrench, XCircle } from "lucide-react";
import { toast } from "sonner";
import { backendApi } from "@/integrations/api/client";
import { useIsAdmin } from "@/hooks/useAdmin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type CourseSummary = {
  id: string;
  slug: string;
  title: string;
  coverEmoji?: string;
  generationStatus?: string;
  topicCount: number;
  brokenCount: number;
  missingQuizCount: number;
  languages: string[];
};

type TopicHealth = {
  id: string;
  slug: string;
  unit: number;
  orderIndex: number;
  title: string;
  summary: string;
  generationStatus: string;
  blockCount: number;
  quizCount: number;
  languages: string[];
  isBroken: boolean;
};

type ChatEntry = {
  role: "user" | "assistant";
  content: string;
  actionsTaken?: Array<{ tool: string; summary: string; ok: boolean }>;
};

export default function AdminConnector() {
  const { isAdmin } = useIsAdmin();
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [stats, setStats] = useState({ courses: 0, topics: 0, pyqs: 0 });
  const [selectedCourseId, setSelectedCourseId] = useState<string>("all");
  const [courseTopics, setCourseTopics] = useState<TopicHealth[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<string>("all");
  const [loadingOverview, setLoadingOverview] = useState(false);

  // AI Connector chat state
  const [prompt, setPrompt] = useState("");
  const [runningAi, setRunningAi] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([]);

  // Direct DB Read/Write state
  const [dbCollection, setDbCollection] = useState<"courses" | "topics" | "course_pyq" | "topic_versions" | "users">("topics");
  const [dbLimit, setDbLimit] = useState("25");
  const [dbRows, setDbRows] = useState<any[]>([]);
  const [dbBusy, setDbBusy] = useState(false);
  const [writeCollection, setWriteCollection] = useState<"courses" | "topics" | "course_pyq">("topics");
  const [writeAction, setWriteAction] = useState<"create" | "update" | "delete">("update");
  const [writeId, setWriteId] = useState("");
  const [writeJson, setWriteJson] = useState('{\n  "title": ""\n}');

  // Protected Connector Links state
  const [links, setLinks] = useState<Array<{ id: string; label: string; tokenPreview: string; courseId?: string | null; active: boolean; lastUsedAt?: string; expiresAt?: string | null; createdAt: string }>>([]);
  const [linkLabel, setLinkLabel] = useState("External AI Connector");
  const [linkExpiryDays, setLinkExpiryDays] = useState<string>("30");
  const [linkBusy, setLinkBusy] = useState(false);
  const [reloadingLinkId, setReloadingLinkId] = useState<string | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string>("");
  const [generatedLinkId, setGeneratedLinkId] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoadingOverview(true);
    try {
      const [data, linksRes] = await Promise.all([
        backendApi.connector.overview(),
        backendApi.connector.listLinks().catch(() => ({ links: [] })),
      ]);
      setStats(data.stats);
      setCourses(data.courses || []);
      setLinks(linksRes.links || []);
    } catch (e: any) {
      toast.error(e?.message || "Failed to load connector overview");
    } finally {
      setLoadingOverview(false);
    }
  };

  const generateProtectedLink = async () => {
    setLinkBusy(true);
    try {
      const days = Number(linkExpiryDays);
      const res = await backendApi.connector.createLink({
        label: linkLabel.trim() || "External AI Connector",
        courseId: selectedCourseId !== "all" ? selectedCourseId : null,
        expiresInDays: Number.isFinite(days) && days > 0 ? Math.round(days) : null,
      });
      setGeneratedUrl(res.url);
      setGeneratedLinkId(res.link?.id || null);
      toast.success("Protected AI Connector link generated");
      await loadOverview();
    } catch (e: any) {
      toast.error(e?.message || "Failed to generate connector link");
    } finally {
      setLinkBusy(false);
    }
  };

  const reloadProtectedLink = async (id: string) => {
    setLinkBusy(true);
    setReloadingLinkId(id);
    try {
      const res = await backendApi.connector.reloadLink(id);
      setGeneratedUrl(res.url);
      setGeneratedLinkId(res.link?.id || id);
      toast.success("Connector link regenerated — old link invalidated");
      await loadOverview();
    } catch (e: any) {
      toast.error(e?.message || "Failed to reload connector link");
    } finally {
      setReloadingLinkId(null);
      setLinkBusy(false);
    }
  };

  const revokeProtectedLink = async (id: string) => {
    setLinkBusy(true);
    try {
      await backendApi.connector.revokeLink(id);
      if (generatedLinkId === id) {
        setGeneratedUrl("");
        setGeneratedLinkId(null);
      }
      toast.success("Connector link revoked");
      await loadOverview();
    } catch (e: any) {
      toast.error(e?.message || "Failed to revoke link");
    } finally {
      setLinkBusy(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Copy failed");
    }
  };

  useEffect(() => {
    if (isAdmin) loadOverview();
  }, [isAdmin]);

  useEffect(() => {
    setSelectedTopicId("all");
    if (!selectedCourseId || selectedCourseId === "all") {
      setCourseTopics([]);
      return;
    }
    backendApi.connector
      .courseDetails(selectedCourseId)
      .then((res) => setCourseTopics(res.topics || []))
      .catch(() => setCourseTopics([]));
  }, [selectedCourseId]);

  const sendAiCommand = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || runningAi) return;
    if (!overridePrompt) setPrompt("");

    const nextHistory = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setRunningAi(true);
    try {
      const res = await backendApi.connector.executeAi({
        prompt: text,
        courseId: selectedCourseId !== "all" ? selectedCourseId : undefined,
        topicId: selectedTopicId !== "all" ? selectedTopicId : undefined,
        history: nextHistory,
      });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.reply, actionsTaken: res.actionsTaken || [] },
      ]);
      await loadOverview();
      if (selectedCourseId !== "all") {
        backendApi.connector.courseDetails(selectedCourseId).then((d) => setCourseTopics(d.topics || [])).catch(() => undefined);
      }
    } catch (e: any) {
      const msg = e?.message || "AI Connector execution failed";
      toast.error(msg);
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${msg}` }]);
    } finally {
      setRunningAi(false);
    }
  };

  const runDbRead = async () => {
    setDbBusy(true);
    try {
      const res = await backendApi.connector.dbRead({
        collection: dbCollection,
        courseId: selectedCourseId !== "all" ? selectedCourseId : undefined,
        limit: Math.max(1, Math.min(200, Number(dbLimit) || 25)),
      });
      setDbRows(res.rows || []);
      toast.success(`Loaded ${res.count} row(s) from ${res.collection}`);
    } catch (e: any) {
      toast.error(e?.message || "DB read failed");
    } finally {
      setDbBusy(false);
    }
  };

  const runDbWrite = async () => {
    setDbBusy(true);
    try {
      let parsedData: Record<string, any> | undefined;
      if (writeAction !== "delete") {
        parsedData = JSON.parse(writeJson);
      }
      const res = await backendApi.connector.dbWrite({
        collection: writeCollection,
        action: writeAction,
        id: writeId.trim() || undefined,
        data: parsedData,
        versionNote: "Admin Connector direct DB write",
      });
      toast.success(`DB ${res.action} on ${res.collection} succeeded`);
      await loadOverview();
    } catch (e: any) {
      toast.error(e?.message || "DB write failed");
    } finally {
      setDbBusy(false);
    }
  };

  const selectedCourse = courses.find((c) => c.id === selectedCourseId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold flex items-center gap-2">
            <Bot className="h-6 w-6 text-primary" /> Admin AI Connector
          </h2>
          <p className="text-sm text-muted-foreground">
            Direct admin-only DB read/write endpoints &amp; AI agent to inspect, repair, translate, and manage courses.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadOverview} disabled={loadingOverview}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loadingOverview ? "animate-spin" : ""}`} />
          Refresh DB
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="glass rounded-xl p-3">
          <div className="text-xs text-muted-foreground">Courses</div>
          <div className="font-mono text-xl font-bold">{stats.courses}</div>
        </div>
        <div className="glass rounded-xl p-3">
          <div className="text-xs text-muted-foreground">Total Lessons</div>
          <div className="font-mono text-xl font-bold">{stats.topics}</div>
        </div>
        <div className="glass rounded-xl p-3">
          <div className="text-xs text-muted-foreground">Broken / Empty</div>
          <div className="font-mono text-xl font-bold text-destructive">
            {courses.reduce((s, c) => s + c.brokenCount, 0)}
          </div>
        </div>
        <div className="glass rounded-xl p-3">
          <div className="text-xs text-muted-foreground">Missing MCQs</div>
          <div className="font-mono text-xl font-bold text-amber-500">
            {courses.reduce((s, c) => s + c.missingQuizCount, 0)}
          </div>
        </div>
      </div>

      <div className="glass rounded-2xl p-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs">Target Course (optional)</Label>
          <Select value={selectedCourseId} onValueChange={setSelectedCourseId}>
            <SelectTrigger>
              <SelectValue placeholder="All courses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All courses</SelectItem>
              {courses.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.coverEmoji || "📘"} {c.title} ({c.topicCount} lessons{c.brokenCount ? `, ${c.brokenCount} broken` : ""})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Target Lesson (optional)</Label>
          <Select value={selectedTopicId} onValueChange={setSelectedTopicId} disabled={selectedCourseId === "all"}>
            <SelectTrigger>
              <SelectValue placeholder="All lessons in course" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All lessons in course</SelectItem>
              {courseTopics.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.unit}.{t.orderIndex} {t.title} ({t.blockCount} blocks, {t.quizCount} MCQs{t.isBroken ? " · BROKEN" : ""})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {selectedCourse && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">{selectedCourse.topicCount} lessons</Badge>
          {selectedCourse.brokenCount > 0 && <Badge variant="destructive">{selectedCourse.brokenCount} broken/empty</Badge>}
          {selectedCourse.missingQuizCount > 0 && <Badge variant="secondary">{selectedCourse.missingQuizCount} missing MCQs</Badge>}
          <span>Languages: {selectedCourse.languages.length ? selectedCourse.languages.join(", ") : "en only"}</span>
        </div>
      )}

      <Tabs defaultValue="links">
        <TabsList>
          <TabsTrigger value="links" className="gap-1.5"><Link2 className="h-3.5 w-3.5" /> Protected AI Links</TabsTrigger>
          <TabsTrigger value="ai" className="gap-1.5"><Sparkles className="h-3.5 w-3.5" /> Built-in AI Agent</TabsTrigger>
          <TabsTrigger value="db" className="gap-1.5"><Database className="h-3.5 w-3.5" /> Direct DB Read / Write</TabsTrigger>
        </TabsList>

        <TabsContent value="links" className="mt-4 space-y-4">
          <div className="glass rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-sm flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" /> Generate Protected Connector Link
                </h3>
                <p className="text-xs text-muted-foreground">
                  Paste this protected link into Antigravity, ChatGPT, or any AI agent. It fetches course &amp; lesson JSON on GET and saves modifications back to MongoDB on POST/PUT/PATCH.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto]">
              <Input
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Link label (e.g. Antigravity / ChatGPT)"
                className="text-xs"
              />
              <Select value={linkExpiryDays} onValueChange={setLinkExpiryDays}>
                <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">Expires in 7 days</SelectItem>
                  <SelectItem value="30">Expires in 30 days</SelectItem>
                  <SelectItem value="90">Expires in 90 days</SelectItem>
                  <SelectItem value="0">Never expires</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="hero" size="sm" onClick={generateProtectedLink} disabled={linkBusy}>
                {linkBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1.5 h-3.5 w-3.5" />}
                Generate Link {selectedCourseId !== "all" ? "(Selected Course)" : "(All Courses)"}
              </Button>
            </div>

            {generatedUrl && (
              <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 space-y-2.5">
                <div className="text-xs font-semibold text-primary">
                  Your Protected Connector Link (copy now — token is shown only once):
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input readOnly value={generatedUrl} className="flex-1 font-mono text-xs bg-background/80" />
                  <Button type="button" size="sm" variant="neon" onClick={() => copyText(generatedUrl, "Connector link")}>
                    <Copy className="mr-1 h-3.5 w-3.5" /> Copy Link
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyText(
                        [
                          `Fetch JSON from this protected course connector link (GET ${generatedUrl}), inspect/modify the courses or topics JSON as requested, and push the updated JSON back via POST/PUT/PATCH to ${generatedUrl}.`,
                          "",
                          "STRICT COURSE & LESSON JSON STRUCTURE RULES:",
                          "- Push payload: { course?: {...}, courses?: [...], topics?: [{ id?, courseId?, unit, orderIndex, title, summary, content, translations, quiz, mindmap, generationStatus, action?: 'upsert'|'update'|'create'|'delete' }] }",
                          "- Course fields: { id, slug, title, description, coverEmoji, orderIndex, generationStatus, tags: string[], mindmap?, toc? }",
                          "- Topic fields: { id, courseId, slug, unit (number>=1), orderIndex (number>=0), title, summary, generationStatus ('ready'|'pending'|'failed'), content: Block[], quiz: QuizItem[], translations: Translation[], mindmap? }",
                          "- Allowed Block types in content[]:",
                          "  * text: { type: 'text', value: string }",
                          "  * highlight: { type: 'highlight', value: string }",
                          "  * list: { type: 'list', title?: string, items: string[] }",
                          "  * timeline: { type: 'timeline', items: [{ label: string, desc: string }] }",
                          "  * table: { type: 'table', title?: string, headers: string[], rows: string[][] } (rows MUST be string[][], never objects)",
                          "  * flowchart: { type: 'flowchart', title?: string, code: string } (valid Mermaid)",
                          "  * chart: { type: 'chart', title?: string, variant?: 'bar'|'line'|'pie', data: [{ name: string, value: number }] }",
                          "  * math: { type: 'math', value: string, caption?: string, display?: boolean }",
                          "  * code: { type: 'code', language?: string, value: string, caption?: string }",
                          "  * image: { type: 'image', url: string, caption?: string }",
                          "- Quiz (max 10): [{ q: string, options: [string, string, string, string], answer: 0|1|2|3 }]",
                          "- Translations: [{ languageCode: string, languageLabel?: string, dir?: 'ltr'|'rtl', title: string, summary: string, content: Block[], quiz?: QuizItem[] }]",
                        ].join("\n"),
                        "AI prompt + schema rules",
                      )
                    }
                  >
                    <Copy className="mr-1 h-3.5 w-3.5" /> Copy AI Prompt
                  </Button>
                  {generatedLinkId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => reloadProtectedLink(generatedLinkId)}
                      disabled={linkBusy}
                      title="Regenerate link and invalidate the old link"
                    >
                      <RotateCw className={`mr-1 h-3.5 w-3.5 ${reloadingLinkId === generatedLinkId ? "animate-spin" : ""}`} />
                      Reload Link
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2 border-t border-border/50 pt-3">
              <div className="text-xs font-semibold text-muted-foreground">Active Links ({links.length})</div>
              {links.length === 0 ? (
                <p className="text-xs text-muted-foreground">No connector links generated yet.</p>
              ) : (
                <div className="space-y-2">
                  {links.map((lk) => {
                    const scopeCourse = lk.courseId ? courses.find((c) => c.id === lk.courseId)?.title || lk.courseId : "All courses";
                    return (
                      <div key={lk.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="font-medium flex items-center gap-2">
                            <span>{lk.label}</span>
                            <Badge variant="outline" className="font-mono text-[10px]">{lk.tokenPreview}</Badge>
                            <Badge variant="secondary" className="text-[10px]">{scopeCourse}</Badge>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Created {new Date(lk.createdAt).toLocaleDateString()}
                            {lk.lastUsedAt ? ` · Last used ${new Date(lk.lastUsedAt).toLocaleString()}` : " · Never used"}
                            {lk.expiresAt ? ` · Expires ${new Date(lk.expiresAt).toLocaleDateString()}` : " · No expiry"}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => reloadProtectedLink(lk.id)}
                            disabled={linkBusy}
                            title="Regenerate link and automatically invalidate the old link"
                          >
                            <RotateCw className={`mr-1 h-3.5 w-3.5 ${reloadingLinkId === lk.id ? "animate-spin" : ""}`} />
                            Reload
                          </Button>
                          <Button type="button" size="sm" variant="destructive" onClick={() => revokeProtectedLink(lk.id)} disabled={linkBusy}>
                            <Trash2 className="mr-1 h-3.5 w-3.5" /> Revoke
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="ai" className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              "Check for broken, empty, or mismatched lessons and fix them.",
              "Translate the whole course to Bangla (bn) keeping technical terms in English.",
              "Fix unit and orderIndex numbering mismatches across the course.",
              "Generate MCQs (max 10) for every lesson that has 0 MCQs.",
            ].map((preset) => (
              <Button key={preset} type="button" variant="outline" size="sm" className="h-auto py-1.5 text-xs" onClick={() => sendAiCommand(preset)} disabled={runningAi}>
                <Wrench className="mr-1.5 h-3 w-3 text-primary" />
                {preset}
              </Button>
            ))}
          </div>

          <div className="glass rounded-2xl p-4 space-y-3 min-h-[260px] max-h-[460px] overflow-y-auto">
            {messages.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                Ask the AI Connector to inspect, repair, renumber, generate MCQs, or translate any course or lesson directly in the database.
              </div>
            ) : (
              messages.map((m, idx) => (
                <div key={idx} className={`rounded-xl p-3 text-sm ${m.role === "user" ? "ml-auto max-w-[85%] bg-primary/15 border border-primary/30" : "bg-card/80 border border-border/60"}`}>
                  <div className="mb-1 text-[10px] font-mono uppercase text-muted-foreground">
                    {m.role === "user" ? "Admin" : "AI Connector"}
                  </div>
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  {m.actionsTaken && m.actionsTaken.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-border/40 pt-2">
                      {m.actionsTaken.map((act, aIdx) => (
                        <Badge key={aIdx} variant={act.ok ? "secondary" : "destructive"} className="gap-1 text-[10px] font-normal">
                          {act.ok ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <XCircle className="h-3 w-3" />}
                          {act.tool}: {act.summary}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
            {runningAi && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Inspecting database &amp; executing AI actions...
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <Textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  sendAiCommand();
                }
              }}
              placeholder="e.g. Find broken lessons in this course and repair them, or translate the whole course to Hindi..."
              className="text-sm"
            />
            <Button variant="hero" onClick={() => sendAiCommand()} disabled={runningAi || !prompt.trim()} className="self-end">
              {runningAi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="db" className="mt-4 space-y-4">
          <div className="glass rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
              <Terminal className="h-3.5 w-3.5" /> Exposed Admin-Only Endpoints
            </div>
            <div className="grid gap-1 font-mono text-xs text-muted-foreground sm:grid-cols-2">
              <div>GET /connector/overview</div>
              <div>GET /connector/courses/:courseId</div>
              <div>GET /connector/db/read?collection=...</div>
              <div>POST /connector/db/write</div>
              <div>POST /connector/ai/execute</div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="glass rounded-2xl p-4 space-y-3">
              <h3 className="font-semibold text-sm">Direct DB Read</h3>
              <div className="flex flex-wrap gap-2">
                <Select value={dbCollection} onValueChange={(v: any) => setDbCollection(v)}>
                  <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="courses">courses</SelectItem>
                    <SelectItem value="topics">topics</SelectItem>
                    <SelectItem value="course_pyq">course_pyq</SelectItem>
                    <SelectItem value="topic_versions">topic_versions</SelectItem>
                    <SelectItem value="users">users</SelectItem>
                  </SelectContent>
                </Select>
                <Input value={dbLimit} onChange={(e) => setDbLimit(e.target.value)} className="w-20 font-mono text-xs" placeholder="Limit" />
                <Button variant="neon" size="sm" onClick={runDbRead} disabled={dbBusy}>
                  {dbBusy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                  Read DB
                </Button>
              </div>
              <pre className="max-h-80 overflow-auto rounded-lg bg-black/40 p-3 font-mono text-[11px] text-white/85">
                {dbRows.length ? JSON.stringify(dbRows, null, 2) : "// Click Read DB to fetch records"}
              </pre>
            </div>

            <div className="glass rounded-2xl p-4 space-y-3">
              <h3 className="font-semibold text-sm">Direct DB Write</h3>
              <div className="grid grid-cols-3 gap-2">
                <Select value={writeCollection} onValueChange={(v: any) => setWriteCollection(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="courses">courses</SelectItem>
                    <SelectItem value="topics">topics</SelectItem>
                    <SelectItem value="course_pyq">course_pyq</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={writeAction} onValueChange={(v: any) => setWriteAction(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="update">update</SelectItem>
                    <SelectItem value="create">create</SelectItem>
                    <SelectItem value="delete">delete</SelectItem>
                  </SelectContent>
                </Select>
                <Input value={writeId} onChange={(e) => setWriteId(e.target.value)} placeholder="Record ID" className="font-mono text-xs" />
              </div>
              {writeAction !== "delete" && (
                <Textarea rows={10} value={writeJson} onChange={(e) => setWriteJson(e.target.value)} className="font-mono text-xs" />
              )}
              <Button variant="hero" size="sm" onClick={runDbWrite} disabled={dbBusy}>
                Execute DB Write
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
