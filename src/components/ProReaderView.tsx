import { AnimatePresence, motion } from "framer-motion";

interface ProReaderViewProps {
  eyebrow?: string;
  slideTitle?: string;
  lineText: string;
  typedWordCount: number;
  isPlaying: boolean;
  lineKey: string | number;
  compact?: boolean;
}

function splitHeadingAndBody(line: string, slideTitle?: string): { heading?: string; body: string } {
  const trimmed = line.trim();
  if (!trimmed) return { body: "" };

  const boldMatch = trimmed.match(/^\*\*(.+?)\*\*[:\s—–-]*(.*)$/);
  if (boldMatch) {
    return { heading: boldMatch[1].trim(), body: boldMatch[2].trim() };
  }

  const colonMatch = trimmed.match(/^([A-Za-z0-9][^:]{1,46}):\s+(.+)$/);
  if (colonMatch && !/^https?$/i.test(colonMatch[1].trim())) {
    return { heading: colonMatch[1].trim(), body: colonMatch[2].trim() };
  }

  const dashMatch = trimmed.match(/^(.{2,46}?)\s+[—–]\s+(.+)$/);
  if (dashMatch) {
    return { heading: dashMatch[1].trim(), body: dashMatch[2].trim() };
  }

  if (slideTitle && trimmed.toLowerCase() === slideTitle.trim().toLowerCase()) {
    return { heading: trimmed, body: "" };
  }

  return { body: trimmed };
}

export function ProReaderView({
  eyebrow,
  slideTitle,
  lineText,
  typedWordCount,
  isPlaying,
  lineKey,
  compact = false,
}: ProReaderViewProps) {
  const { heading, body } = splitHeadingAndBody(lineText, slideTitle);
  const bodyWords = body ? body.split(/\s+/).filter(Boolean) : [];
  const visibleCount = isPlaying
    ? Math.max(bodyWords.length ? 1 : 0, Math.min(bodyWords.length, typedWordCount))
    : bodyWords.length;
  const visibleWords = bodyWords.slice(0, visibleCount);

  if (compact) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={lineKey}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-4xl rounded-2xl border border-cyan-300/25 bg-black/75 px-5 py-3.5 text-center shadow-[0_18px_60px_rgba(0,0,0,0.75)] backdrop-blur-xl"
        >
          {heading && (
            <motion.div
              key={`h-${lineKey}`}
              initial={{ opacity: 0, scale: 1.08, filter: "blur(6px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              transition={{ duration: 0.38 }}
              className="mb-1 inline-block bg-gradient-to-r from-cyan-200 via-white to-sky-300 bg-clip-text font-display text-base font-bold tracking-wide text-transparent sm:text-lg"
            >
              {heading}
            </motion.div>
          )}
          {bodyWords.length > 0 && (
            <p className="text-sm leading-relaxed text-white/90 sm:text-base">
              {visibleWords.map((word, idx) => {
                const isLatest = isPlaying && idx === visibleWords.length - 1;
                return (
                  <motion.span
                    key={`${lineKey}-${idx}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14 }}
                    className={
                      isLatest
                        ? "font-semibold text-cyan-300 drop-shadow-[0_0_12px_rgba(34,211,238,0.75)]"
                        : "text-white/90"
                    }
                  >
                    {word}{" "}
                  </motion.span>
                );
              })}
              {isPlaying && visibleCount < bodyWords.length && (
                <span className="inline-block h-4 w-0.5 animate-pulse bg-cyan-300 align-middle" />
              )}
            </p>
          )}
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <div className="relative flex aspect-video w-full min-h-[500px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#070b12]/90 px-6 py-10 text-center shadow-[0_30px_120px_rgba(0,0,0,0.75)] sm:px-14 lg:px-20">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />

      {eyebrow && (
        <div className="mb-6 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-4 py-1 font-mono text-[11px] uppercase tracking-[0.26em] text-cyan-200/90">
          {eyebrow}
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={lineKey}
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -22, scale: 0.97 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 max-w-4xl space-y-6"
        >
          {heading && (
            <motion.div
              key={`flash-${lineKey}`}
              initial={{ opacity: 0, scale: 1.16, filter: "blur(10px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3"
            >
              <div className="bg-gradient-to-r from-cyan-200 via-white to-sky-300 bg-clip-text font-display text-3xl font-bold tracking-tight text-transparent drop-shadow-[0_0_24px_rgba(34,211,238,0.35)] sm:text-5xl lg:text-6xl">
                {heading}
              </div>
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto h-1 w-28 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_18px_rgba(34,211,238,0.8)]"
              />
            </motion.div>
          )}

          {bodyWords.length > 0 && (
            <p
              className={`font-display font-medium leading-[1.42] tracking-tight ${
                heading
                  ? "text-xl text-white/90 sm:text-3xl lg:text-4xl"
                  : "text-2xl text-white/95 sm:text-4xl lg:text-5xl"
              }`}
            >
              {visibleWords.map((word, idx) => {
                const isLatest = isPlaying && idx === visibleWords.length - 1;
                return (
                  <motion.span
                    key={`${lineKey}-w-${idx}`}
                    initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    transition={{ duration: 0.16 }}
                    className={
                      isLatest
                        ? "text-cyan-300 drop-shadow-[0_0_20px_rgba(34,211,238,0.8)]"
                        : "text-white/90"
                    }
                  >
                    {word}{" "}
                  </motion.span>
                );
              })}
              {isPlaying && visibleCount < bodyWords.length && (
                <span className="ml-0.5 inline-block h-[0.9em] w-1 animate-pulse rounded-full bg-cyan-300 align-middle shadow-[0_0_14px_rgba(34,211,238,0.9)]" />
              )}
            </p>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
