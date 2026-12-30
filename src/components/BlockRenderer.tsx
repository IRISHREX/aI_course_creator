import { motion } from "framer-motion";
import { Sparkles, Copy, Check } from "lucide-react";
import { memo, useState } from "react";
import { MermaidDiagram } from "./Mindmap";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { BlockMath, InlineMath } from "react-katex";
import "katex/dist/katex.min.css";
import { Button } from "./ui/button";

const PIE_COLORS = ["hsl(var(--primary))", "hsl(var(--accent))", "hsl(var(--success))", "hsl(var(--warning))", "hsl(var(--destructive))"];

interface Props {
  block: any;
  wordOffset?: number;
  activeWordIndex?: number | null;
  onWordClick?: (idx: number) => void;
  text?: string;
  isAdmin?: boolean;
  onRepairFlowchart?: (block: any, errorMessage: string) => void | Promise<void>;
  onManualFixFlowchart?: (block: any) => void;
}

/** Strip lightweight inline markers (used when computing tokens for TTS). */
function stripMarkup(s: string): string {
  return s
    .replace(/\$\$([\s\S]+?)\$\$/g, "$1")
    .replace(/\$([^$\n]+?)\$/g, "$1")
    .replace(/\\\[([\s\S]+?)\\\]/g, "$1")
    .replace(/\\\(([\s\S]+?)\\\)/g, "$1")
    .replace(/\*\*\*(.+?)\*\*\*/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`(.+?)`/g, "$1");
}

const stripBold = stripMarkup;

type TextSegment = { type: "text"; value: string } | { type: "math"; value: string };

function splitMathSegments(value: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const pattern = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value))) {
    if (match.index > lastIndex) segments.push({ type: "text", value: value.slice(lastIndex, match.index) });
    const raw = match[0];
    const math = raw.startsWith("$$")
      ? raw.slice(2, -2)
      : raw.startsWith("$")
        ? raw.slice(1, -1)
      : raw.startsWith("\\[") || raw.startsWith("\\(")
        ? raw.slice(2, -2)
        : raw;
    segments.push({ type: "math", value: math.trim() });
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < value.length) segments.push({ type: "text", value: value.slice(lastIndex) });
  return segments.length ? segments : [{ type: "text", value }];
}

/**
 * Render text with **bold** markers expanded, while assigning per-word data-w indices
 * starting at baseIndex. Each whitespace-separated token = one word index, regardless of bold.
 */
function HighlightedText({ value, baseIndex, activeIndex, onWordClick, className = "" }:
  { value: string; baseIndex: number; activeIndex: number | null | undefined; onWordClick?: (i: number) => void; className?: string }) {
  const segments = splitMathSegments(value);
  if (segments.some((segment) => segment.type === "math")) {
    let offset = baseIndex;
    return (
      <span className={className}>
        {segments.map((segment, segmentIndex) => {
          if (segment.type === "math") {
            return <span key={`m${segmentIndex}`} className="mx-1 inline-block align-middle"><InlineMath math={segment.value} /></span>;
          }
          const currentOffset = offset;
          offset += countWords(segment.value);
          return (
            <HighlightedText
              key={`t${segmentIndex}`}
              value={segment.value}
              baseIndex={currentOffset}
              activeIndex={activeIndex}
              onWordClick={onWordClick}
            />
          );
        })}
      </span>
    );
  }

  // Strip markers but remember style ranges over the stripped string.
  const ranges: Array<[number, number, "bold" | "blue" | "red"]> = [];
  let stripped = "";
  let i = 0;
  while (i < value.length) {
    if (value.startsWith("***", i)) {
      const end = value.indexOf("***", i + 3);
      if (end !== -1) {
        const inner = value.slice(i + 3, end);
        const start = stripped.length;
        stripped += inner;
        ranges.push([start, stripped.length, "red"]);
        i = end + 3;
        continue;
      }
    }
    if (value.startsWith("**", i)) {
      const end = value.indexOf("**", i + 2);
      if (end !== -1) {
        const inner = value.slice(i + 2, end);
        const start = stripped.length;
        stripped += inner;
        ranges.push([start, stripped.length, "bold"]);
        i = end + 2;
        continue;
      }
    }
    if (value[i] === "`") {
      const end = value.indexOf("`", i + 1);
      if (end !== -1) {
        const inner = value.slice(i + 1, end);
        const start = stripped.length;
        stripped += inner;
        ranges.push([start, stripped.length, "blue"]);
        i = end + 1;
        continue;
      }
    }
    stripped += value[i];
    i++;
  }

  const styleAt = (start: number, length: number) => {
    const hits = ranges
      .filter(([s, e]) => start < e && start + length > s)
      .map(([, , style]) => style);
    if (hits.includes("red")) return "red";
    if (hits.includes("blue")) return "blue";
    if (hits.includes("bold")) return "bold";
    return null;
  };

  // Walk stripped string, alternating words/whitespace. Assign word indices.
  const out: React.ReactNode[] = [];
  const re = /(\s+|\S+)/g;
  let m: RegExpExecArray | null;
  let wordI = 0;
  let key = 0;
  while ((m = re.exec(stripped))) {
    const tok = m[0];
    const start = m.index;
    if (/^\s+$/.test(tok)) {
      out.push(<span key={`s${key++}`}>{tok}</span>);
    } else {
      const idx = baseIndex + wordI;
      const active = activeIndex === idx;
      const markerStyle = styleAt(start, tok.length);
      const innerClass =
        markerStyle === "red" ? "font-semibold text-red-500" :
        markerStyle === "blue" ? "font-medium text-blue-500" :
        "";
      const inner = markerStyle === "bold" ? <strong>{tok}</strong> : <span className={innerClass}>{tok}</span>;
      out.push(
        <span
          key={`w${key++}`}
          data-w={idx}
          onClick={() => onWordClick?.(idx)}
          className={`${onWordClick ? "cursor-pointer" : ""} rounded px-0.5 transition-colors ${active ? "bg-primary text-primary-foreground" : onWordClick ? "hover:bg-primary/15" : ""}`}
        >
          {inner}
        </span>
      );
      wordI++;
    }
  }
  return <span className={className}>{out}</span>;
}

export function countWords(s: string): number {
  return (stripMarkup(s).match(/\S+/g) || []).length;
}

const HIGHLIGHT_THEMES = [
  { card: "border-l-4 border-sky-500 bg-sky-500/8 dark:bg-sky-500/10", icon: "text-sky-600 dark:text-sky-400" },
  { card: "border-l-4 border-emerald-500 bg-emerald-500/8 dark:bg-emerald-500/10", icon: "text-emerald-600 dark:text-emerald-400" },
  { card: "border-l-4 border-violet-500 bg-violet-500/8 dark:bg-violet-500/10", icon: "text-violet-600 dark:text-violet-400" },
  { card: "border-l-4 border-amber-500 bg-amber-500/8 dark:bg-amber-500/10", icon: "text-amber-600 dark:text-amber-400" },
  { card: "border-l-4 border-rose-500 bg-rose-500/8 dark:bg-rose-500/10", icon: "text-rose-600 dark:text-rose-400" },
];

function pickHighlightTheme(text: string, offset: number) {
  let hash = offset;
  for (let i = 0; i < Math.min(text.length, 48); i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return HIGHLIGHT_THEMES[Math.abs(hash) % HIGHLIGHT_THEMES.length];
}

function toRowCells(r: unknown): string[] {
  if (Array.isArray(r)) return r.map((c) => (c == null ? "" : String(c)));
  if (r && typeof r === "object") return Object.values(r as Record<string, unknown>).map((c) => (c == null ? "" : String(c)));
  if (typeof r === "string") return [r];
  return [];
}

export function blockToText(b: any): string {
  if (!b || typeof b !== "object") return "";
  if (b.type === "text") return stripMarkup(String(b.value || ""));
  if (b.type === "highlight") return stripMarkup(String(b.value || ""));
  if (b.type === "list") {
    const head = b.title ? stripMarkup(String(b.title)) + "." : "";
    const listItems = Array.isArray(b.items) ? b.items : [];
    const items = listItems.map((it: any, i: number) => `${i + 1}. ${stripMarkup(String(it ?? ""))}`).join(". ");
    return [head, items].filter(Boolean).join(" ");
  }
  if (b.type === "timeline") {
    const listItems = Array.isArray(b.items) ? b.items : [];
    return listItems.map((it: any) => `${it?.label ?? ""}: ${it?.desc ?? ""}`).join(". ");
  }
  if (b.type === "table") {
    const headers = Array.isArray(b.headers) ? b.headers : [];
    const header = headers.map((h: any) => String(h ?? "")).join(", ");
    const rawRows = Array.isArray(b.rows) ? b.rows : [];
    const rows = rawRows.map((r: unknown) => toRowCells(r).join(", ")).filter(Boolean).join(". ");
    return [header, rows].filter(Boolean).join(". ");
  }
  if (b.type === "flowchart") return b.title || "Diagram.";
  if (b.type === "chart") return b.title || "Chart.";
  if (b.type === "image") return b.caption || "";
  if (b.type === "math") return b.caption || "Equation.";
  if (b.type === "code") return b.caption || "Code example.";
  return "";
}

function normalizeMathValue(value: unknown, caption: unknown = "") {
  const raw = typeof value === "string" ? value.trim() : "";
  const rawCaption = typeof caption === "string" ? caption.trim() : "";
  if (!raw) return { value: "", caption: rawCaption };

  const patterns = [
    /\$\$([\s\S]+?)\$\$/,
    /\$([^$\n]+?)\$/,
    /\\\[([\s\S]+?)\\\]/,
    /\\\(([\s\S]+?)\\\)/,
  ];
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (!match) continue;
    const equation = match[1].trim();
    const prose = raw.replace(match[0], " ").replace(/\s+/g, " ").trim();
    return { value: equation, caption: [prose, rawCaption].filter(Boolean).join(" ") };
  }

  return { value: raw.replace(/^\$\$?|\$\$?$/g, "").trim(), caption: rawCaption };
}

function CodeBlock({ language, value, caption }: { language: string; value: string; caption?: string }) {
  const [copied, setCopied] = useState(false);
  const html = `<pre><code>${value.replace(/[<>&]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!))}</code></pre>`;

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <figure className="rounded-2xl border border-border overflow-hidden bg-[#0d1117]">
      <div className="flex items-center justify-between px-4 py-2 bg-muted/40 border-b border-border text-xs">
        <span className="font-mono text-primary">{language}</span>
        <Button size="sm" variant="ghost" className="h-7" onClick={copy}>
          {copied ? <Check className="h-3.5 w-3.5 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div
        className="text-sm overflow-auto [&_pre]:!bg-transparent [&_pre]:p-4 [&_pre]:m-0"
        dangerouslySetInnerHTML={{ __html: html || `<pre class="p-4 text-muted-foreground">Loading…</pre>` }}
      />
      {caption && <figcaption className="text-xs text-muted-foreground px-4 py-2 border-t border-border">{caption}</figcaption>}
    </figure>
  );
}

export const BlockRenderer = memo(function BlockRenderer({ block, wordOffset = 0, activeWordIndex, onWordClick, isAdmin = false, onRepairFlowchart, onManualFixFlowchart }: Props) {
  const b = block;
  if (!b) return null;

  if (b.type === "text") {
    return (
      <motion.p initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}
        className="text-[0.95em] leading-7 sm:text-[1.125em] sm:leading-relaxed">
        <HighlightedText value={b.value || ""} baseIndex={wordOffset} activeIndex={activeWordIndex} onWordClick={onWordClick} />
      </motion.p>
    );
  }

  if (b.type === "highlight") {
    const theme = pickHighlightTheme(b.value || "", wordOffset);
    return (
      <motion.div initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}
        className={`flex gap-3 rounded-xl border border-border/50 p-4 sm:p-5 shadow-sm ${theme.card}`}>
        <Sparkles className={`h-5 w-5 flex-none mt-0.5 ${theme.icon}`} />
        <div className="text-[0.9em] leading-7 sm:text-[1em]">
          <HighlightedText value={b.value || ""} baseIndex={wordOffset} activeIndex={activeWordIndex} onWordClick={onWordClick} />
        </div>
      </motion.div>
    );
  }

  if (b.type === "list") {
    let off = wordOffset;
    const titleStripped = b.title ? stripBold(b.title) + "." : "";
    const titleWords = titleStripped ? countWords(titleStripped) : 0;
    return (
      <div className="glass rounded-xl p-4 sm:rounded-2xl sm:p-6">
        {b.title && (
          <div className="mb-4 font-display text-[1em] font-bold sm:text-[1.125em]">
            <HighlightedText value={b.title + "."} baseIndex={off} activeIndex={activeWordIndex} onWordClick={onWordClick} />
          </div>
        )}
        <ul className="space-y-2">
          {(b.items || []).map((it: string, j: number) => {
            const prev = b.items.slice(0, j).reduce((acc: number, s: string, k: number) => acc + countWords(`${k + 1}. ${s}`), 0);
            const itemBase = off + titleWords + prev + 1; // +1 to skip "j."
            return (
              <li key={j} className="flex gap-3 text-[0.9em] leading-7 sm:text-[1em]">
                <span className="h-6 w-6 rounded-full bg-primary/20 text-primary grid place-items-center text-xs font-mono mt-0.5">{j + 1}</span>
                <span><HighlightedText value={it} baseIndex={itemBase} activeIndex={activeWordIndex} onWordClick={onWordClick} /></span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (b.type === "timeline") {
    return (
      <div className="glass rounded-xl p-4 sm:rounded-2xl sm:p-6">
        <div className="space-y-3">
          {(b.items || []).map((it: any, j: number) => (
            <div key={j} className="flex items-center gap-3 sm:gap-4">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-primary font-display text-sm font-bold text-primary-foreground shadow-glow sm:h-12 sm:w-12 sm:text-base">{it.label}</div>
              <div className="flex-1 h-px bg-border" />
              <div className="flex-1 text-sm leading-6">
                <HighlightedText value={it.desc || ""} baseIndex={0} activeIndex={null} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (b.type === "table") {
    const headers = Array.isArray(b.headers) ? b.headers : [];
    const rows = Array.isArray(b.rows) ? b.rows : [];
    return (
      <div className="glass rounded-2xl p-4 overflow-auto">
        {b.title && <div className="font-display font-bold mb-3">{b.title}</div>}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              {headers.map((h: any, i: number) => (
                <th key={i} className="text-left p-2 font-mono text-xs uppercase text-primary">
                  <HighlightedText value={String(h ?? "")} baseIndex={0} activeIndex={null} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r: unknown, i: number) => (
              <tr key={i} className="border-b border-border/40">
                {toRowCells(r).map((c, j) => (
                  <td key={j} className="p-2">
                    <HighlightedText value={c} baseIndex={0} activeIndex={null} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (b.type === "flowchart") {
    return (
      <div className="glass mx-auto w-full max-w-3xl rounded-xl p-3 sm:p-4">
        {b.title && <div className="font-display font-bold mb-2">{b.title}</div>}
        <div className="flex w-full items-center justify-center [&_svg]:max-w-full [&_svg]:h-auto">
          <MermaidDiagram
            code={b.code || "graph TD\nA-->B"}
            isAdmin={isAdmin}
            onRepair={onRepairFlowchart ? (errorMessage) => onRepairFlowchart(b, errorMessage) : undefined}
            onManualFix={onManualFixFlowchart ? () => onManualFixFlowchart(b) : undefined}
          />
        </div>
      </div>

    );
  }

  if (b.type === "chart") {
    const data = b.data || [];
    const variant = b.variant || "bar";
    const chartTooltipStyle = {
      background: "hsl(var(--popover))",
      color: "hsl(var(--popover-foreground))",
      border: "1px solid hsl(var(--border))",
      borderRadius: "10px",
      boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
      fontSize: "12px",
    };
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-border/70 bg-card/90 p-4 sm:p-5 shadow-sm">
        {b.title && <div className="font-display font-bold text-base mb-4">{b.title}</div>}
        <div className="h-56 sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            {variant === "line" ? (
              <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.65} />
                <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "hsl(var(--primary))", strokeWidth: 2, stroke: "hsl(var(--background))" }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            ) : variant === "pie" ? (
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius={42} outerRadius={80} paddingAngle={3} label>
                  {data.map((_: any, i: number) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={chartTooltipStyle} />
              </PieChart>
            ) : (
              <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.65} />
                <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={48}>
                  {data.map((_: any, i: number) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Bar>
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  if (b.type === "image") {
    return (
      <figure className="glass rounded-2xl p-3">
        <img src={b.url} alt={b.caption || ""} className="w-full rounded-xl" loading="lazy" />
        {b.caption && <figcaption className="text-xs text-muted-foreground text-center mt-2">{b.caption}</figcaption>}
      </figure>
    );
  }

  if (b.type === "math") {
    const math = normalizeMathValue(b.value, b.caption);
    return (
      <figure className="glass mx-auto max-w-2xl rounded-xl p-4 overflow-x-auto text-sm sm:text-base">
        {b.display === false
          ? <InlineMath math={math.value || ""} />
          : <BlockMath math={math.value || ""} />}
        {math.caption && <figcaption className="text-xs text-muted-foreground text-center mt-2">{math.caption}</figcaption>}
      </figure>
    );
  }

  if (b.type === "code") {
    return <CodeBlock language={b.language || "plaintext"} value={b.value || ""} caption={b.caption} />;
  }

  return null;
}, (prev, next) => {
  if (
    prev.block !== next.block ||
    prev.wordOffset !== next.wordOffset ||
    prev.isAdmin !== next.isAdmin
  ) {
    return false;
  }
  if (prev.activeWordIndex === next.activeWordIndex) return true;
  const words = countWords(blockToText(next.block));
  const start = next.wordOffset ?? 0;
  const end = start + words;
  const prevIn = prev.activeWordIndex != null && prev.activeWordIndex >= start && prev.activeWordIndex < end;
  const nextIn = next.activeWordIndex != null && next.activeWordIndex >= start && next.activeWordIndex < end;
  return !prevIn && !nextIn;
});
