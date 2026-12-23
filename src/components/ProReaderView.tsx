import { memo, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { PresentationSlide } from "@/lib/lessonPresentation";
import type { ProTransitionId } from "@/lib/appSettings";
import { BlockRenderer } from "@/components/BlockRenderer";
import { MermaidDiagram } from "@/components/Mindmap";

interface ProReaderViewProps {
  slide?: PresentationSlide;
  richBlock?: any;
  forceKeyPoint?: boolean;
  eyebrow?: string;
  slideTitle?: string;
  lineText: string;
  typedWordCount: number;
  typedCharCount?: number;
  speechSpeed?: number;
  isPlaying: boolean;
  lineKey: string | number;
  compact?: boolean;
  transition?: ProTransitionId;
}

const KEY_POINT_THEMES = [
  "border-blue-500/60 bg-blue-950/75 text-blue-200 shadow-[0_0_24px_rgba(37,99,235,0.35)]",
  "border-emerald-500/60 bg-emerald-950/75 text-emerald-200 shadow-[0_0_24px_rgba(5,150,105,0.35)]",
  "border-rose-500/60 bg-rose-950/75 text-rose-200 shadow-[0_0_24px_rgba(225,29,72,0.35)]",
];

function splitHeadingAndBody(line: string, slideTitle?: string): { heading?: string; body: string; isKeyPoint: boolean } {
  const trimmed = line.trim();
  if (!trimmed) return { body: "", isKeyPoint: false };

  const isKeyPoint = /\bkey\s*points?\b|\bimportant\b|\btakeaway\b/i.test(trimmed);

  const boldMatch = trimmed.match(/^\*\*(.+?)\*\*[:\s—–-]*(.*)$/);
  if (boldMatch) {
    return { heading: boldMatch[1].trim(), body: boldMatch[2].trim(), isKeyPoint };
  }

  const colonMatch = trimmed.match(/^([A-Za-z0-9][^:]{1,46}):\s+(.+)$/);
  if (colonMatch && !/^https?$/i.test(colonMatch[1].trim())) {
    return { heading: colonMatch[1].trim(), body: colonMatch[2].trim(), isKeyPoint };
  }

  const dashMatch = trimmed.match(/^(.{2,46}?)\s+[—–]\s+(.+)$/);
  if (dashMatch) {
    return { heading: dashMatch[1].trim(), body: dashMatch[2].trim(), isKeyPoint };
  }

  if (slideTitle && trimmed.toLowerCase() === slideTitle.trim().toLowerCase()) {
    return { heading: trimmed, body: "", isKeyPoint };
  }

  return { body: trimmed, isKeyPoint };
}

function renderStyledTypedText(text: string, themeIdx: number, highlightWordIdx?: number) {
  const tokens = text.split(/(\s+)/);
  const deepColor =
    themeIdx % 3 === 0
      ? "bg-blue-900/80 text-blue-200 border-blue-500/60"
      : themeIdx % 3 === 1
        ? "bg-emerald-900/80 text-emerald-200 border-emerald-500/60"
        : "bg-rose-900/80 text-rose-200 border-rose-500/60";

  let wordIdx = 0;
  return tokens.map((token, idx) => {
    if (!token || /^\s+$/.test(token)) return <span key={idx}>{token}</span>;
    const currentWordIdx = wordIdx++;
    if (/^key$/i.test(token) || /^points?$/i.test(token)) {
      return (
        <span key={idx} className={`mx-0.5 inline-block rounded-md border px-1.5 py-0.5 font-bold ${deepColor}`}>
          {token}
        </span>
      );
    }
    const isActive = typeof highlightWordIdx === "number" && currentWordIdx === highlightWordIdx;
    const accentClass = isActive
      ? "text-cyan-300 underline decoration-cyan-400/70 underline-offset-4"
      : currentWordIdx % 3 === 1
        ? "text-amber-300"
        : currentWordIdx % 3 === 2
          ? "text-cyan-200"
          : "text-white/95";
    return (
      <span key={idx} className={accentClass}>
        {token}
      </span>
    );
  });
}

function getTransitionMotion(transition: ProTransitionId) {
  switch (transition) {
    case "slide-left":
      return {
        initial: { opacity: 0, x: -72 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: 48 },
      };
    case "slide-right":
      return {
        initial: { opacity: 0, x: 72 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -48 },
      };
    case "scale-pop":
      return {
        initial: { opacity: 0, scale: 0.88, y: 16 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 1.04, y: -12 },
      };
    case "typewriter":
    default:
      return {
        initial: { opacity: 0, y: 20, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: -16, scale: 0.98 },
      };
  }
}

export const ProReaderView = memo(function ProReaderView({
  slide,
  richBlock,
  forceKeyPoint = false,
  eyebrow,
  slideTitle,
  lineText,
  typedWordCount,
  typedCharCount,
  speechSpeed = 1,
  isPlaying,
  lineKey,
  compact = false,
  transition = "typewriter",
}: ProReaderViewProps) {
  const { heading, body, isKeyPoint: detectedKeyPoint } = splitHeadingAndBody(lineText, slideTitle);
  const isKeyPoint = forceKeyPoint || detectedKeyPoint;
  const bodyWords = body ? body.split(/\s+/).filter(Boolean) : [];
  const visibleCount = isPlaying
    ? Math.max(bodyWords.length ? 1 : 0, Math.min(bodyWords.length, typedWordCount))
    : bodyWords.length;
  const visibleWords = bodyWords.slice(0, visibleCount);

  const isTypewriter = transition === "typewriter";
  const totalChars = lineText.length;
  const [localChars, setLocalChars] = useState(2);

  useEffect(() => {
    setLocalChars(2);
  }, [lineKey, lineText]);

  useEffect(() => {
    if (!isPlaying || compact || !isTypewriter) return;
    // Lightweight ~13fps 2-char step avoids 35fps React re-render lag while staying smooth.
    const stepMs = Math.max(58, Math.round(96 / Math.max(speechSpeed, 0.5)));
    const id = window.setInterval(() => {
      setLocalChars((prev) => (prev < totalChars ? Math.min(totalChars, prev + 2) : prev));
    }, stepMs);
    return () => window.clearInterval(id);
  }, [compact, isPlaying, isTypewriter, lineKey, speechSpeed, totalChars]);

  const charProgress = !compact && isTypewriter
    ? (isPlaying
        ? Math.max(1, Math.min(totalChars, Math.max(localChars, typeof typedCharCount === "number" ? typedCharCount : 1)))
        : totalChars)
    : null;
  const headingPrefixLen = heading && body ? Math.max(0, lineText.length - body.length) : 0;
  const visibleHeading = heading
    ? (charProgress !== null && !body ? heading.slice(0, charProgress) : heading)
    : "";
  const visibleBodyChars = body
    ? (charProgress !== null
        ? body.slice(0, Math.max(0, charProgress - headingPrefixLen))
        : body)
    : "";

  const themeIdx = Math.abs(String(lineKey).split("").reduce((acc, c) => acc + c.charCodeAt(0), 0)) % KEY_POINT_THEMES.length;
  const hasRichBlock = Boolean(richBlock);
  const hasTable = !hasRichBlock && Boolean(slide?.headers?.length && slide?.rows?.length);
  const hasVisualBlock = !hasRichBlock && Boolean(slide?.sourceBlock && slide.sourceBlock.type !== "image");
  const hasDiagram = !hasRichBlock && Boolean(slide?.diagramCode);
  const hasImage = !hasRichBlock && Boolean(slide?.imageUrl);
  const hasRichMedia = !compact && (hasRichBlock || hasTable || hasVisualBlock || hasDiagram || hasImage);
  const motionVariant = getTransitionMotion(transition);

  if (compact) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={lineKey}
          initial={motionVariant.initial}
          animate={motionVariant.animate}
          exit={motionVariant.exit}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-4xl rounded-2xl border border-cyan-300/25 bg-black/80 px-5 py-3.5 text-center shadow-[0_14px_40px_rgba(0,0,0,0.7)]"
        >
          {heading && (
            <div className="mb-1 inline-block bg-gradient-to-r from-cyan-200 via-white to-sky-300 bg-clip-text font-display text-lg font-extrabold tracking-wide text-transparent sm:text-xl">
              {heading}
            </div>
          )}
          {bodyWords.length > 0 && (
            <p className="text-sm leading-relaxed text-white/90 sm:text-base">
              {(isTypewriter ? visibleWords : bodyWords).map((word, idx) => {
                const isLatest = isPlaying && idx === visibleCount - 1;
                return (
                  <span
                    key={`${lineKey}-${idx}`}
                    className={
                      isLatest
                        ? "font-semibold text-cyan-300"
                        : idx % 3 === 1
                          ? "text-amber-300"
                          : idx % 3 === 2
                            ? "text-cyan-200"
                            : "text-white/90"
                    }
                  >
                    {word}{" "}
                  </span>
                );
              })}
              {isPlaying && isTypewriter && visibleCount < bodyWords.length && (
                <span className="inline-block h-4 w-0.5 animate-pulse bg-cyan-300 align-middle" />
              )}
            </p>
          )}
        </motion.div>
      </AnimatePresence>
    );
  }

  const activeBodyWordIdx = isPlaying && !isTypewriter ? Math.max(0, visibleCount - 1) : undefined;

  return (
    <div className="relative flex aspect-video w-full min-h-[500px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#070b12]/78 px-6 py-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)] sm:px-12 lg:px-16">
      {eyebrow && (
        <div className="mb-4 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-4 py-1 font-mono text-[11px] uppercase tracking-[0.26em] text-cyan-200/90">
          {eyebrow}
        </div>
      )}

      {hasRichMedia && slide && (
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 mb-5 w-full max-w-5xl overflow-auto rounded-xl border border-white/15 bg-white/[0.04] p-4 text-left"
          style={{ maxHeight: "56vh" }}
        >
          {hasRichBlock && (
            <div className="mx-auto w-full max-w-4xl">
              <BlockRenderer block={richBlock} />
            </div>
          )}
          {hasTable && slide && (
            <table className="w-full border-collapse text-left">
              <thead className="bg-cyan-300/15 text-cyan-100">
                <tr>
                  {slide.headers!.map((header) => (
                    <th key={header} className="p-3 text-sm font-semibold">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slide.rows!.map((row, rowIndex) => (
                  <tr key={rowIndex} className={rowIndex % 2 ? "bg-white/[0.06]" : "bg-black/20"}>
                    {row.map((cell, cIndex) => (
                      <td key={cIndex} className="border-t border-white/10 p-3 text-sm text-white/85">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!hasTable && hasVisualBlock && (
            <div className="mx-auto w-full max-w-4xl">
              <BlockRenderer block={slide.sourceBlock} />
            </div>
          )}
          {!hasTable && !hasVisualBlock && hasDiagram && (
            <div className="mx-auto w-full max-w-4xl">
              <MermaidDiagram code={slide.diagramCode!} />
            </div>
          )}
          {!hasTable && !hasVisualBlock && !hasDiagram && hasImage && (
            <img
              src={slide.imageUrl}
              alt={slide.caption || slide.title}
              className="mx-auto max-h-[44vh] w-auto rounded-lg border border-white/10 object-contain"
            />
          )}
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={lineKey}
          initial={motionVariant.initial}
          animate={motionVariant.animate}
          exit={motionVariant.exit}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className={`relative z-10 max-w-4xl space-y-5 ${
            isKeyPoint && !hasRichMedia
              ? `rounded-2xl border px-8 py-6 ${KEY_POINT_THEMES[themeIdx]}`
              : ""
          }`}
        >
          {heading && (
            <motion.div
              key={`flash-${lineKey}`}
              initial={{ opacity: 0, scale: 1.08 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3"
            >
              <div
                className={`bg-gradient-to-r from-cyan-200 via-white to-sky-300 bg-clip-text font-display font-extrabold tracking-tight text-transparent ${
                  hasRichMedia
                    ? "text-2xl sm:text-3xl lg:text-4xl"
                    : "text-4xl sm:text-6xl lg:text-7xl"
                }`}
              >
                {visibleHeading}
                {isPlaying && isTypewriter && !body && charProgress !== null && charProgress < heading.length && (
                  <span className="ml-0.5 inline-block h-[0.85em] w-1.5 animate-pulse rounded-full bg-cyan-300 align-middle" />
                )}
              </div>
              <div className="mx-auto h-1 w-32 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-transparent" />
            </motion.div>
          )}

          {bodyWords.length > 0 && (
            <p
              className={`font-display font-medium leading-[1.42] tracking-tight ${
                hasRichMedia
                  ? "text-base text-white/90 sm:text-xl"
                  : heading
                    ? "text-xl text-white/90 sm:text-2xl lg:text-3xl"
                    : "text-2xl text-white/95 sm:text-4xl lg:text-5xl"
              }`}
            >
              <span>{renderStyledTypedText(visibleBodyChars, themeIdx, activeBodyWordIdx)}</span>
              {isPlaying && isTypewriter && visibleBodyChars.length < body.length && (
                <span className="ml-0.5 inline-block h-[0.9em] w-1 animate-pulse rounded-full bg-cyan-300 align-middle" />
              )}
            </p>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
});
