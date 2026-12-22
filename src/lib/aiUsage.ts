export const AI_USAGE_EVENT = "ignouprep:ai-usage";
const AI_USAGE_STORAGE_KEY = "ignouprep.ai.usage.v1";
const DEFAULT_DAILY_TOKEN_BUDGET = 1_000_000;

export type AiUsageState = {
  date: string;
  usedTokens: number;
  promptTokens: number;
  completionTokens: number;
  requests: number;
  dailyBudget: number;
  exhausted: boolean;
  lastUpdated: number;
};

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getAiUsage(): AiUsageState {
  const today = todayKey();
  try {
    const raw = localStorage.getItem(AI_USAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiUsageState>;
      if (parsed.date === today) {
        return {
          date: today,
          usedTokens: Number(parsed.usedTokens || 0),
          promptTokens: Number(parsed.promptTokens || 0),
          completionTokens: Number(parsed.completionTokens || 0),
          requests: Number(parsed.requests || 0),
          dailyBudget: Number(parsed.dailyBudget || DEFAULT_DAILY_TOKEN_BUDGET),
          exhausted: Boolean(parsed.exhausted),
          lastUpdated: Number(parsed.lastUpdated || Date.now()),
        };
      }
    }
  } catch {
    // Ignore malformed storage and return fresh daily state.
  }
  return {
    date: today,
    usedTokens: 0,
    promptTokens: 0,
    completionTokens: 0,
    requests: 0,
    dailyBudget: DEFAULT_DAILY_TOKEN_BUDGET,
    exhausted: false,
    lastUpdated: Date.now(),
  };
}

function saveAiUsage(state: AiUsageState): AiUsageState {
  try {
    localStorage.setItem(AI_USAGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors.
  }
  window.dispatchEvent(new CustomEvent(AI_USAGE_EVENT, { detail: state }));
  return state;
}

export function recordAiUsage(update: {
  tokens?: number;
  promptTokens?: number;
  completionTokens?: number;
  exhausted?: boolean;
}): AiUsageState {
  const current = getAiUsage();
  const next: AiUsageState = {
    ...current,
    usedTokens: current.usedTokens + Math.max(0, Number(update.tokens || 0)),
    promptTokens: current.promptTokens + Math.max(0, Number(update.promptTokens || 0)),
    completionTokens: current.completionTokens + Math.max(0, Number(update.completionTokens || 0)),
    requests: current.requests + (update.exhausted ? 0 : 1),
    exhausted: typeof update.exhausted === "boolean" ? update.exhausted : current.exhausted,
    lastUpdated: Date.now(),
  };
  return saveAiUsage(next);
}

export function resetAiUsage(): AiUsageState {
  return saveAiUsage({
    date: todayKey(),
    usedTokens: 0,
    promptTokens: 0,
    completionTokens: 0,
    requests: 0,
    dailyBudget: DEFAULT_DAILY_TOKEN_BUDGET,
    exhausted: false,
    lastUpdated: Date.now(),
  });
}
