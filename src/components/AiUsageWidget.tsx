import { useEffect, useState } from "react";
import { RotateCcw, Sparkles, X } from "lucide-react";
import { useIsAdmin } from "@/hooks/useAdmin";
import { AI_USAGE_EVENT, getAiUsage, resetAiUsage, type AiUsageState } from "@/lib/aiUsage";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

const WIDGET_DISMISSED_KEY = "ignouprep.ai.ring.dismissed";

function formatCompactTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

export function AiUsageWidget() {
  const { isAdmin, loading } = useIsAdmin();
  const [usage, setUsage] = useState<AiUsageState>(() => getAiUsage());
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WIDGET_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onUpdate = () => setUsage(getAiUsage());
    window.addEventListener(AI_USAGE_EVENT, onUpdate);
    window.addEventListener("storage", onUpdate);
    return () => {
      window.removeEventListener(AI_USAGE_EVENT, onUpdate);
      window.removeEventListener("storage", onUpdate);
    };
  }, []);

  if (loading || !isAdmin) return null;

  const toggleDismissed = (next: boolean) => {
    setDismissed(next);
    try {
      if (next) localStorage.setItem(WIDGET_DISMISSED_KEY, "1");
      else localStorage.removeItem(WIDGET_DISMISSED_KEY);
    } catch {
      // Ignore storage errors.
    }
  };

  const remainingTokens = usage.exhausted ? 0 : Math.max(0, usage.dailyBudget - usage.usedTokens);
  const remainingPct = usage.exhausted
    ? 0
    : Math.max(0, Math.min(100, Math.round((remainingTokens / usage.dailyBudget) * 100)));

  const size = 54;
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (remainingPct / 100) * circumference;

  const ringColor = usage.exhausted || remainingPct === 0
    ? "text-red-500"
    : remainingPct <= 25
      ? "text-amber-500"
      : "text-blue-600";

  if (dismissed) {
    return (
      <div className="fixed top-16 right-3 z-40">
        <button
          type="button"
          onClick={() => toggleDismissed(false)}
          title="Show AI usage progress"
          aria-label="Show AI usage progress"
          className="inline-flex h-8 items-center gap-1 rounded-full border border-border/80 bg-background/90 px-2.5 text-xs font-semibold shadow-sm backdrop-blur hover:bg-muted transition"
        >
          <Sparkles className={`h-3.5 w-3.5 ${ringColor}`} />
          <span>AI</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed top-16 right-3 z-40">
      <div className="relative group">
        <button
          type="button"
          onClick={() => toggleDismissed(true)}
          title="Hide AI progress"
          aria-label="Hide AI progress"
          className="absolute -top-1.5 -right-1.5 z-10 inline-flex h-5 w-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm opacity-80 hover:opacity-100 hover:text-destructive transition"
        >
          <X className="h-3 w-3" />
        </button>

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={`AI remaining: ${remainingPct}% (${formatCompactTokens(remainingTokens)} tokens)`}
              aria-label="AI usage progress"
              className="relative flex h-[54px] w-[54px] items-center justify-center rounded-full bg-background/95 shadow-md ring-1 ring-border/70 backdrop-blur hover:ring-primary/50 transition"
            >
              <svg width={size} height={size} className="-rotate-90">
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke="currentColor"
                  strokeWidth={strokeWidth}
                  className="text-muted/60"
                />
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke="currentColor"
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className={`${ringColor} transition-all duration-500`}
                />
              </svg>
              <span className={`absolute text-xs font-bold tracking-tight ${usage.exhausted ? "text-red-500" : "text-foreground"}`}>
                AI
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 p-3.5 text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm flex items-center gap-1.5">
                <Sparkles className={`h-3.5 w-3.5 ${ringColor}`} />
                AI Usage
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${usage.exhausted ? "bg-red-500/15 text-red-600" : "bg-blue-500/15 text-blue-600"}`}>
                {usage.exhausted ? "Exhausted" : `${remainingPct}% left`}
              </span>
            </div>

            <div className="space-y-1 text-muted-foreground">
              <div className="flex justify-between">
                <span>Used today</span>
                <span className="font-mono text-foreground">{formatCompactTokens(usage.usedTokens)} tokens</span>
              </div>
              <div className="flex justify-between">
                <span>Remaining (est.)</span>
                <span className="font-mono text-foreground">{formatCompactTokens(remainingTokens)} tokens</span>
              </div>
              <div className="flex justify-between">
                <span>Requests</span>
                <span className="font-mono text-foreground">{usage.requests}</span>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between border-t border-border/60">
              <span className="text-[10px] text-muted-foreground">Daily budget: {formatCompactTokens(usage.dailyBudget)}</span>
              <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px] gap-1" onClick={() => setUsage(resetAiUsage())}>
                <RotateCcw className="h-3 w-3" /> Reset
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
