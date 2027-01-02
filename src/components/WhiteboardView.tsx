import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Clock, Eraser, HelpCircle, PenTool, XCircle } from "lucide-react";
import type { WhiteboardFont, WhiteboardSurface } from "@/lib/appSettings";

export interface WhiteboardItem {
  heading?: string;
  body: string;
  fullText: string;
  isKeyPoint?: boolean;
  kind?: "point" | "table" | "list" | "mcq";
  bullets?: string[];
  tableHeaders?: string[];
  tableRows?: string[][];
  mcqQuestion?: string;
  mcqOptions?: string[];
  mcqAnswerIndex?: number;
  mcqAnswerText?: string;
}

export function formatTableRowSpeech(row: string[], headers?: string[]): string {
  const cells = row
    .map((c, idx) => ({
      cell: String(c || "").trim(),
      header: headers && headers[idx] ? String(headers[idx]).trim() : "",
    }))
    .filter((x) => x.cell);

  if (!cells.length) return "";
  if (headers && headers.length > 0 && cells.some((x) => x.header)) {
    const parts = cells.map((x) => (x.header ? `${x.header} is ${x.cell}` : x.cell));
    if (parts.length === 1) return parts[0];
    return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
  }
  return cells.map((x) => x.cell).join(" — ");
}

const FONT_FAMILY_MAP: Record<WhiteboardFont, string> = {
  handwriting: "'Patrick Hand', 'Caveat', cursive",
  roboto: "'Roboto', ui-sans-serif, system-ui, sans-serif",
  times: "'Times New Roman', Times, serif",
  georgia: "Georgia, 'Times New Roman', serif",
};

interface WhiteboardViewProps {
  title: string;
  eyebrow?: string;
  items: WhiteboardItem[];
  activeIndex: number;
  typedWordCount: number;
  isPlaying: boolean;
  surface: WhiteboardSurface;
  font?: WhiteboardFont;
  onToggleSurface?: () => void;
  mcqCountdown?: number | null;
  mcqRevealedIndices?: Record<number, boolean>;
  mcqUserGuesses?: Record<number, number>;
  onSelectMcqOption?: (itemIndex: number, optionIndex: number) => void;
  mcqStats?: { total: number; completed: number; score: number };
}

const MARKER_BORDER_COLORS = [
  "border-blue-600/60 bg-blue-50/90 text-slate-900",
  "border-emerald-600/60 bg-emerald-50/90 text-slate-900",
  "border-amber-600/60 bg-amber-50/90 text-slate-900",
  "border-purple-600/60 bg-purple-50/90 text-slate-900",
];

function DrawnArrow({
  direction = "down",
  active,
  compact = false,
}: {
  direction?: "right" | "left" | "down";
  active: boolean;
  compact?: boolean;
}) {
  if (direction === "right" || direction === "left") {
    const isLeft = direction === "left";
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.5, filter: "blur(3px)", transition: { duration: 0.22 } }}
        className="flex items-center justify-center shrink-0"
      >
        <svg
          width={compact ? 34 : 44}
          height={compact ? 22 : 28}
          viewBox="0 0 52 32"
          fill="none"
          aria-hidden="true"
          className={isLeft ? "scale-x-[-1]" : ""}
        >
          <motion.path
            d="M4 16 C16 14, 28 18, 44 16"
            stroke="#2563eb"
            strokeWidth="2.8"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.35 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: active ? 0.55 : 0.25, ease: "easeOut" }}
          />
          <motion.path
            d="M36 9 L46 16 L36 23"
            stroke="#2563eb"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.25, delay: active ? 0.35 : 0.1, ease: "easeOut" }}
          />
        </svg>
      </motion.div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.5, filter: "blur(3px)", transition: { duration: 0.22 } }}
      className="my-0.5 flex justify-center"
    >
      <svg width={compact ? 30 : 38} height={compact ? 26 : 34} viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <motion.path
          d="M22 4 C20 14, 24 22, 22 36"
          stroke="#2563eb"
          strokeWidth="2.8"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.35 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: active ? 0.55 : 0.25, ease: "easeOut" }}
        />
        <motion.path
          d="M14 28 L22 38 L30 28"
          stroke="#2563eb"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.25, delay: active ? 0.35 : 0.1, ease: "easeOut" }}
        />
      </svg>
    </motion.div>
  );
}

function WhiteboardCard({
  item,
  idx,
  isCurrent,
  isPlaying,
  typedWordCount,
  compact,
  mcqCountdown,
  isMcqRevealed,
  mcqUserGuess,
  onSelectMcqOption,
}: {
  item: WhiteboardItem;
  idx: number;
  isCurrent: boolean;
  isPlaying: boolean;
  typedWordCount: number;
  compact: boolean;
  mcqCountdown?: number | null;
  isMcqRevealed?: boolean;
  mcqUserGuess?: number;
  onSelectMcqOption?: (itemIndex: number, optionIndex: number) => void;
}) {
  const words = item.fullText.trim().split(/\s+/).filter(Boolean);
  const headingWords = item.heading ? item.heading.trim().split(/\s+/).filter(Boolean) : [];
  const bodyWords = item.body ? item.body.trim().split(/\s+/).filter(Boolean) : [];

  const spokenCount =
    isCurrent && isPlaying ? Math.max(1, Math.min(words.length, typedWordCount)) : words.length;

  const visibleHeadingCount = headingWords.length
    ? Math.min(headingWords.length, spokenCount)
    : 0;
  const visibleBodyCount = Math.max(0, spokenCount - headingWords.length);

  const cardStyle =
    item.kind === "mcq"
      ? isCurrent
        ? "border-indigo-600/85 bg-indigo-50/90 text-slate-900 shadow-[0_10px_28px_rgba(79,70,229,0.18)]"
        : "border-indigo-400/70 bg-indigo-50/65 text-slate-800"
      : item.isKeyPoint
        ? MARKER_BORDER_COLORS[idx % MARKER_BORDER_COLORS.length]
        : isCurrent
          ? "border-blue-600/80 bg-white/95 text-slate-900 shadow-[0_8px_24px_rgba(37,99,235,0.16)]"
          : "border-slate-300/90 bg-white/92 text-slate-800";

  let consumedWords = headingWords.length;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)", rotate: 0 }}
      exit={{
        opacity: 0,
        scale: 0.76,
        y: -16,
        rotate: -1.8,
        filter: "blur(6px)",
        transition: { duration: 0.34, ease: "easeIn" },
      }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={`relative h-full rounded-[22px] border-2 transition-colors ${
        compact ? "px-3.5 py-2.5" : "px-4 py-3.5"
      } ${cardStyle}`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-blue-700">
          <span
            className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] text-white ${
              item.kind === "mcq" ? "bg-indigo-600" : "bg-blue-600"
            }`}
          >
            {idx + 1}
          </span>
          {item.kind === "mcq"
            ? "MCQ Challenge"
            : item.kind === "table"
              ? "Comparison Table"
              : item.isKeyPoint
                ? "Key Point"
                : idx === 0 && item.heading?.toLowerCase() === "overview"
                  ? "Lesson Overview"
                  : "Main Point"}
        </span>

        {item.kind === "mcq" && isCurrent && typeof mcqCountdown === "number" && mcqCountdown > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-800 animate-pulse">
            <Clock className="h-3 w-3" />
            Guess: {mcqCountdown}s
          </span>
        ) : item.kind === "mcq" && isMcqRevealed ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
            <CheckCircle2 className="h-3 w-3" />
            Answer Revealed
          </span>
        ) : isCurrent && isPlaying ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-600/10 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
            <PenTool className="h-3 w-3 animate-pulse" />
            Writing...
          </span>
        ) : null}
      </div>

      {item.heading && (
        <h3
          className={`mb-1 font-extrabold tracking-tight text-slate-950 ${
            compact ? "text-xs sm:text-sm" : "text-sm sm:text-base"
          }`}
        >
          {headingWords.slice(0, visibleHeadingCount).join(" ")}
          {isCurrent && isPlaying && spokenCount <= headingWords.length && (
            <PenTool className="ml-1.5 inline-block h-3.5 w-3.5 text-blue-600 animate-bounce" />
          )}
        </h3>
      )}

      {item.kind === "mcq" && item.mcqQuestion && Array.isArray(item.mcqOptions) ? (
        <div className="mt-1 space-y-2">
          <p className={`font-semibold leading-snug text-slate-900 ${compact ? "text-xs" : "text-xs sm:text-sm"}`}>
            {item.mcqQuestion}
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {item.mcqOptions.map((opt, oi) => {
              const letter = String.fromCharCode(65 + oi);
              const isCorrect = item.mcqAnswerIndex === oi;
              const isPicked = mcqUserGuess === oi;
              let optClass = "border-slate-300 bg-white/90 text-slate-800 hover:border-indigo-400 hover:bg-white";
              if (isMcqRevealed) {
                if (isCorrect) {
                  optClass = "border-emerald-600 bg-emerald-100/95 text-emerald-950 font-semibold";
                } else if (isPicked && !isCorrect) {
                  optClass = "border-rose-500 bg-rose-100/90 text-rose-900";
                } else {
                  optClass = "border-slate-200 bg-white/60 text-slate-500";
                }
              } else if (isPicked) {
                optClass = "border-indigo-600 bg-indigo-100 text-indigo-950 font-semibold";
              }
              return (
                <button
                  key={oi}
                  type="button"
                  disabled={Boolean(isMcqRevealed)}
                  onClick={() => onSelectMcqOption?.(idx, oi)}
                  className={`flex items-start gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                    compact ? "text-[11px]" : "text-xs"
                  } ${optClass}`}
                >
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-200/80 font-mono text-[10px] font-bold text-slate-800">
                    {letter}
                  </span>
                  <span className="flex-1 leading-snug">{opt}</span>
                  {isMcqRevealed && isCorrect && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                  {isMcqRevealed && isPicked && !isCorrect && <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />}
                </button>
              );
            })}
          </div>
        </div>
      ) : item.kind === "table" && item.tableRows && item.tableRows.length > 0 ? (
        <div className="mt-1 overflow-hidden rounded-xl border border-slate-300 bg-white/95">
          <table className={`w-full border-collapse text-left ${compact ? "text-[11px] leading-snug" : "text-xs"}`}>
            {item.tableHeaders && item.tableHeaders.length > 0 && (
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100/90">
                  {item.tableHeaders.map((h, hi) => (
                    <th key={hi} className={compact ? "px-2 py-1 font-bold text-slate-900" : "px-2.5 py-1.5 font-bold text-slate-900"}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {item.tableRows.map((row, ri) => {
                const rowText = formatTableRowSpeech(row, item.tableHeaders);
                const rowWordLen = rowText.split(/\s+/).filter(Boolean).length;
                const rowStart = consumedWords;
                consumedWords += rowWordLen;
                const isRowVisible = !isCurrent || !isPlaying || spokenCount > rowStart;
                const isRowActive =
                  isCurrent && isPlaying && spokenCount > rowStart && spokenCount <= consumedWords;

                if (!isRowVisible) return null;
                return (
                  <tr
                    key={ri}
                    className={`border-b border-slate-200 last:border-b-0 transition-colors ${
                      isRowActive ? "bg-blue-50/90" : ""
                    }`}
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`${compact ? "px-2 py-1" : "px-2.5 py-1.5"} align-top ${
                          ci === 0 ? "font-semibold text-slate-900" : "text-slate-700"
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : item.kind === "list" && item.bullets && item.bullets.length > 0 ? (
        <ul className={`mt-1 space-y-0.5 leading-snug text-slate-800 ${compact ? "text-[11px] sm:text-xs" : "text-xs sm:text-sm"}`}>
          {item.bullets.map((b, bi) => {
            const bWords = b.trim().split(/\s+/).filter(Boolean);
            const bStart = consumedWords;
            consumedWords += bWords.length;
            if (isCurrent && isPlaying && spokenCount <= bStart) return null;
            const visibleInBullet =
              isCurrent && isPlaying ? Math.max(1, Math.min(bWords.length, spokenCount - bStart)) : bWords.length;
            const isWritingThisBullet =
              isCurrent && isPlaying && spokenCount > bStart && spokenCount <= consumedWords;
            return (
              <li key={bi} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                <span>
                  {bWords.slice(0, visibleInBullet).join(" ")}
                  {isWritingThisBullet && (
                    <PenTool className="ml-1 inline-block h-3 w-3 text-blue-600 animate-bounce" />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        bodyWords.length > 0 && (
          <p className={`leading-snug text-slate-800 ${compact ? "text-[11px] sm:text-xs" : "text-xs sm:text-sm"}`}>
            {bodyWords.slice(0, visibleBodyCount).join(" ")}
            {isCurrent && isPlaying && spokenCount > headingWords.length && (
              <PenTool className="ml-1 inline-block h-3 w-3 text-blue-600 animate-bounce" />
            )}
          </p>
        )
      )}
    </motion.div>
  );
}

export const WhiteboardView = memo(function WhiteboardView({
  title,
  eyebrow,
  items,
  activeIndex,
  typedWordCount,
  isPlaying,
  surface,
  font = "handwriting",
  onToggleSurface,
  mcqCountdown,
  mcqRevealedIndices,
  mcqUserGuesses,
  onSelectMcqOption,
  mcqStats,
}: WhiteboardViewProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  const [windowStart, setWindowStart] = useState(0);

  const currentIdx = activeIndex >= 0 ? Math.min(items.length - 1, activeIndex) : 0;
  const endIdx = activeIndex >= 0 ? currentIdx + 1 : Math.min(items.length, 4);

  const activeItem = activeIndex >= 0 ? items[currentIdx] : undefined;
  const isMcqScreen = Boolean(activeIndex >= 0 && activeItem?.kind === "mcq");

  useEffect(() => {
    if (activeIndex <= 0) {
      setWindowStart(0);
    } else if (currentIdx < windowStart) {
      setWindowStart(currentIdx);
    }
  }, [activeIndex, currentIdx, windowStart, items.length]);

  const effectiveStart = Math.min(windowStart, Math.max(0, endIdx - 1));
  const visibleEntries = isMcqScreen
    ? []
    : items
        .slice(effectiveStart, endIdx)
        .filter((it) => it.kind !== "mcq")
        .map((item, offset) => ({ item, origIdx: effectiveStart + offset }));

  const compact =
    visibleEntries.length >= 4 || visibleEntries.some((e) => e.item.kind === "table" || e.item.kind === "mcq");
  const colsPerRow = visibleEntries.length >= 5 ? 3 : 2;

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const ct = contentRef.current;
    if (!vp || !ct) return;

    const recalc = () => {
      const availH = vp.clientHeight - 14;
      const availW = vp.clientWidth - 14;
      const needH = ct.scrollHeight;
      const needW = ct.scrollWidth;
      if (availH <= 0 || availW <= 0 || needH <= 0 || needW <= 0) {
        setFitScale(1);
        return;
      }

      const minScale = availW < 640 ? 0.72 : availW < 1024 ? 0.65 : 0.60;
      const rawScale = Math.min(1, availH / needH, availW / needW);

      if (rawScale < minScale && effectiveStart < currentIdx) {
        setWindowStart((prev) => Math.min(currentIdx, Math.max(prev + 1, effectiveStart + 1)));
        return;
      }

      setFitScale(Math.max(0.42, Number(rawScale.toFixed(3))));
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(vp);
    ro.observe(ct);
    return () => ro.disconnect();
  }, [visibleEntries.length, typedWordCount, currentIdx, effectiveStart, compact, colsPerRow, mcqCountdown]);

  const surfaceStyle =
    surface === "checkerboard"
      ? {
          backgroundColor: "#f8fafc",
          backgroundImage:
            "linear-gradient(45deg, #e9eef5 25%, transparent 25%), linear-gradient(-45deg, #e9eef5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e9eef5 75%), linear-gradient(-45deg, transparent 75%, #e9eef5 75%)",
          backgroundSize: "28px 28px",
          backgroundPosition: "0 0, 0 14px, 14px -14px, -14px 0px",
          fontFamily: FONT_FAMILY_MAP[font] || FONT_FAMILY_MAP.handwriting,
        }
      : {
          backgroundColor: "#fbf9f4",
          backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          fontFamily: FONT_FAMILY_MAP[font] || FONT_FAMILY_MAP.handwriting,
        };

  const rows: Array<{ rowIdx: number; entryIndices: number[]; reverse: boolean }> = [];
  for (let i = 0; i < visibleEntries.length; i += colsPerRow) {
    const rowIdx = Math.floor(i / colsPerRow);
    const reverse = rowIdx % 2 === 1;
    const chunk: number[] = [];
    for (let c = 0; c < colsPerRow && i + c < visibleEntries.length; c++) {
      chunk.push(i + c);
    }
    rows.push({ rowIdx, entryIndices: chunk, reverse });
  }

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 border-slate-700/80 shadow-[0_24px_80px_rgba(0,0,0,0.6)]"
      style={surfaceStyle}
    >
      {/* Compact top board tray */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-300/80 bg-white/85 px-4 py-1.5 backdrop-blur-sm">
        <div className="min-w-0 flex items-baseline gap-2.5">
          {eyebrow && (
            <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-700">
              {eyebrow}
            </span>
          )}
          <h2 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mcqStats && mcqStats.total > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800">
              <HelpCircle className="h-3 w-3" />
              MCQs {mcqStats.completed}/{mcqStats.total} · Score {mcqStats.score}
            </span>
          )}
          {effectiveStart > 0 && (
            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800"
              title="Earlier drawings erased automatically to keep the board readable"
            >
              <Eraser className="h-3 w-3" />
              Erased 1–{effectiveStart}
            </span>
          )}
          {fitScale < 0.99 && (
            <span className="hidden sm:inline-block rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
              {Math.round(fitScale * 100)}% fit
            </span>
          )}
          <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
            {items.length ? `Point ${Math.min(items.length, currentIdx + 1)} / ${items.length}` : "0 / 0"}
          </span>
          {onToggleSurface && (
            <button
              type="button"
              onClick={onToggleSurface}
              className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
              title="Switch between Whiteboard and Checkerboard"
            >
              {surface === "checkerboard" ? "Checkerboard" : "Whiteboard"}
            </button>
          )}
        </div>
      </div>

      {/* Zero-scroll auto-fit board viewport */}
      <div ref={viewportRef} className="relative flex-1 overflow-hidden p-2 sm:p-2.5">
        {isMcqScreen && activeItem ? (
          <div className="flex h-full w-full items-center justify-center p-2 sm:p-6">
            <motion.div
              key={`mcq-screen-${currentIdx}`}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="w-full max-w-3xl rounded-[26px] border-2 border-indigo-500/80 bg-white/95 p-5 shadow-[0_20px_60px_rgba(79,70,229,0.18)] sm:p-8"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-indigo-700">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs text-white">
                    ?
                  </span>
                  {activeItem.heading || "MCQ Challenge"}
                </span>
                {typeof mcqCountdown === "number" && mcqCountdown > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3.5 py-1 font-mono text-xs font-bold text-amber-800 animate-pulse">
                    <Clock className="h-3.5 w-3.5" />
                    Guess in {mcqCountdown}s
                  </span>
                ) : mcqRevealedIndices?.[currentIdx] ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-3.5 py-1 font-mono text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Answer Revealed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600/10 px-3 py-1 text-xs font-semibold text-indigo-700">
                    <PenTool className="h-3.5 w-3.5 animate-pulse" />
                    Reading Question...
                  </span>
                )}
              </div>

              <h3 className="mb-5 text-lg font-bold leading-snug text-slate-950 sm:text-2xl">
                {activeItem.mcqQuestion}
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(activeItem.mcqOptions || []).map((opt, oi) => {
                  const letter = String.fromCharCode(65 + oi);
                  const isRevealed = Boolean(mcqRevealedIndices?.[currentIdx]);
                  const isCorrect = activeItem.mcqAnswerIndex === oi;
                  const isPicked = mcqUserGuesses?.[currentIdx] === oi;
                  let optClass =
                    "border-slate-300 bg-slate-50/90 text-slate-900 hover:border-indigo-500 hover:bg-indigo-50/60";
                  if (isRevealed) {
                    if (isCorrect) {
                      optClass = "border-emerald-600 bg-emerald-100 text-emerald-950 font-bold shadow-sm";
                    } else if (isPicked && !isCorrect) {
                      optClass = "border-rose-500 bg-rose-100 text-rose-950";
                    } else {
                      optClass = "border-slate-200 bg-white/60 text-slate-500";
                    }
                  } else if (isPicked) {
                    optClass = "border-indigo-600 bg-indigo-100 text-indigo-950 font-bold";
                  }
                  return (
                    <button
                      key={oi}
                      type="button"
                      disabled={isRevealed}
                      onClick={() => onSelectMcqOption?.(currentIdx, oi)}
                      className={`flex items-start gap-3 rounded-2xl border-2 px-4 py-3 text-left text-sm transition sm:text-base ${optClass}`}
                    >
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 font-mono text-xs font-bold text-slate-800">
                        {letter}
                      </span>
                      <span className="flex-1 leading-snug">{opt}</span>
                      {isRevealed && isCorrect && (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                      )}
                      {isRevealed && isPicked && !isCorrect && (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                      )}
                    </button>
                  );
                })}
              </div>

              {mcqRevealedIndices?.[currentIdx] && activeItem.mcqOptions && activeItem.mcqAnswerIndex !== undefined && (
                <div className="mt-5 flex items-center gap-2 rounded-2xl border border-emerald-400 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 sm:text-base">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                  <span>
                    Correct Answer: Option {String.fromCharCode(65 + activeItem.mcqAnswerIndex)} —{" "}
                    {activeItem.mcqOptions[activeItem.mcqAnswerIndex]}
                  </span>
                </div>
              )}
            </motion.div>
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="grid h-full place-items-center text-sm font-medium text-slate-500">
            No main points available for this lesson.
          </div>
        ) : (
          <div className="flex h-full w-full items-start justify-center">
            <div
              ref={contentRef}
              className="w-full origin-top transition-transform duration-300 ease-out"
              style={{
                transform: `scale(${fitScale})`,
                width: fitScale < 1 ? `${100 / fitScale}%` : "100%",
              }}
            >
              <AnimatePresence mode="popLayout">
                <div className="flex w-full flex-col gap-1">
                  {rows.map((row, rPos) => {
                    const hasNextRow = rPos < rows.length - 1;
                    const slots: Array<number | null> = Array(colsPerRow).fill(null);
                    row.entryIndices.forEach((entryIdx, pos) => {
                      const col = row.reverse ? colsPerRow - 1 - pos : pos;
                      slots[col] = entryIdx;
                    });
                    const downCol = row.reverse ? 0 : colsPerRow - 1;

                    return (
                      <div key={`row-${row.rowIdx}`} className="flex flex-col">
                        <div
                          className="grid items-center gap-1.5"
                          style={{
                            gridTemplateColumns:
                              colsPerRow === 3
                                ? "minmax(0,1fr) auto minmax(0,1fr) auto minmax(0,1fr)"
                                : "minmax(0,1fr) auto minmax(0,1fr)",
                          }}
                        >
                          {slots.map((entryIdx, colPos) => {
                            const entry = entryIdx !== null ? visibleEntries[entryIdx] : null;
                            const hasArrowAfter =
                              colPos < colsPerRow - 1 &&
                              slots[colPos] !== null &&
                              slots[colPos + 1] !== null;
                            const nextTargetEntryIdx = row.reverse ? slots[colPos] : slots[colPos + 1];
                            const nextTargetOrigIdx =
                              nextTargetEntryIdx !== null && nextTargetEntryIdx !== undefined
                                ? visibleEntries[nextTargetEntryIdx]?.origIdx
                                : undefined;

                            return (
                              <Fragment key={`cell-${row.rowIdx}-${colPos}`}>
                                <div className="min-w-0">
                                  {entry && (
                                    <WhiteboardCard
                                      key={`wb-card-${entry.origIdx}`}
                                      item={entry.item}
                                      idx={entry.origIdx}
                                      isCurrent={activeIndex >= 0 && entry.origIdx === currentIdx}
                                      isPlaying={isPlaying}
                                      typedWordCount={typedWordCount}
                                      compact={compact}
                                      mcqCountdown={entry.origIdx === currentIdx ? mcqCountdown : null}
                                      isMcqRevealed={Boolean(mcqRevealedIndices?.[entry.origIdx])}
                                      mcqUserGuess={mcqUserGuesses?.[entry.origIdx]}
                                      onSelectMcqOption={onSelectMcqOption}
                                    />
                                  )}
                                </div>
                                {colPos < colsPerRow - 1 && (
                                  <div className="flex items-center justify-center">
                                    {hasArrowAfter ? (
                                      <DrawnArrow
                                        key={`wb-harrow-${row.rowIdx}-${colPos}`}
                                        direction={row.reverse ? "left" : "right"}
                                        active={activeIndex >= 0 && nextTargetOrigIdx === currentIdx}
                                        compact={compact}
                                      />
                                    ) : (
                                      <div className={compact ? "w-8" : "w-10"} />
                                    )}
                                  </div>
                                )}
                              </Fragment>
                            );
                          })}
                        </div>

                        {hasNextRow && (
                          <div
                            className="grid items-center gap-1.5"
                            style={{
                              gridTemplateColumns:
                                colsPerRow === 3
                                  ? "minmax(0,1fr) auto minmax(0,1fr) auto minmax(0,1fr)"
                                  : "minmax(0,1fr) auto minmax(0,1fr)",
                            }}
                          >
                            {Array.from({ length: colsPerRow }).map((_, colPos) => {
                              const nextRowFirstOrig =
                                visibleEntries[rows[rPos + 1].entryIndices[0]]?.origIdx;
                              return (
                                <Fragment key={`dcell-${row.rowIdx}-${colPos}`}>
                                  <div className="flex justify-center">
                                    {colPos === downCol && (
                                      <DrawnArrow
                                        key={`wb-varrow-${row.rowIdx}`}
                                        direction="down"
                                        active={activeIndex >= 0 && nextRowFirstOrig === currentIdx}
                                        compact={compact}
                                      />
                                    )}
                                  </div>
                                  {colPos < colsPerRow - 1 && (
                                    <div className={compact ? "w-8" : "w-10"} />
                                  )}
                                </Fragment>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
