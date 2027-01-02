import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eraser, PenTool } from "lucide-react";
import type { WhiteboardSurface } from "@/lib/appSettings";

export interface WhiteboardItem {
  heading?: string;
  body: string;
  fullText: string;
  isKeyPoint?: boolean;
  kind?: "point" | "table" | "list";
  bullets?: string[];
  tableHeaders?: string[];
  tableRows?: string[][];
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

interface WhiteboardViewProps {
  title: string;
  eyebrow?: string;
  items: WhiteboardItem[];
  activeIndex: number;
  typedWordCount: number;
  isPlaying: boolean;
  surface: WhiteboardSurface;
  onToggleSurface?: () => void;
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
          width={compact ? 36 : 46}
          height={compact ? 24 : 30}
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
      <svg width={compact ? 32 : 40} height={compact ? 28 : 36} viewBox="0 0 44 44" fill="none" aria-hidden="true">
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
}: {
  item: WhiteboardItem;
  idx: number;
  isCurrent: boolean;
  isPlaying: boolean;
  typedWordCount: number;
  compact: boolean;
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

  const cardStyle = item.isKeyPoint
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
      className={`relative h-full rounded-xl border-2 transition-colors ${
        compact ? "px-3 py-2" : "px-4 py-3"
      } ${cardStyle}`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-blue-700">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[9px] text-white">
            {idx + 1}
          </span>
          {item.kind === "table"
            ? "Comparison Table"
            : item.isKeyPoint
              ? "Key Point"
              : idx === 0 && item.heading?.toLowerCase() === "overview"
                ? "Lesson Overview"
                : "Main Point"}
        </span>
        {isCurrent && isPlaying && (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-600/10 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
            <PenTool className="h-3 w-3 animate-pulse" />
            Writing...
          </span>
        )}
      </div>

      {item.heading && (
        <h3
          className={`mb-1 font-display font-extrabold tracking-tight text-slate-950 ${
            compact ? "text-xs sm:text-sm" : "text-sm sm:text-base"
          }`}
        >
          {headingWords.slice(0, visibleHeadingCount).join(" ")}
          {isCurrent && isPlaying && spokenCount <= headingWords.length && (
            <PenTool className="ml-1.5 inline-block h-3.5 w-3.5 text-blue-600 animate-bounce" />
          )}
        </h3>
      )}

      {item.kind === "table" && item.tableRows && item.tableRows.length > 0 ? (
        <div className="mt-1 rounded-lg border border-slate-300 bg-white/95">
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
  onToggleSurface,
}: WhiteboardViewProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  const [windowStart, setWindowStart] = useState(0);

  const currentIdx = activeIndex >= 0 ? Math.min(items.length - 1, activeIndex) : 0;
  const endIdx = activeIndex >= 0 ? currentIdx + 1 : Math.min(items.length, 4);

  // Reset or rewind windowStart when user restarts, seeks backward, or changes lesson.
  useEffect(() => {
    if (activeIndex <= 0) {
      setWindowStart(0);
    } else if (currentIdx < windowStart) {
      setWindowStart(currentIdx);
    }
  }, [activeIndex, currentIdx, windowStart, items.length]);

  const effectiveStart = Math.min(windowStart, Math.max(0, endIdx - 1));
  const visibleEntries = items
    .slice(effectiveStart, endIdx)
    .map((item, offset) => ({ item, origIdx: effectiveStart + offset }));

  const compact =
    visibleEntries.length >= 4 || visibleEntries.some((e) => e.item.kind === "table");
  const colsPerRow = visibleEntries.length >= 5 ? 3 : 2;

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const ct = contentRef.current;
    if (!vp || !ct) return;

    const recalc = () => {
      const availH = vp.clientHeight - 16;
      const availW = vp.clientWidth - 16;
      const needH = ct.scrollHeight;
      const needW = ct.scrollWidth;
      if (availH <= 0 || availW <= 0 || needH <= 0 || needW <= 0) {
        setFitScale(1);
        return;
      }

      // Device-aware minimum zoom-out limit (phone stays >= 72%, tablet >= 65%, laptop >= 60%).
      const minScale = availW < 640 ? 0.72 : availW < 1024 ? 0.65 : 0.60;
      const rawScale = Math.min(1, availH / needH, availW / needW);

      // If zooming out exceeds the readable threshold and older drawings exist, erase the oldest one.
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
  }, [visibleEntries.length, typedWordCount, currentIdx, effectiveStart, compact, colsPerRow]);

  const surfaceStyle =
    surface === "checkerboard"
      ? {
          backgroundColor: "#f8fafc",
          backgroundImage:
            "linear-gradient(45deg, #e9eef5 25%, transparent 25%), linear-gradient(-45deg, #e9eef5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e9eef5 75%), linear-gradient(-45deg, transparent 75%, #e9eef5 75%)",
          backgroundSize: "28px 28px",
          backgroundPosition: "0 0, 0 14px, 14px -14px, -14px 0px",
        }
      : {
          backgroundColor: "#fbf9f4",
          backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        };

  // Build serpentine rows of `colsPerRow` items (L->R, down, R->L, down, ...).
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
      className="relative flex h-full w-full flex-col overflow-hidden rounded-xl border-2 border-slate-700/80 shadow-[0_24px_80px_rgba(0,0,0,0.6)]"
      style={surfaceStyle}
    >
      {/* Compact top board tray */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-300/80 bg-white/85 px-4 py-2 backdrop-blur-sm">
        <div className="min-w-0 flex items-baseline gap-2.5">
          {eyebrow && (
            <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-700">
              {eyebrow}
            </span>
          )}
          <h2 className="truncate font-display text-sm font-extrabold text-slate-900 sm:text-base">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
      <div ref={viewportRef} className="relative flex-1 overflow-hidden p-2 sm:p-3">
        {visibleEntries.length === 0 ? (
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
                                      <div className={compact ? "w-9" : "w-11"} />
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
                                    <div className={compact ? "w-9" : "w-11"} />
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
