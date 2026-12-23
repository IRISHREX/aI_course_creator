import { useEffect, useRef, useState, type ComponentProps, type DragEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useIsAdmin } from "@/hooks/useAdmin";
import { useCourseBySlug } from "@/hooks/useCourses";
import { useTopics } from "@/hooks/useTopics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { backendApi } from "@/integrations/api/client";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, CheckSquare, Download, Edit3, FileJson, FileText, GripVertical, Languages, Layers3, Loader2, Lock, Plus, RefreshCw, Save, SearchCheck, Settings, Sparkles, Square, Tag, Trash2, Upload, X, Zap } from "lucide-react";
import { extractTextFromFile, uint8ArrayToBase64 } from "@/lib/extractText";
import { LESSON_LANGUAGES, languageByCode, normalizeTranslations } from "@/lib/lessonLanguages";
import { SphericalLoader } from "@/components/SphericalLoader";

type GenerationStyleId =
  | "ai_standard"
  | "pdf_verbatim"
  | "simple"
  | "explanatory"
  | "pointwise"
  | "story"
  | "custom";

const GENERATION_STYLES: Array<{
  id: GenerationStyleId;
  label: string;
  description: string;
  instruction: string;
}> = [
  {
    id: "ai_standard",
    label: "Generate using AI",
    description: "Balanced AI-structured lesson with clear explanations, examples, and practice.",
    instruction: "",
  },
  {
    id: "pdf_verbatim",
    label: "Generate as it is in the PDF",
    description: "Stay faithful to the uploaded PDF/source wording, structure, and examples.",
    instruction: "Follow the uploaded PDF/source material closely as written. Preserve its exact structure, definitions, examples, and wording as much as possible without inventing unrelated sections.",
  },
  {
    id: "simple",
    label: "Simple language",
    description: "Very easy, beginner-friendly language with short sentences and everyday analogies.",
    instruction: "Write in very simple, beginner-friendly language. Use short, clear sentences, avoid unnecessary jargon, and explain concepts with everyday analogies.",
  },
  {
    id: "explanatory",
    label: "Generate in explanatory way",
    description: "Deep, thorough, step-by-step explanations covering the how and why.",
    instruction: "Write in a detailed, explanatory teaching style. Break down every concept step by step, explaining the intuition, why it matters, and how it works in practice.",
  },
  {
    id: "pointwise",
    label: "Generate in point-wise",
    description: "Concise, well-organized bullet points and numbered lists for quick revision.",
    instruction: "Present the lesson primarily in a crisp, point-wise format using bullet points, numbered steps, and short scannable takeaways ideal for quick revision.",
  },
  {
    id: "story",
    label: "Generate like a story",
    description: "Engaging narrative walkthrough using relatable scenarios or characters.",
    instruction: "Teach the lesson like an engaging story. Use a relatable narrative, real-world scenario, or character-driven walkthrough to introduce and explain every concept naturally.",
  },
  {
    id: "custom",
    label: "Others",
    description: "Write your own custom style or instructions.",
    instruction: "",
  },
];

type BulkLessonInput = { unit: number; title: string; summary: string };
type ExportOptions = {
  includeImages: boolean;
  includeGraphs: boolean;
  includeCode: boolean;
};

type DuplicateScanItem = {
  topicId: string;
  blockIndex: number;
  role: "keep" | "delete";
  note?: string;
};

type DuplicateScanGroup = {
  id: string;
  concept: string;
  reason?: string;
  items: DuplicateScanItem[];
};

const blockPreview = (block: any) => {
  if (!block || typeof block !== "object") return "";
  const parts = [
    block.title,
    block.value,
    block.caption,
    Array.isArray(block.items) ? block.items.map((item: any) => typeof item === "string" ? item : [item?.label, item?.desc].filter(Boolean).join(": ")).join(" ") : "",
  ];
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim().slice(0, 180);
};

function ToolButton({
  label,
  children,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button aria-label={label} title={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export default function CourseEdit() {
  const { courseSlug } = useParams();
  const { isAdmin, loading: aLoad } = useIsAdmin();
  const { course, loading: cLoad } = useCourseBySlug(courseSlug);
  const { topics, setTopics } = useTopics(course?.id);
  const nav = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [emoji, setEmoji] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [generating, setGenerating] = useState<string | null>(null);
  const [failedTopicIds, setFailedTopicIds] = useState<string[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [stoppingBatch, setStoppingBatch] = useState(false);
  const stopBatchRef = useRef(false);
  const [translatingTopicId, setTranslatingTopicId] = useState<string | null>(null);
  const [translationDoneCount, setTranslationDoneCount] = useState(0);
  const [translationTotalCount, setTranslationTotalCount] = useState(0);
  const [failedTranslationIds, setFailedTranslationIds] = useState<string[]>([]);
  const [stoppingTranslation, setStoppingTranslation] = useState(false);
  const stopTranslationRef = useRef(false);
  const [reDocsUrl, setReDocsUrl] = useState("");
  const [reRawText, setReRawText] = useState("");
  const [resetLessons, setResetLessons] = useState(true);
  const [reUploading, setReUploading] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<"outline" | "json">("outline");
  const [bulkText, setBulkText] = useState("");
  const [bulkJson, setBulkJson] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportDrawerOpen, setExportDrawerOpen] = useState(false);
  const [translationLanguage, setTranslationLanguage] = useState("bn");
  const [translatingCourse, setTranslatingCourse] = useState(false);
  const [translationPrompt, setTranslationPrompt] = useState("");
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    includeImages: true,
    includeGraphs: true,
    includeCode: true,
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [duplicateSelectedUnits, setDuplicateSelectedUnits] = useState<number[]>([]);
  const [duplicateScanning, setDuplicateScanning] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateScanGroup[]>([]);
  const [duplicateDeleting, setDuplicateDeleting] = useState<string | null>(null);
  const [draggingTopicId, setDraggingTopicId] = useState<string | null>(null);
  const [dragOverTopicId, setDragOverTopicId] = useState<string | null>(null);
  const [genStyle, setGenStyle] = useState<GenerationStyleId>("ai_standard");
  const [genCustomStyle, setGenCustomStyle] = useState("");
  const [genSettingsOpen, setGenSettingsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [languagesOpen, setLanguagesOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingUnitValue, setEditingUnitValue] = useState("");
  const [reserializeOpen, setReserializeOpen] = useState(false);
  const [reserializeTab, setReserializeTab] = useState<"order" | "split">("order");
  const [splitTargetId, setSplitTargetId] = useState("");
  const [splitCount, setSplitCount] = useState("");
  const [splitInstruction, setSplitInstruction] = useState("");
  const [splitting, setSplitting] = useState(false);
  const activeGenStyle = GENERATION_STYLES.find((s) => s.id === genStyle) || GENERATION_STYLES[0];
  const activeGenInstruction = genStyle === "custom" ? genCustomStyle.trim() : activeGenStyle.instruction;
  const duplicateUnitFallback = Array.from(new Set(topics.map(t => Number(t.unit)).filter(Number.isFinite))).sort((a, b) => a - b)[0] || 1;
  const units = Array.from(new Set(topics.map(t => Number(t.unit)).filter(Number.isFinite))).sort((a, b) => a - b);
  const selectedDuplicateUnits = duplicateSelectedUnits.length ? duplicateSelectedUnits : [duplicateUnitFallback];
  const activeDuplicateUnit = selectedDuplicateUnits[0];

  useEffect(() => {
    if (course) {
      setTitle(course.title); setDescription(course.description); setEmoji(course.cover_emoji || "📘");
      setTags(((course as any).tags as string[]) || []);
    }
  }, [course]);

  if (aLoad || cLoad) return <SphericalLoader className="container py-20" label="Loading editor" />;
  if (!isAdmin) return (
    <div className="container max-w-md py-20 text-center">
      <Lock className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
      <h1 className="font-display text-2xl font-bold">Admins only</h1>
      <Button asChild variant="hero" className="mt-4"><Link to={`/course/${courseSlug}`}>Back</Link></Button>
    </div>
  );
  if (!course) return <div className="container py-20 text-muted-foreground">Course not found.</div>;

  const ready = topics.filter(t => (t as any).generation_status === "ready").length;
  const pending = topics.length - ready;
  const pct = topics.length ? Math.round((ready / topics.length) * 100) : 100;
  const selectedTopics = topics.filter((topic) => selectedIds.includes(topic.id));
  const allSelected = topics.length > 0 && selectedIds.length === topics.length;
  const selectedLanguage = languageByCode(translationLanguage);
  const translatedCount = topics.filter((topic) => normalizeTranslations((topic as any).translations).some((item) => item.languageCode === translationLanguage)).length;
  const missingTranslationCount = Math.max(0, topics.length - translatedCount);
  const nextUnitNumber = units.length + 1;

  const refreshTopics = async () => {
    const { data } = await backendApi.from("topics").select("*").eq("course_id", course.id).order("unit").order("order_index");
    const nextTopics = (data as any) ?? [];
    setTopics(nextTopics);
    return nextTopics;
  };

  const scanDuplicateConcepts = async () => {
    setDuplicateScanning(true);
    setDuplicateGroups([]);
    try {
      const { data, error } = await backendApi.functions.invoke("scan-lesson-duplicates", {
        body: { courseId: course.id, units: selectedDuplicateUnits },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setDuplicateGroups(data?.groups || []);
      if ((data?.groups || []).length) toast.success(`Found ${data.groups.length} repeated concept group${data.groups.length === 1 ? "" : "s"}`);
      else toast.info("No repeated concept explanations found in the selected units");
    } catch (e: any) {
      toast.error(e.message || "Duplicate scan failed");
    } finally {
      setDuplicateScanning(false);
    }
  };

  const removeDuplicateItemsFromState = (items: DuplicateScanItem[]) => {
    const keys = new Set(items.map(item => `${item.topicId}:${item.blockIndex}`));
    setDuplicateGroups(groups => groups
      .map(group => ({ ...group, items: group.items.filter(item => !keys.has(`${item.topicId}:${item.blockIndex}`)) }))
      .filter(group => group.items.some(item => item.role === "delete")));
  };

  const toggleDuplicateUnit = (unit: number) => {
    setDuplicateGroups([]);
    setDuplicateSelectedUnits((prev) => {
      const next = prev.includes(unit) ? prev.filter((u) => u !== unit) : [...prev, unit];
      return next.length ? next : [unit];
    });
  };

  const selectAllDuplicateUnits = () => {
    setDuplicateGroups([]);
    setDuplicateSelectedUnits(units.length ? units : [duplicateUnitFallback]);
  };

  const toggleDuplicateItemRole = (groupId: string, topicId: string, blockIndex: number, role: DuplicateScanItem["role"]) => {
    setDuplicateGroups((groups) => groups.map((group) => {
      if (group.id !== groupId) return group;
      return {
        ...group,
        items: group.items.map((item) => item.topicId === topicId && item.blockIndex === blockIndex ? { ...item, role } : item),
      };
    }));
  };

  const deleteDuplicateBlocks = async (items: DuplicateScanItem[], label = "duplicate block") => {
    const deleteItems = items.filter(item => item.role === "delete");
    if (!deleteItems.length) return;
    setDuplicateDeleting(label);
    try {
      const byTopic = new Map<string, number[]>();
      for (const item of deleteItems) byTopic.set(item.topicId, [...(byTopic.get(item.topicId) || []), item.blockIndex]);
      for (const [topicId, indexes] of byTopic) {
        const target = topics.find(t => t.id === topicId);
        if (!target || !Array.isArray((target as any).content)) continue;
        const removeIndexes = new Set(indexes);
        const nextContent = ((target as any).content as any[]).filter((_, index) => !removeIndexes.has(index));
        const { error } = await backendApi.from("topics").update({ content: nextContent } as any).eq("id", topicId);
        if (error) throw error;
      }
      removeDuplicateItemsFromState(deleteItems);
      await refreshTopics();
      toast.success(`Deleted ${deleteItems.length} repeated content block${deleteItems.length === 1 ? "" : "s"}`);
    } catch (e: any) {
      toast.error(e.message || "Could not delete repeated content");
    } finally {
      setDuplicateDeleting(null);
    }
  };

  const sortedTopics = [...topics].sort((a, b) => a.unit === b.unit ? a.order_index - b.order_index : a.unit - b.unit);

  const serializeTopics = (sourceTopics: typeof topics) => {
    const unitMap = new Map<number, number>();
    const nextOrderByUnit = new Map<number, number>();

    return sourceTopics.map((topic) => {
      const rawUnit = Number.isFinite(Number(topic.unit)) && Number(topic.unit) > 0 ? Number(topic.unit) : 1;
      if (!unitMap.has(rawUnit)) unitMap.set(rawUnit, unitMap.size + 1);
      const unit = unitMap.get(rawUnit)!;
      const orderIndex = nextOrderByUnit.get(unit) ?? 0;
      nextOrderByUnit.set(unit, orderIndex + 1);
      return { ...topic, unit, order_index: orderIndex };
    });
  };

  const persistSerializedTopics = async (orderedTopics: typeof topics, message = "Lesson order updated") => {
    const serialized = serializeTopics(orderedTopics);
    setTopics(serialized);
    const updates = serialized
      .filter((topic) => {
        const before = topics.find((item) => item.id === topic.id);
        return !before || before.unit !== topic.unit || before.order_index !== topic.order_index;
      })
      .map((topic) => backendApi.from("topics").update({ unit: topic.unit, order_index: topic.order_index } as any).eq("id", topic.id).then(({ error }) => {
        if (error) throw error;
      }));
    await Promise.all(updates);
    await refreshTopics();
    if (updates.length) toast.success(message);
    else toast.info("Lessons are already serialized");
  };

  const resequenceTopics = async (sourceTopics = topics, removedIds: string[] = [], message = "Lessons reserialized") => {
    const removed = new Set(removedIds);
    const nextTopics = sourceTopics
      .filter((topic) => !removed.has(topic.id))
      .sort((a, b) => a.unit === b.unit ? a.order_index - b.order_index : a.unit - b.unit);
    await persistSerializedTopics(nextTopics, message);
  };

  const handleSerializeLessons = async () => {
    setBulkBusy(true);
    try {
      await resequenceTopics(topics, [], "Lessons reserialized");
      setReserializeOpen(false);
    } catch (e: any) {
      toast.error(e.message || "Could not reserialize lessons");
    } finally {
      setBulkBusy(false);
    }
  };

  const splittableTopics = sortedTopics
    .map((t) => ({ topic: t, blocks: Array.isArray((t as any).content) ? (t as any).content.length : 0 }))
    .filter((x) => x.blocks >= 4)
    .sort((a, b) => b.blocks - a.blocks);

  const openReserializeDialog = () => {
    const largest = splittableTopics[0];
    if (largest) {
      setSplitTargetId(largest.topic.id);
      setReserializeTab(largest.blocks >= 12 ? "split" : "order");
    } else {
      setSplitTargetId("");
      setReserializeTab("order");
    }
    setReserializeOpen(true);
  };

  const runAiSplitSubmodules = async () => {
    if (!splitTargetId) {
      toast.error("Select a lesson with content blocks to split");
      return;
    }
    setSplitting(true);
    try {
      const targetNum = Number(splitCount);
      const { data, error } = await backendApi.functions.invoke("split-lesson-submodules", {
        body: {
          topicId: splitTargetId,
          ...(Number.isFinite(targetNum) && targetNum >= 2 ? { targetCount: targetNum } : {}),
          ...(splitInstruction.trim() ? { customInstruction: splitInstruction.trim() } : {}),
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      await refreshTopics();
      setReserializeOpen(false);
      toast.success(`Divided into ${data?.count || "multiple"} sub-modules covering all ${data?.totalBlocks || ""} blocks`);
    } catch (e: any) {
      toast.error(e.message || "Failed to split lesson into sub-modules");
    } finally {
      setSplitting(false);
    }
  };

  const commitUnitEdit = async (topic: typeof topics[number]) => {
    const raw = editingUnitValue.trim();
    setEditingUnitId(null);
    if (!raw) return;

    let nextUnit = topic.unit;
    let nextOrder = topic.order_index ?? 0;
    const singleMatch = raw.match(/^(\d+)$/);
    const pairMatch = raw.match(/^(\d+)\.(\d+)$/);
    if (singleMatch) {
      nextUnit = Number(singleMatch[1]);
      nextOrder = 0;
    } else if (pairMatch) {
      nextUnit = Number(pairMatch[1]);
      nextOrder = Number(pairMatch[2]);
    } else {
      toast.error("Enter a unit number like 1, 2, 3 or unit.lesson like 1.2");
      return;
    }

    if (nextUnit < 1) {
      toast.error("Unit number must be 1 or greater");
      return;
    }
    if (nextUnit === topic.unit && nextOrder === (topic.order_index ?? 0)) return;

    setTopics((prev) => prev.map((item) => item.id === topic.id ? { ...item, unit: nextUnit, order_index: nextOrder } : item));
    const { error } = await backendApi.from("topics").update({ unit: nextUnit, order_index: nextOrder } as any).eq("id", topic.id);
    if (error) {
      toast.error(error.message || "Could not update unit number");
      await refreshTopics();
      return;
    }
    toast.success(`Updated to ${nextUnit}.${nextOrder}`);
  };

  const handleLessonDragStart = (event: DragEvent<HTMLButtonElement>, topicId: string) => {
    setDraggingTopicId(topicId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", topicId);
  };

  const handleLessonDragOver = (event: DragEvent<HTMLTableRowElement>, topicId: string) => {
    if (bulkBusy || !draggingTopicId || draggingTopicId === topicId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverTopicId(topicId);
  };

  const handleLessonDrop = async (event: DragEvent<HTMLTableRowElement>, targetTopicId: string) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/plain") || draggingTopicId;
    setDraggingTopicId(null);
    setDragOverTopicId(null);
    if (!sourceId || sourceId === targetTopicId) return;

    const sourceTopic = sortedTopics.find((topic) => topic.id === sourceId);
    const targetTopic = sortedTopics.find((topic) => topic.id === targetTopicId);
    if (!sourceTopic || !targetTopic) return;

    const withoutSource = sortedTopics.filter((topic) => topic.id !== sourceId);
    const targetIndex = withoutSource.findIndex((topic) => topic.id === targetTopicId);
    if (targetIndex < 0) return;
    const movedTopic = { ...sourceTopic, unit: targetTopic.unit };
    const ordered = [
      ...withoutSource.slice(0, targetIndex),
      movedTopic,
      ...withoutSource.slice(targetIndex),
    ];

    setBulkBusy(true);
    try {
      await persistSerializedTopics(ordered, "Lesson moved and reserialized");
    } catch (e: any) {
      toast.error(e.message || "Could not move lesson");
      await refreshTopics();
    } finally {
      setBulkBusy(false);
    }
  };

  const generateOne = async (topicId: string) => {
    setGenerating(topicId);
    setFailedTopicIds((prev) => prev.filter((id) => id !== topicId));
    try {
      const { data, error } = await backendApi.functions.invoke("generate-lesson", {
        body: { topicId, style: genStyle, ...(activeGenInstruction ? { customInstruction: activeGenInstruction } : {}) },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setTopics((prev) => prev.map((item) => item.id === topicId ? { ...item, generation_status: "ready" } as any : item));
      toast.success("Lesson generated");
      await refreshTopics();
    } catch (e: any) {
      setFailedTopicIds((prev) => prev.includes(topicId) ? prev : [...prev, topicId]);
      toast.error(e.message || "Generation failed");
    } finally {
      setGenerating(null);
      setStoppingBatch(false);
      stopBatchRef.current = false;
    }
  };

  const stopGeneration = () => {
    stopBatchRef.current = true;
    setStoppingBatch(true);
    toast.info("Stopping generation…");
  };

  const generateTopicBatch = async (items: typeof topics, successMessage: string) => {
    stopBatchRef.current = false;
    setStoppingBatch(false);
    setBatchRunning(true);
    let completed = 0;
    let stopped = false;
    for (const t of items) {
      if (stopBatchRef.current) {
        stopped = true;
        break;
      }
      setGenerating(t.id);
      setFailedTopicIds((prev) => prev.filter((id) => id !== t.id));
      try {
        const { data, error } = await backendApi.functions.invoke("generate-lesson", {
          body: { topicId: t.id, style: genStyle, ...(activeGenInstruction ? { customInstruction: activeGenInstruction } : {}) },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        completed += 1;
        setTopics((prev) => prev.map((item) => item.id === t.id ? { ...item, generation_status: "ready" } as any : item));
      } catch (e: any) {
        setFailedTopicIds((prev) => prev.includes(t.id) ? prev : [...prev, t.id]);
        const message = e.message || "";
        if (message.includes("AI generation paused") || message.includes("API key") || message.includes("limit exceeded")) {
          toast.error(message);
          break;
        }
        toast.error(`Failed: ${t.title}`);
      }
      if (stopBatchRef.current) {
        stopped = true;
        break;
      }
    }
    setGenerating(null);
    setBatchRunning(false);
    setStoppingBatch(false);
    stopBatchRef.current = false;
    if (completed) {
      await refreshTopics();
      toast.success(stopped ? `Stopped (${completed} lesson${completed === 1 ? "" : "s"} generated)` : successMessage);
    } else if (stopped) {
      toast.info("Generation stopped");
    } else {
      toast.info("No lessons were generated");
    }
  };

  const generateAllRemaining = async (sourceTopics = topics) => {
    await generateTopicBatch(sourceTopics.filter(t => (t as any).generation_status !== "ready"), "Batch generation complete");
  };

  const generateSelected = async () => {
    if (!selectedTopics.length) return;
    await generateTopicBatch(selectedTopics, `Generated ${selectedTopics.length} selected lesson${selectedTopics.length === 1 ? "" : "s"}`);
  };

  const hasTranslation = (topic: typeof topics[number], languageCode = translationLanguage) =>
    normalizeTranslations((topic as any).translations).some((item) => item.languageCode === languageCode);

  const stopTranslation = () => {
    stopTranslationRef.current = true;
    setStoppingTranslation(true);
    toast.info("Stopping language generation…");
  };

  const translateTopicBatch = async (items: typeof topics, successMessage: string) => {
    if (translationLanguage === "en") {
      toast.error("Choose a non-English language");
      return;
    }
    if (!items.length) {
      toast.info("No lessons selected for this language");
      return;
    }

    stopTranslationRef.current = false;
    setStoppingTranslation(false);
    setTranslatingCourse(true);
    setTranslationDoneCount(0);
    setTranslationTotalCount(items.length);
    setFailedTranslationIds([]);
    let completed = 0;
    let stopped = false;
    try {
      for (const topic of items) {
        if (stopTranslationRef.current) {
          stopped = true;
          break;
        }
        setTranslatingTopicId(topic.id);
        try {
          const { data, error } = await backendApi.functions.invoke("translate-lesson", {
            body: {
              topicId: topic.id,
              languageCode: selectedLanguage.code,
              languageName: selectedLanguage.label,
              dir: selectedLanguage.dir || "ltr",
              customInstruction: translationPrompt.trim() || undefined,
            },
          });
          if (error) throw error;
          if (data?.error) throw new Error(data.error);
          completed += 1;
          setTranslationDoneCount(completed);
          setTopics((prev) =>
            prev.map((item) => {
              if (item.id !== topic.id) return item;
              const existing = normalizeTranslations((item as any).translations);
              const next = existing.some((tr) => tr.languageCode === selectedLanguage.code)
                ? existing
                : [...existing, { languageCode: selectedLanguage.code, languageName: selectedLanguage.label }];
              return { ...item, translations: next } as any;
            }),
          );
        } catch (e: any) {
          setFailedTranslationIds((prev) => (prev.includes(topic.id) ? prev : [...prev, topic.id]));
          const message = e.message || "";
          if (message.includes("AI generation paused") || message.includes("API key") || message.includes("limit exceeded")) {
            toast.error(message);
            break;
          }
          toast.error(`Language failed: ${topic.title}`);
        }
        if (stopTranslationRef.current) {
          stopped = true;
          break;
        }
      }
      if (completed) {
        await refreshTopics();
        toast.success(stopped ? `Stopped (${completed} of ${items.length} translated)` : successMessage);
      } else if (stopped) {
        toast.info("Language generation stopped");
      } else {
        toast.info("No language versions were generated");
      }
    } finally {
      setTranslatingTopicId(null);
      setTranslatingCourse(false);
      setStoppingTranslation(false);
      stopTranslationRef.current = false;
    }
  };

  const translateSelectedLessons = async () => {
    await translateTopicBatch(selectedTopics, `Generated ${selectedLanguage.label} for ${selectedTopics.length} selected lesson${selectedTopics.length === 1 ? "" : "s"}`);
  };

  const translateMissingLessons = async () => {
    const missing = topics.filter((topic) => !hasTranslation(topic));
    await translateTopicBatch(missing, `Generated missing ${selectedLanguage.label} lesson versions`);
  };

  const regenerateAllTranslations = async () => {
    await translateTopicBatch(topics, `Regenerated ${selectedLanguage.label} for all ${topics.length} lessons`);
  };

  const regenerateExistingTranslations = async () => {
    const existing = topics.filter((topic) => hasTranslation(topic));
    await translateTopicBatch(existing, `Regenerated ${selectedLanguage.label} for ${existing.length} existing lessons`);
  };

  const TRANSLATION_PRESETS = [
    { id: "terms_en", label: "Terms & terminology in English", text: "Keep all key terms, technical terminology, and acronyms in English." },
    { id: "headings_en", label: "Headings & points in English", text: "Keep all headings, section titles, and key point labels in English." },
    { id: "cholito", label: "Simple Cholito Bhasha", text: "Use simple, everyday, natural Cholito Bhasha (চলিত ভাষা) — avoid Sadhu Bhasha or complex words." },
    { id: "concise", label: "Short & easy", text: "Keep explanations short, clear, and easy for beginners to follow." },
  ];

  const toggleTranslationPreset = (snippet: string) => {
    setTranslationPrompt((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(snippet)) {
        return trimmed
          .replace(snippet, "")
          .replace(/\s{2,}/g, " ")
          .trim();
      }
      return trimmed ? `${trimmed} ${snippet}` : snippet;
    });
  };

  const editTopicMeta = async (topic: typeof topics[number]) => {
    const unitText = window.prompt("Unit number:", String(topic.unit));
    if (unitText === null) return;
    const orderText = window.prompt("Lesson index in this unit (0 for unit overview):", String(topic.order_index));
    if (orderText === null) return;
    const titleText = window.prompt("Lesson or unit title:", topic.title);
    if (titleText === null) return;
    const summaryText = window.prompt("Short summary:", topic.summary || "");
    if (summaryText === null) return;

    const unit = Number(unitText);
    const orderIndex = Number(orderText);
    if (!Number.isInteger(unit) || unit < 1) { toast.error("Unit must be a positive whole number"); return; }
    if (!Number.isInteger(orderIndex) || orderIndex < 0) { toast.error("Lesson index must be 0 or higher"); return; }
    if (!titleText.trim()) { toast.error("Title is required"); return; }

    const { error } = await backendApi.from("topics").update({
      unit,
      order_index: orderIndex,
      title: titleText.trim(),
      summary: summaryText.trim(),
    } as any).eq("id", topic.id);
    if (error) toast.error(error.message);
    else {
      toast.success(orderIndex === 0 ? "Unit title updated" : "Lesson indexing updated");
      const nextTopics = await refreshTopics();
      await resequenceTopics(nextTopics, [], "Lessons reserialized");
    }
  };

  const saveCourse = async () => {
    const { error } = await backendApi.from("courses").update({
      title, description, cover_emoji: emoji, tags,
    } as any).eq("id", course.id);
    if (error) toast.error(error.message); else toast.success("Course updated");
  };

  const addTag = () => {
    const v = tagInput.trim().toLowerCase();
    if (!v) return;
    if (tags.includes(v)) { setTagInput(""); return; }
    setTags([...tags, v]);
    setTagInput("");
  };
  const removeTag = (t: string) => setTags(tags.filter(x => x !== t));

  const addTopic = async (opts?: { aiGenerate?: boolean }) => {
    const titleIn = prompt("New lesson title:");
    if (!titleIn) return;
    const summaryIn = prompt("Short summary (optional):") || "";
    const unitIn = Number(prompt("Unit number:", String(nextUnitNumber)) || nextUnitNumber);
    try {
      const { data, error } = await backendApi.functions.invoke("create-topic", {
        body: { courseId: course.id, title: titleIn, summary: summaryIn, unit: unitIn, generate: !!opts?.aiGenerate },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const created = data.topic;
      const nextTopics = await refreshTopics();
      await resequenceTopics(nextTopics, [], "Lesson added and order updated");
      if (opts?.aiGenerate && created) {
        toast.info("Generating lesson with AI…");
        await generateOne(created.id);
      } else if (created) {
        nav(`/course/${course.slug}/topic/${created.slug}/edit`);
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to add lesson");
    }
  };

  const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || `lesson-${Date.now()}`;

  const parseBulkLessons = (text: string): BulkLessonInput[] => {
    const rows: BulkLessonInput[] = [];
    let unit = 1;

    text.split(/\r?\n/).forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) return;

      const unitMatch = line.match(/^(?:unit|chapter|section)\s*(\d+)\s*[:\-–—]?\s*(.*)$/i);
      if (unitMatch) {
        unit = Number(unitMatch[1]) || unit;
        return;
      }

      const clean = line.replace(/^[-*•]\s*/, "").replace(/^\d+[\.)]\s*/, "").trim();
      const [titlePart, ...summaryParts] = clean.split(/\s*(?:::|--)\s*/);
      const title = titlePart?.trim();
      if (title) rows.push({ unit, title, summary: summaryParts.join(" ").trim() });
    });

    return rows;
  };

  const readJsonString = (value: unknown) => typeof value === "string" ? value : value == null ? "" : String(value);

  const parseBulkJson = (text: string): BulkLessonInput[] => {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error("Bulk lesson JSON is not valid");
    }

    const root = payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : {};
    const rawUnits = Array.isArray(root.units) ? root.units : Array.isArray(root.toc) ? root.toc : [];
    const rawFlat = Array.isArray(root.lessons) ? root.lessons : Array.isArray(root.topics) ? root.topics : Array.isArray(payload) ? payload : [];

    if (rawUnits.length) {
      return rawUnits.flatMap((rawUnit, unitIndex) => {
        const unitObj = rawUnit && typeof rawUnit === "object" && !Array.isArray(rawUnit) ? rawUnit as Record<string, unknown> : {};
        const unit = Number(unitObj.unit) || unitIndex + 1;
        const rawLessons = Array.isArray(unitObj.lessons) ? unitObj.lessons : Array.isArray(unitObj.topics) ? unitObj.topics : [];
        return rawLessons.map((rawLesson): BulkLessonInput => {
          const lessonObj = rawLesson && typeof rawLesson === "object" && !Array.isArray(rawLesson) ? rawLesson as Record<string, unknown> : {};
          return {
            unit,
            title: (typeof rawLesson === "string" ? rawLesson : readJsonString(lessonObj.title)).trim(),
            summary: (typeof rawLesson === "string" ? "" : readJsonString(lessonObj.summary)).trim(),
          };
        });
      }).filter((lesson) => lesson.title);
    }

    return rawFlat.map((rawLesson): BulkLessonInput => {
      const lessonObj = rawLesson && typeof rawLesson === "object" && !Array.isArray(rawLesson) ? rawLesson as Record<string, unknown> : {};
      return {
        unit: Number(lessonObj.unit) || 1,
        title: (typeof rawLesson === "string" ? rawLesson : readJsonString(lessonObj.title)).trim(),
        summary: (typeof rawLesson === "string" ? "" : readJsonString(lessonObj.summary)).trim(),
      };
    }).filter((lesson) => lesson.title);
  };

  const createBulkLessons = async () => {
    let parsed: BulkLessonInput[];
    try {
      parsed = bulkMode === "json" ? parseBulkJson(bulkJson.trim()) : parseBulkLessons(bulkText.trim());
    } catch (e: any) {
      toast.error(e.message || "Could not read lesson input");
      return;
    }

    if (!parsed.length) {
      toast.error("Add at least one lesson title");
      return;
    }

    setBulkBusy(true);
    try {
      const existingByUnit = topics.reduce<Record<number, number>>((acc, topic) => {
        acc[topic.unit] = Math.max(acc[topic.unit] ?? -1, topic.order_index ?? -1);
        return acc;
      }, {});
      const nextByUnit = { ...existingByUnit };
      const seenSlugs = new Set(topics.map((topic) => topic.slug));

      const rows = parsed.map((lesson, index) => {
        const base = `${course.slug}-${slugify(lesson.title)}`;
        let slug = base;
        let suffix = 2;
        while (seenSlugs.has(slug)) slug = `${base}-${suffix++}`;
        seenSlugs.add(slug);
        nextByUnit[lesson.unit] = (nextByUnit[lesson.unit] ?? -1) + 1;

        return {
          course_id: course.id,
          slug,
          unit: lesson.unit,
          order_index: nextByUnit[lesson.unit],
          title: lesson.title,
          summary: lesson.summary,
          content: [],
          quiz: [],
          generation_status: "ready",
        };
      });

      const { error } = await backendApi.from("topics").insert(rows as any);
      if (error) throw error;
      toast.success(`Added ${rows.length} lesson${rows.length === 1 ? "" : "s"}`);
      setBulkText("");
      setBulkJson("");
      setBulkOpen(false);
      const nextTopics = await refreshTopics();
      await resequenceTopics(nextTopics, [], "Lessons added and reserialized");
    } catch (e: any) {
      toast.error(e.message || "Bulk lesson creation failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const deleteTopic = async (id: string, t: string) => {
    if (!confirm(`Delete lesson "${t}"?`)) return;
    const { error } = await backendApi.from("topics").delete().eq("id", id);
    if (error) toast.error(error.message); else {
      await resequenceTopics(topics, [id]);
      setSelectedIds((ids) => ids.filter((selectedId) => selectedId !== id));
      toast.success("Deleted");
      refreshTopics();
    }
  };

  const deleteSelected = async () => {
    if (!selectedTopics.length) return;
    if (!confirm(`Delete ${selectedTopics.length} selected lesson${selectedTopics.length === 1 ? "" : "s"}?`)) return;
    setBulkBusy(true);
    try {
      for (const topic of selectedTopics) {
        const { error } = await backendApi.from("topics").delete().eq("id", topic.id);
        if (error) throw error;
      }
      await resequenceTopics(topics, selectedTopics.map((topic) => topic.id));
      setSelectedIds([]);
      toast.success(`Deleted ${selectedTopics.length} lesson${selectedTopics.length === 1 ? "" : "s"}`);
      await refreshTopics();
    } catch (e: any) {
      toast.error(e.message || "Bulk delete failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelection = (topicId: string) => {
    setSelectedIds((ids) => ids.includes(topicId) ? ids.filter((id) => id !== topicId) : [...ids, topicId]);
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : topics.map((topic) => topic.id));
  };

  const handleReFile = async (file: File) => {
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
      setReRawText(text);
      toast.success(`Extracted ${text.length.toLocaleString()} characters`);
    } catch (e: any) {
      toast.error(e.message || "Could not read file");
    }
  };

  const reuploadSource = async () => {
    if (!reDocsUrl.trim() && !reRawText.trim()) { toast.error("Provide a Google Docs URL, paste text, or upload a file"); return; }
    setReUploading(true);
    try {
      const { data, error } = await backendApi.functions.invoke("update-course-source", {
        body: {
          courseId: course.id,
          docsUrl: reDocsUrl.trim() || undefined,
          rawText: reRawText.trim() || undefined,
          resetLessons,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success(`Source updated (${data.sourceLength.toLocaleString()} chars${data.attempts > 1 ? `, ${data.attempts} attempts` : ""})`);
      setReDocsUrl(""); setReRawText("");
      const nextTopics = await refreshTopics();
      if (resetLessons) {
        toast.info("Re-running generation for all lessons…");
        await generateAllRemaining(nextTopics);
      }
    } catch (e: any) {
      toast.error(e.message || "Re-upload failed");
    } finally { setReUploading(false); }
  };
  const downloadBase64 = (base64: string, mime: string, filename: string) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const setExportOption = (key: keyof ExportOptions, value: boolean) => {
    setExportOptions((current) => ({ ...current, [key]: value }));
  };

  const exportCourse = async (format: "docs" | "pdf") => {
    setExporting(true);
    try {
      const { data, error } = await backendApi.functions.invoke("export-course", { body: { courseId: course.id, options: exportOptions } });
      if (error) throw error;
      if (data?.url) {
        window.open(data.url, "_blank");
      } else {
        const baseName = data?.filename || course.slug || "course";
        const docExtension = data?.docExtension || "docx";
        const docMime = data?.docMime || "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (format === "docs") {
          if (!data?.docx) throw new Error("Docs export was not returned");
          downloadBase64(data.docx, docMime, `${baseName}.${docExtension}`);
          toast.success("Downloaded Google Docs file");
        } else {
          if (!data?.pdf) throw new Error("PDF export was not returned");
          downloadBase64(data.pdf, "application/pdf", `${baseName}.pdf`);
          toast.success("Downloaded PDF");
        }
        setExportDrawerOpen(false);
      }
    } catch (e: any) { toast.error(e.message || "Export failed"); }
    finally { setExporting(false); }
  };

  return (
    <div className="container max-w-4xl py-8">
      <Button asChild variant="ghost" size="sm" className="mb-3">
        <Link to={`/course/${course.slug}`}><ArrowLeft className="h-4 w-4 mr-1" /> Back to course</Link>
      </Button>

      <div className="mb-5 rounded-2xl border border-border/70 bg-background/80 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-xl shadow-sm">
              {emoji || "📘"}
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold truncate">{title || "Manage Course"}</h1>
              <p className="text-xs text-muted-foreground">Compact workspace · {topics.length} lessons · {ready} ready</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setDetailsOpen(true)}>
              <Edit3 className="h-3.5 w-3.5" /> Details
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setSourceOpen(true)}>
              <Upload className="h-3.5 w-3.5" /> Source
            </Button>
            {topics.length > 0 && (
              <>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setDuplicatesOpen(true)}>
                  <SearchCheck className="h-3.5 w-3.5" /> Duplicates
                </Button>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setLanguagesOpen(true)}>
                  <Languages className="h-3.5 w-3.5" /> Languages
                </Button>
              </>
            )}
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setExportDrawerOpen(true)}>
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
            <Button asChild variant="ghost" size="icon" title="Course settings">
              <Link to={`/course/${course.slug}/settings`}><Settings className="h-4 w-4" /></Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Generation progress */}
      {topics.length > 0 && (
        <div className="glass rounded-2xl p-4 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
            <div>
              <div className="font-display font-bold flex items-center gap-2">
                <Sparkles className={`h-4 w-4 text-primary ${batchRunning || generating ? "animate-pulse" : ""}`} /> AI Generation Progress
              </div>
              <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5">
                <span>{ready} of {topics.length} lessons ready</span>
                <span>· {pending} pending</span>
                {failedTopicIds.length > 0 && (
                  <span className="text-red-500 font-medium">· {failedTopicIds.length} failed</span>
                )}
                <span>· Style: <span className="font-medium text-foreground">{activeGenStyle.label}</span></span>
                {generating && (
                  <span className="text-blue-600 font-medium">
                    · Generating: {topics.find((t) => t.id === generating)?.title || "lesson"}…
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setGenSettingsOpen(true)}
                title="Generation style settings"
                aria-label="Generation style settings"
                disabled={batchRunning}
              >
                <Settings className="h-4 w-4" />
              </Button>
              {pending > 0 && (
                <Button onClick={() => generateAllRemaining()} variant="hero" size="sm" disabled={batchRunning}>
                  {batchRunning ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Generating…</> : <><Zap className="h-4 w-4 mr-1" /> Generate all remaining</>}
                </Button>
              )}
              {(batchRunning || generating) && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={stopGeneration}
                  disabled={stoppingBatch}
                  title="Stop batch generation"
                >
                  <Square className="h-3.5 w-3.5 mr-1 fill-current" />
                  {stoppingBatch ? "Stopping…" : "Stop"}
                </Button>
              )}
            </div>
          </div>
          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted/60 gap-px"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            {sortedTopics.map((t) => {
              const isCurrent = generating === t.id;
              const isFailed = failedTopicIds.includes(t.id);
              const isDone = (t as any).generation_status === "ready";
              const barColor = isCurrent
                ? "bg-blue-400 animate-pulse"
                : isFailed
                  ? "bg-red-500"
                  : isDone
                    ? "bg-blue-600"
                    : "bg-muted";
              const stateLabel = isCurrent ? "Generating" : isFailed ? "Failed" : isDone ? "Ready" : "Pending";
              return (
                <div
                  key={t.id}
                  title={`${t.unit}.${t.order_index} ${t.title} — ${stateLabel}`}
                  className={`flex-1 h-full transition-colors duration-300 ${barColor}`}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Generation Style Dialog */}
      <Dialog open={genSettingsOpen} onOpenChange={setGenSettingsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-primary" /> Generation Style
            </DialogTitle>
            <DialogDescription>
              Choose how AI should write lessons when generating.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 max-h-[60vh] overflow-y-auto pr-1">
            {GENERATION_STYLES.map((option) => {
              const selected = genStyle === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setGenStyle(option.id)}
                  className={`text-left rounded-xl border p-3 transition ${selected ? "border-primary bg-primary/10" : "border-border/70 hover:bg-muted/40"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm">{option.label}</span>
                    {selected && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                </button>
              );
            })}
            {genStyle === "custom" && (
              <div className="pt-1">
                <Label className="text-xs">Custom generation instructions</Label>
                <Textarea
                  rows={3}
                  value={genCustomStyle}
                  onChange={(e) => setGenCustomStyle(e.target.value)}
                  placeholder="Describe the exact tone, format, or structure you want…"
                  className="mt-1 text-xs"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="hero" onClick={() => setGenSettingsOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Cleanup Dialog */}
      <Dialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SearchCheck className="h-4 w-4 text-primary" /> Duplicate concept cleanup
            </DialogTitle>
            <DialogDescription>
              Compare repeated explanations across units and select which blocks to keep or delete.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium">Compare units:</span>
              <Button variant={selectedDuplicateUnits.length === units.length ? "secondary" : "outline"} size="sm" onClick={selectAllDuplicateUnits} disabled={!units.length}>
                All
              </Button>
              {units.map((unit) => (
                <Button
                  key={unit}
                  variant={selectedDuplicateUnits.includes(unit) ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => toggleDuplicateUnit(unit)}
                >
                  {unit}
                </Button>
              ))}
            </div>
            <Button onClick={scanDuplicateConcepts} variant="hero" size="sm" disabled={duplicateScanning} className="w-fit">
              {duplicateScanning ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
              Scan selected units
            </Button>
          </div>
          {duplicateGroups.length > 0 && (
            <div className="space-y-3 mt-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs text-muted-foreground">{duplicateGroups.length} repeated concept group{duplicateGroups.length === 1 ? "" : "s"} marked</div>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={!!duplicateDeleting}
                  onClick={() => {
                    if (confirm("Delete all AI-marked duplicate blocks? Kept blocks will remain.")) {
                      deleteDuplicateBlocks(duplicateGroups.flatMap(group => group.items), "all");
                    }
                  }}
                >
                  {duplicateDeleting === "all" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Trash2 className="h-4 w-4 mr-1" />}
                  Accept all deletions
                </Button>
              </div>
              {duplicateGroups.map(group => (
                <div key={group.id} className="rounded-xl border border-border/60 bg-background/40 p-3">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <div className="font-medium text-sm">{group.concept}</div>
                      {group.reason && <div className="text-xs text-muted-foreground mt-0.5">{group.reason}</div>}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!!duplicateDeleting}
                      onClick={() => deleteDuplicateBlocks(group.items, group.id)}
                      title="Accept this group and delete marked repeats"
                    >
                      {duplicateDeleting === group.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4 text-destructive" />}
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {group.items.map(item => {
                      const lesson = topics.find(t => t.id === item.topicId);
                      const block = lesson && Array.isArray((lesson as any).content) ? (lesson as any).content[item.blockIndex] : null;
                      return (
                        <div key={`${item.topicId}-${item.blockIndex}`} className={`rounded-lg border p-2 ${item.role === "delete" ? "border-destructive/40 bg-destructive/5" : "border-primary/30 bg-primary/5"}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-mono">
                              {lesson ? `${lesson.unit}.${lesson.order_index} ${lesson.title}` : "Missing lesson"} · block {item.blockIndex + 1}
                            </div>
                            <span className={`text-[10px] uppercase tracking-wide ${item.role === "delete" ? "text-destructive" : "text-primary"}`}>
                              {item.role === "delete" ? "Delete" : "Keep"}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">{blockPreview(block) || item.note || "No preview available"}</div>
                          {item.note && <div className="text-[10px] text-muted-foreground mt-1">{item.note}</div>}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <ToolButton
                              label={item.role === "keep" ? "Kept" : "Keep this block"}
                              variant={item.role === "keep" ? "secondary" : "outline"}
                              size="icon"
                              onClick={() => toggleDuplicateItemRole(group.id, item.topicId, item.blockIndex, "keep")}
                              disabled={!!duplicateDeleting}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </ToolButton>
                            <ToolButton
                              label={item.role === "delete" ? "Marked for delete" : "Mark this block for deletion"}
                              variant={item.role === "delete" ? "destructive" : "outline"}
                              size="icon"
                              onClick={() => toggleDuplicateItemRole(group.id, item.topicId, item.blockIndex, "delete")}
                              disabled={!!duplicateDeleting}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </ToolButton>
                            {item.role === "delete" && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-destructive"
                                disabled={!!duplicateDeleting}
                                onClick={() => deleteDuplicateBlocks([item], `${item.topicId}:${item.blockIndex}`)}
                              >
                                <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete now
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Course Details Dialog */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Course details</DialogTitle>
            <DialogDescription>Edit course title, emoji, description, and tags.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid sm:grid-cols-[1fr_100px] gap-3">
              <div>
                <Label>Title</Label>
                <Input value={title} onChange={e => setTitle(e.target.value)} />
              </div>
              <div>
                <Label>Emoji</Label>
                <Input value={emoji} onChange={e => setEmoji(e.target.value)} maxLength={2} className="text-center text-xl" />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} />
            </div>
            <div>
              <Label className="flex items-center gap-1"><Tag className="h-3 w-3" /> Tags</Label>
              <div className="flex flex-wrap gap-1.5 mt-2 mb-2 min-h-[24px]">
                {tags.length === 0 && <span className="text-xs text-muted-foreground">No tags yet.</span>}
                {tags.map(t => (
                  <span key={t} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs border border-primary/30">
                    #{t}
                    <button onClick={() => removeTag(t)} className="hover:text-destructive"><X className="h-3 w-3" /></button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={tagInput}
                  onChange={e => setTagInput(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }}
                  placeholder="Add a tag and press Enter"
                />
                <Button type="button" variant="neon" onClick={addTag}><Plus className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDetailsOpen(false)}>Close</Button>
            <Button onClick={async () => { await saveCourse(); setDetailsOpen(false); }} variant="hero"><Save className="h-4 w-4 mr-1" /> Save course</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export Drawer */}
      <Drawer open={exportDrawerOpen} onOpenChange={setExportDrawerOpen}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-md p-4">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle>Download course</DrawerTitle>
              <DrawerDescription>
                Export all lesson content, quizzes, and tagged PYQs.
              </DrawerDescription>
            </DrawerHeader>
            <div className="grid gap-3 pb-3">
              <div className="grid gap-3 rounded-md border border-border/70 p-3">
                <Label className="text-xs font-semibold">Include content</Label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={exportOptions.includeImages} onCheckedChange={(checked) => setExportOption("includeImages", Boolean(checked))} />
                  Images
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={exportOptions.includeGraphs} onCheckedChange={(checked) => setExportOption("includeGraphs", Boolean(checked))} />
                  Graphs and charts
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={exportOptions.includeCode} onCheckedChange={(checked) => setExportOption("includeCode", Boolean(checked))} />
                  Code blocks
                </label>
              </div>
              <Button onClick={() => exportCourse("docs")} variant="hero" disabled={exporting} className="justify-start gap-2">
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                Download as Google Docs
              </Button>
              <Button onClick={() => exportCourse("pdf")} variant="outline" disabled={exporting} className="justify-start gap-2">
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileJson className="h-4 w-4" />}
                Download as PDF
              </Button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Re-upload Source Dialog */}
      <Dialog open={sourceOpen} onOpenChange={setSourceOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-primary" /> Re-upload source
            </DialogTitle>
            <DialogDescription>
              Replace this course's source material from a URL, file, or raw text.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs flex items-center gap-1"><FileText className="h-3 w-3" /> Google Docs / PDF URL</Label>
              <Input value={reDocsUrl} onChange={e => setReDocsUrl(e.target.value)} placeholder="https://docs.google.com/document/d/..." className="mt-1" />
            </div>
            <div className="text-center text-xs text-muted-foreground">— or —</div>
            <div>
              <Label className="text-xs">Upload .txt / .md / .pdf / .docx</Label>
              <Input type="file" accept=".txt,.md,.pdf,.docx" onChange={e => e.target.files?.[0] && handleReFile(e.target.files[0])} className="mt-1" />
            </div>
            <div className="text-center text-xs text-muted-foreground">— or —</div>
            <div>
              <Label className="text-xs">Paste raw text</Label>
              <Textarea rows={4} value={reRawText} onChange={e => setReRawText(e.target.value)} placeholder="Paste new course material here…" className="mt-1 font-mono text-xs" />
            </div>
            <label className="flex items-center gap-2 pt-1 text-sm cursor-pointer">
              <input type="checkbox" checked={resetLessons} onChange={e => setResetLessons(e.target.checked)} className="h-4 w-4 accent-primary" />
              Reset all lessons and re-run AI generation with the new source
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSourceOpen(false)}>Cancel</Button>
            <Button onClick={async () => { await reuploadSource(); setSourceOpen(false); }} variant="hero" disabled={reUploading || batchRunning}>
              {reUploading ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Re-uploading…</> : <><Upload className="h-4 w-4 mr-1" /> Re-upload{resetLessons ? " & regenerate" : ""}</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Course Language Dialog */}
      <Dialog open={languagesOpen} onOpenChange={setLanguagesOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-primary" /> Course language generation
            </DialogTitle>
            <DialogDescription>
              {translatedCount} of {topics.length} lessons have {selectedLanguage.label} · {missingTranslationCount} missing
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Target language</Label>
              <Select
                value={translationLanguage}
                onValueChange={(val) => {
                  setTranslationLanguage(val);
                  if (!translatingCourse) {
                    setTranslationTotalCount(0);
                    setTranslationDoneCount(0);
                    setFailedTranslationIds([]);
                  }
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Language" />
                </SelectTrigger>
                <SelectContent>
                  {LESSON_LANGUAGES.filter((language) => language.code !== "en").map((language) => (
                    <SelectItem key={language.code} value={language.code}>
                      {language.label} - {language.nativeLabel}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Quick prompt presets (click to add/remove)</Label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {TRANSLATION_PRESETS.map((preset) => {
                  const active = translationPrompt.includes(preset.text);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => toggleTranslationPreset(preset.text)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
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
            </div>
            <div>
              <Label className="text-xs">Optional language instruction</Label>
              <Textarea
                rows={2}
                value={translationPrompt}
                onChange={(e) => setTranslationPrompt(e.target.value)}
                placeholder="Example: keep key technical terms in English with simple Cholito Bhasha explanations"
                className="mt-1 text-xs"
              />
            </div>

            {(translatingCourse || translationTotalCount > 0) && (
              <div className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium">
                    {translatingCourse
                      ? `Translating ${translationDoneCount} / ${translationTotalCount}…`
                      : `Completed ${translationDoneCount} / ${translationTotalCount}`}
                  </span>
                  {failedTranslationIds.length > 0 && (
                    <span className="text-red-500 font-medium">{failedTranslationIds.length} failed</span>
                  )}
                </div>
                {translatingTopicId && (
                  <div className="truncate text-[11px] text-blue-600 font-medium">
                    Current: {topics.find((t) => t.id === translatingTopicId)?.title || "lesson"}
                  </div>
                )}
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted gap-px">
                  {sortedTopics.map((t) => {
                    const isCur = translatingTopicId === t.id;
                    const isFail = failedTranslationIds.includes(t.id);
                    const isReady = hasTranslation(t);
                    const cls = isCur
                      ? "bg-blue-400 animate-pulse"
                      : isFail
                        ? "bg-red-500"
                        : isReady
                          ? "bg-blue-600"
                          : "bg-muted-foreground/20";
                    return <div key={t.id} className={`h-full flex-1 ${cls}`} title={t.title} />;
                  })}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="flex-wrap gap-2 sm:gap-2">
            {translatingCourse && (
              <Button
                type="button"
                variant="destructive"
                onClick={stopTranslation}
                disabled={stoppingTranslation}
              >
                <Square className="h-3.5 w-3.5 mr-1 fill-current" />
                {stoppingTranslation ? "Stopping…" : "Stop"}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={translateMissingLessons}
              disabled={!missingTranslationCount || translatingCourse || batchRunning || bulkBusy}
            >
              {translatingCourse ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Languages className="h-4 w-4 mr-1" />}
              Generate missing
            </Button>
            <Button
              variant="outline"
              onClick={regenerateExistingTranslations}
              disabled={!translatedCount || translatingCourse || batchRunning || bulkBusy}
              title={`Regenerate ${selectedLanguage.label} for the ${translatedCount} already-generated lessons`}
            >
              {translatingCourse ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
              Regenerate existing ({translatedCount})
            </Button>
            <Button
              variant="outline"
              onClick={regenerateAllTranslations}
              disabled={!topics.length || translatingCourse || batchRunning || bulkBusy}
              title={`Regenerate ${selectedLanguage.label} for all lessons (overwrites existing)`}
            >
              {translatingCourse ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
              Regenerate all
            </Button>
            <Button
              variant="hero"
              onClick={translateSelectedLessons}
              disabled={!selectedTopics.length || translatingCourse || batchRunning || bulkBusy}
            >
              {translatingCourse ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
              Generate selected
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div id="lesson-generation" className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">Lessons ({topics.length})</h2>
          <div className="text-xs text-muted-foreground mt-1">
            {selectedIds.length ? `${selectedIds.length} selected` : "Use the grip handle to reorder lessons"}
          </div>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/50 p-1.5">
          <ToolButton label={allSelected ? "Clear selection" : "Select all lessons"} onClick={toggleSelectAll} variant="ghost" size="icon">
            {allSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
          </ToolButton>
          <ToolButton label="Bulk lesson input" onClick={() => setBulkOpen(true)} variant="ghost" size="icon">
            <Layers3 className="h-4 w-4" />
          </ToolButton>
          <ToolButton label="Reserialize & AI Split" onClick={openReserializeDialog} variant="ghost" size="icon" disabled={bulkBusy || splitting}>
            {bulkBusy || splitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </ToolButton>
          <ToolButton label="Add empty lesson" onClick={() => addTopic({ aiGenerate: false })} variant="ghost" size="icon">
            <Plus className="h-4 w-4" />
          </ToolButton>
          <div className="mx-1 h-6 w-px bg-border" />
          <ToolButton label={selectedIds.length ? `Generate selected (${selectedIds.length})` : "Select lessons to generate"} onClick={generateSelected} variant="neon" size="icon" disabled={!selectedIds.length || batchRunning || bulkBusy}>
            {batchRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          </ToolButton>
          <ToolButton label={selectedIds.length ? `Delete selected (${selectedIds.length})` : "Select lessons to delete"} onClick={deleteSelected} variant="destructive" size="icon" disabled={!selectedIds.length || batchRunning || bulkBusy}>
            <Trash2 className="h-4 w-4" />
          </ToolButton>
        </div>
      </div>

      <Dialog open={reserializeOpen} onOpenChange={setReserializeOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-primary" /> Reserialize & AI Split
            </DialogTitle>
            <DialogDescription>
              Re-number lessons sequentially or let AI analyze a large module (e.g. 52 blocks) and divide it into sub-modules.
            </DialogDescription>
          </DialogHeader>
          <Tabs value={reserializeTab} onValueChange={(v) => setReserializeTab(v as "order" | "split")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="order">Reserialize Order</TabsTrigger>
              <TabsTrigger value="split">
                AI Split Sub-Modules {splittableTopics.some((x) => x.blocks >= 12) ? `(${splittableTopics.filter((x) => x.blocks >= 12).length})` : ""}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="order" className="space-y-4 pt-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Re-numbers lessons inside each unit sequentially (1.0, 1.1, 1.2…) based on their current order in the table.
              </p>
              <div className="flex justify-end">
                <Button onClick={handleSerializeLessons} variant="hero" disabled={bulkBusy}>
                  {bulkBusy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
                  Reserialize lessons
                </Button>
              </div>
            </TabsContent>
            <TabsContent value="split" className="space-y-3 pt-3">
              {splittableTopics.length > 0 ? (
                <>
                  <div>
                    <Label className="text-xs">Select oversized module / lesson to divide</Label>
                    <Select value={splitTargetId} onValueChange={setSplitTargetId}>
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Choose a lesson" />
                      </SelectTrigger>
                      <SelectContent>
                        {splittableTopics.map(({ topic, blocks }) => (
                          <SelectItem key={topic.id} value={topic.id}>
                            {topic.unit}.{topic.order_index} {topic.title} ({blocks} blocks)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="text-xs">Sub-modules count (optional)</Label>
                      <Input
                        type="number"
                        min={2}
                        max={15}
                        value={splitCount}
                        onChange={(e) => setSplitCount(e.target.value)}
                        placeholder="Auto (AI decides)"
                        className="mt-1 h-9 text-xs"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Optional split instruction</Label>
                      <Input
                        value={splitInstruction}
                        onChange={(e) => setSplitInstruction(e.target.value)}
                        placeholder="e.g. Split by major topic"
                        className="mt-1 h-9 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end pt-1">
                    <Button onClick={runAiSplitSubmodules} variant="hero" disabled={splitting || !splitTargetId}>
                      {splitting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
                      {splitting ? "Analyzing & splitting…" : "Analyze & Split into Sub-Modules"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No lessons with at least 4 blocks found yet.
                </div>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Bulk lesson input</DialogTitle>
            <DialogDescription>
              Paste one lesson per line. Use unit headings like "Unit 2: Networks"; add summaries with "::" or "--".
            </DialogDescription>
          </DialogHeader>
          <Tabs value={bulkMode} onValueChange={(value) => setBulkMode(value as "outline" | "json")}>
            <TabsList>
              <TabsTrigger value="outline">Outline</TabsTrigger>
              <TabsTrigger value="json">JSON</TabsTrigger>
            </TabsList>
            <TabsContent value="outline" className="mt-3">
              <Textarea
                rows={12}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="font-mono text-xs"
                placeholder={"Unit 1: Fundamentals\n1. Introduction :: Overview and outcomes\n2. Core concepts\n\nUnit 2: Practice\n- Worked examples -- Step-by-step cases"}
              />
            </TabsContent>
            <TabsContent value="json" className="mt-3">
              <Textarea
                rows={12}
                value={bulkJson}
                onChange={(e) => setBulkJson(e.target.value)}
                className="font-mono text-xs"
                placeholder='{"units":[{"unit":1,"lessons":[{"title":"Introduction","summary":"Overview"}]},{"unit":2,"lessons":["Practice cases"]}]}'
              />
            </TabsContent>
          </Tabs>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBulkOpen(false)} disabled={bulkBusy}>Cancel</Button>
            <Button variant="hero" onClick={createBulkLessons} disabled={bulkBusy}>
              {bulkBusy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : bulkMode === "json" ? <FileJson className="h-4 w-4 mr-1" /> : <Layers3 className="h-4 w-4 mr-1" />}
              Add lessons
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      <div className="glass rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs font-mono text-muted-foreground uppercase">
            <tr>
              <th className="p-3 w-10"></th>
              <th className="text-left p-3 w-10">
                <Checkbox checked={allSelected} onCheckedChange={toggleSelectAll} aria-label="Select all lessons" />
              </th>
              <th className="text-left p-3">Unit</th>
              <th className="text-left p-3">Title</th>
              <th className="text-left p-3">Status</th>
              <th className="text-left p-3">Language</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {sortedTopics.map(t => {
              const status = (t as any).generation_status || "ready";
              const isReady = status === "ready";
              const isGen = generating === t.id;
              const blockCount = Array.isArray((t as any).content) ? (t as any).content.length : 0;
              const translated = hasTranslation(t);
              return (
                <tr
                  key={t.id}
                  onDragOver={(event) => handleLessonDragOver(event, t.id)}
                  onDrop={(event) => handleLessonDrop(event, t.id)}
                  onDragLeave={() => setDragOverTopicId((id) => id === t.id ? null : id)}
                  className={`border-t border-border/50 transition ${draggingTopicId === t.id ? "opacity-45" : dragOverTopicId === t.id ? "bg-primary/10 ring-1 ring-inset ring-primary/30" : "hover:bg-muted/20"}`}
                >
                  <td className="p-3 pr-0 align-middle">
                    <button
                      type="button"
                      draggable={!bulkBusy}
                      onDragStart={(event) => handleLessonDragStart(event, t.id)}
                      onDragEnd={() => {
                        setDraggingTopicId(null);
                        setDragOverTopicId(null);
                      }}
                      className="inline-flex h-8 w-8 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
                      title="Drag to reorder"
                      aria-label={`Drag ${t.title} to reorder`}
                      disabled={bulkBusy}
                    >
                      <GripVertical className="h-4 w-4" />
                    </button>
                  </td>
                  <td className="p-3">
                    <Checkbox checked={selectedIds.includes(t.id)} onCheckedChange={() => toggleSelection(t.id)} aria-label={`Select ${t.title}`} />
                  </td>
                  <td className="p-3 font-mono">
                    {editingUnitId === t.id ? (
                      <Input
                        autoFocus
                        value={editingUnitValue}
                        onChange={(e) => setEditingUnitValue(e.target.value)}
                        onBlur={() => commitUnitEdit(t)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitUnitEdit(t);
                          } else if (e.key === "Escape") {
                            setEditingUnitId(null);
                          }
                        }}
                        className="h-7 w-16 px-2 font-mono text-xs"
                        placeholder="1.0"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUnitId(t.id);
                          setEditingUnitValue(`${t.unit}.${t.order_index}`);
                        }}
                        className="rounded px-1.5 py-0.5 text-left hover:bg-muted hover:text-primary transition"
                        title="Click to edit unit/lesson number (e.g. 1, 2, 3 or 1.2)"
                      >
                        {t.unit}.{t.order_index}
                      </button>
                    )}
                  </td>
                  <td className="p-3">
                    {t.title}
                    <div className="text-[10px] text-muted-foreground">{blockCount} blocks</div>
                  </td>
                  <td className="p-3">
                    {isGen ? (
                      <span className="inline-flex items-center gap-1 text-xs text-blue-600 font-medium"><Loader2 className="h-3 w-3 animate-spin" /> Generating…</span>
                    ) : failedTopicIds.includes(t.id) ? (
                      <span className="inline-flex items-center gap-1 text-xs text-red-500 font-medium">✕ Failed</span>
                    ) : isReady ? (
                      <span className="inline-flex items-center gap-1 text-xs text-blue-600"><CheckCircle2 className="h-3 w-3" /> Ready</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">⏳ Pending</span>
                    )}
                  </td>
                  <td className="p-3">
                    {translated ? (
                      <span className="inline-flex items-center gap-1 text-xs text-primary"><CheckCircle2 className="h-3 w-3" /> {selectedLanguage.label}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">Missing</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/40 p-1">
                      <ToolButton label={isReady ? "Regenerate lesson with AI" : "Generate lesson with AI"} variant="ghost" size="icon" disabled={isGen || batchRunning} onClick={() => generateOne(t.id)}>
                        {isGen ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      </ToolButton>
                      <ToolButton label="Edit unit, index, title, and summary" variant="ghost" size="icon" onClick={() => editTopicMeta(t)}>
                        <SearchCheck className="h-4 w-4" />
                      </ToolButton>
                      <ToolButton label="Edit lesson" asChild variant="ghost" size="icon">
                        <Link to={`/course/${course.slug}/topic/${t.slug}/edit`}><Edit3 className="h-4 w-4" /></Link>
                      </ToolButton>
                      <ToolButton label="Delete lesson" variant="ghost" size="icon" onClick={() => deleteTopic(t.id, t.title)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </ToolButton>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
