import { memo, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { PenTool } from "lucide-react";
import type { WhiteboardSurface } from "@/lib/appSettings";

export interface WhiteboardItem {
  heading?: string;
  body: string;
  fullText: string;
  isKeyPoint?: boolean;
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
  "border-blue-600/50 bg-blue-50/90 text-slate-900",
  "border-emerald-600/50 bg-emerald-50/90 text-slate-900",
  "border-amber-600/50 bg-amber-50/90 text-slate-900",
  "border-purple-600/50 bg-purple-50/90 text-slate-900",
];

function DrawnArrow({ active }: { active: boolean }) {
  return (
    <div className="my-1 flex justify-center">
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <motion.path
          d="M22 4 C20 14, 24 22, 22 36"
          stroke="#2563eb"
          strokeWidth="2.8"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.4 }}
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
    </div>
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
  const activeCardRef = useRef<HTMLDivElement | null>(null);

  // When idle before playback starts, show first 2 items as preview; while playing, reveal up to activeIndex.
  const currentIdx = activeIndex >= 0 ? Math.min(items.length - 1, activeIndex) : 0;
  const visibleItems = activeIndex >= 0 ? items.slice(0, currentIdx + 1) : items.slice(0, Math.min(items.length, 3));

  useEffect(() => {
    if (activeIndex < 0) return;
    activeCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  }, [activeIndex, currentIdx]);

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

  return (
    <div
      className="relative flex h-[74vh] min-h-[480px] w-full flex-col overflow-hidden rounded-2xl border-4 border-slate-700/80 shadow-[0_28px_90px_rgba(0,0,0,0.65)]"
      style={surfaceStyle}
    >
      {/* Top board tray */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-300/80 bg-white/80 px-4 py-2.5 backdrop-blur-sm sm:px-6">
        <div className="min-w-0">
          {eyebrow && (
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-blue-700">
              {eyebrow}
            </div>
          )}
          <h2 className="truncate font-display text-base font-extrabold text-slate-900 sm:text-xl">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
            {items.length ? `Point ${Math.min(items.length, currentIdx + 1)} / ${items.length}` : "0 / 0"}
          </span>
          {onToggleSurface && (
            <button
              type="button"
              onClick={onToggleSurface}
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
              title="Switch between Whiteboard and Checkerboard"
            >
              {surface === "checkerboard" ? "Checkerboard" : "Whiteboard"}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable board canvas */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8">
        {visibleItems.length === 0 ? (
          <div className="grid h-full place-items-center text-sm font-medium text-slate-500">
            No main points available for this lesson.
          </div>
        ) : (
          <div className="mx-auto flex max-w-4xl flex-col items-stretch">
            {visibleItems.map((item, idx) => {
              const isCurrent = activeIndex >= 0 && idx === currentIdx;
              const words = item.fullText.trim().split(/\s+/).filter(Boolean);
              const headingWords = item.heading ? item.heading.trim().split(/\s+/).filter(Boolean) : [];
              const bodyWords = item.body ? item.body.trim().split(/\s+/).filter(Boolean) : [];

              const spokenCount = isCurrent && isPlaying
                ? Math.max(1, Math.min(words.length, typedWordCount))
                : words.length;

              const visibleHeadingCount = headingWords.length
                ? Math.min(headingWords.length, spokenCount)
                : 0;
              const visibleBodyCount = Math.max(0, spokenCount - headingWords.length);

              const cardStyle = item.isKeyPoint
                ? MARKER_BORDER_COLORS[idx % MARKER_BORDER_COLORS.length]
                : isCurrent
                  ? "border-blue-600/70 bg-white/95 text-slate-900 shadow-[0_10px_30px_rgba(37,99,235,0.16)]"
                  : "border-slate-300/90 bg-white/85 text-slate-800";

              return (
                <div key={`${idx}-${item.heading || item.body.slice(0, 16)}`} ref={isCurrent ? activeCardRef : undefined}>
                  {idx > 0 && <DrawnArrow active={isCurrent} />}
                  <motion.div
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                    className={`relative rounded-xl border-2 px-4 py-3.5 sm:px-6 sm:py-4 ${cardStyle}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/5 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-blue-700">
                        {`0${idx + 1}`.slice(-2)} · {item.isKeyPoint ? "Key Point" : "Main Point"}
                      </span>
                      {isCurrent && isPlaying && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
                          <PenTool className="h-3.5 w-3.5 animate-bounce" />
                          Writing...
                        </span>
                      )}
                    </div>

                    {headingWords.length > 0 && (
                      <div className="mb-1 font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                        {headingWords.slice(0, visibleHeadingCount).join(" ")}
                        {isCurrent && isPlaying && visibleHeadingCount < headingWords.length && (
                          <PenTool className="ml-1.5 inline-block h-4 w-4 text-blue-600 animate-pulse" />
                        )}
                      </div>
                    )}

                    {bodyWords.length > 0 && (
                      <p className="text-sm font-medium leading-relaxed text-slate-700 sm:text-base">
                        {bodyWords.slice(0, visibleBodyCount).map((w, wIdx) => {
                          const isLatest = isCurrent && isPlaying && wIdx === visibleBodyCount - 1;
                          return (
                            <span
                              key={wIdx}
                              className={isLatest ? "rounded bg-blue-100 px-1 font-semibold text-blue-900 underline decoration-blue-500" : ""}
                            >
                              {w}{" "}
                            </span>
                          );
                        })}
                        {isCurrent && isPlaying && visibleBodyCount > 0 && visibleBodyCount < bodyWords.length && (
                          <PenTool className="ml-1 inline-block h-4 w-4 text-blue-600 animate-pulse align-middle" />
                        )}
                      </p>
                    )}
                  </motion.div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
