const READING_PROGRESS_KEY = "ignouprep.reading.progress.v1";

export type LessonReadingProgress = {
  maxPageIdx: number;
  totalPages: number;
  pct: number;
  updatedAt: number;
};

type ReadingProgressMap = Record<string, LessonReadingProgress>;

function loadMap(): ReadingProgressMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(READING_PROGRESS_KEY);
    return raw ? (JSON.parse(raw) as ReadingProgressMap) : {};
  } catch {
    return {};
  }
}

export function getLessonReadingProgress(topicId: string): LessonReadingProgress | null {
  const map = loadMap();
  return map[topicId] ?? null;
}

export function saveLessonReadingProgress(topicId: string, pageIdx: number, totalPages: number) {
  if (!topicId || totalPages <= 0) return;
  const map = loadMap();
  const prev = map[topicId];
  const clampedPage = Math.max(0, Math.min(pageIdx, totalPages - 1));
  // Keep the furthest page reached unless totalPages changed significantly.
  const maxPageIdx = prev && prev.totalPages === totalPages
    ? Math.max(prev.maxPageIdx, clampedPage)
    : clampedPage;
  const pct = Math.max(0, Math.min(100, Math.round(((maxPageIdx + 1) / totalPages) * 100)));
  map[topicId] = {
    maxPageIdx,
    totalPages,
    pct,
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(READING_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors.
  }
}
