import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Pencil, RotateCcw, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Node { id: string; label: string; info?: string; detail?: string; description?: string; children?: Node[] }

type MermaidApi = typeof import("mermaid").default;
let mermaidPromise: Promise<MermaidApi> | null = null;

function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((module) => {
      const mermaid = module.default;
      mermaid.initialize({
        startOnLoad: false,
        suppressErrorRendering: true,
        theme: "base",
        securityLevel: "loose",
        fontFamily: "inherit",
        themeVariables: {
          background: "transparent",
          primaryColor: "#e0f2fe",
          primaryTextColor: "#0f172a",
          primaryBorderColor: "#0284c7",
          secondaryColor: "#ede9fe",
          secondaryTextColor: "#1e1b4b",
          secondaryBorderColor: "#7c3aed",
          tertiaryColor: "#dcfce7",
          tertiaryTextColor: "#052e16",
          tertiaryBorderColor: "#16a34a",
          lineColor: "#64748b",
          textColor: "#334155",
          edgeLabelBackground: "#f8fafc",
        },
      });
      return mermaid;
    });
  }
  return mermaidPromise;
}

const BRANCH_COLORS = [
  { bg: "hsl(186 100% 18% / 0.9)", border: "hsl(186 100% 58%)", text: "hsl(190 35% 96%)", soft: "hsl(186 100% 55% / 0.16)" },
  { bg: "hsl(270 70% 22% / 0.9)", border: "hsl(270 90% 68%)", text: "hsl(270 60% 96%)", soft: "hsl(270 90% 65% / 0.16)" },
  { bg: "hsl(145 58% 19% / 0.9)", border: "hsl(145 80% 55%)", text: "hsl(145 55% 96%)", soft: "hsl(145 80% 55% / 0.15)" },
  { bg: "hsl(38 80% 21% / 0.9)", border: "hsl(45 100% 60%)", text: "hsl(45 70% 96%)", soft: "hsl(45 100% 60% / 0.16)" },
  { bg: "hsl(340 72% 20% / 0.9)", border: "hsl(340 90% 67%)", text: "hsl(340 65% 97%)", soft: "hsl(340 90% 67% / 0.16)" },
  { bg: "hsl(210 78% 21% / 0.9)", border: "hsl(210 95% 63%)", text: "hsl(210 70% 97%)", soft: "hsl(210 95% 63% / 0.16)" },
];

function cleanLabel(value: unknown) {
  return String(value || "Untitled").replace(/\s+/g, " ").trim().slice(0, 120);
}

function cleanInfo(node: Node) {
  return String(node.info || node.detail || node.description || "").replace(/\s+/g, " ").trim().slice(0, 150);
}

function sanitizeMermaidFlowchart(code: string): string {
  const cleanLabel = (label: string) => String(label || "")
    .replace(/^["']|["']$/g, "")
    .replace(/\[([^\]]+)]/g, "$1")
    .replace(/[[\]]/g, "")
    .replace(/\|([^|]+)\|/g, "abs($1)")
    .replace(/\|/g, "/")
    .replace(/>/g, " greater than ")
    .replace(/</g, " less than ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/"/g, "'");

  const source = String(code || "").trim();
  let out = "";
  let i = 0;

  while (i < source.length) {
    const idMatch = source.slice(i).match(/^([A-Za-z][\w-]*)(\s*)(\{|\[)/);
    if (!idMatch || (i > 0 && /[\w-]/.test(source[i - 1]))) {
      out += source[i++];
      continue;
    }

    const [, id, , open] = idMatch;
    const close = open === "[" ? "]" : "}";
    let cursor = i + idMatch[0].length;
    let depth = 1;
    let quoted = false;
    let label = "";

    while (cursor < source.length) {
      const char = source[cursor];
      if (char === "\"" && source[cursor - 1] !== "\\") quoted = !quoted;
      if (!quoted && char === open) depth++;
      if (!quoted && char === close) {
        depth--;
        if (depth === 0) break;
      }
      label += char;
      cursor++;
    }

    if (depth !== 0) {
      out += source[i++];
      continue;
    }

    out += open === "["
      ? `${id}["${cleanLabel(label)}"]`
      : `${id}{"${cleanLabel(label)}"}`;
    i = cursor + 1;
  }

  return out
    .split(/\r?\n/)
    .flatMap((line) => {
      const compound = line.match(/^(\s*)((?:[A-Za-z][\w-]*\s*&\s*)+[A-Za-z][\w-]*)(\s*(?:-->|---|==>|-.->)\s*.+)$/);
      if (!compound) return [line];
      const [, indent, sources, tail] = compound;
      return sources.split("&").map((source) => `${indent}${source.trim()}${tail}`);
    })
    .map((line) => line.replace(/;\s*$/, ""))
    .join("\n");
}

function simplifyMermaidFlowchart(code: string): string {
  return code
    .split(/\r?\n/)
    .map((line) => line
      .replace(/\s+--\s+([^-\n|]+?)\s+-->\s+/g, " --> ")
      .replace(/\s+--\|([^|\n]+)\|-->\s+/g, " --> ")
      .replace(/\s+-->\|([^|\n]+)\|\s+/g, " --> ")
      .replace(/;\s*$/, ""))
    .join("\n");
}

function mermaidCandidates(code: string): string[] {
  const trimmed = String(code || "").trim();
  if (!trimmed) return [];
  const withHeader = /^(graph|flowchart)\s+(TD|TB|BT|LR|RL)\b/i.test(trimmed) ? trimmed : `graph TD\n${trimmed}`;
  const quoted = sanitizeMermaidFlowchart(withHeader);
  const simplified = simplifyMermaidFlowchart(quoted);
  return Array.from(new Set([
    quoted,
    simplified,
    withHeader,
    trimmed,
  ].filter(Boolean)));
}

function isMermaidErrorSvg(svg: string) {
  return /Syntax error in text|mermaid version|class="error-text"|<text[^>]*>Syntax error/i.test(svg);
}

type PositionedNode = {
  node: Node;
  depth: number;
  branchIndex: number;
  x: number;
  y: number;
  parentKey?: string;
  key: string;
  angle: number;
};

const CANVAS = { width: 1160, height: 780, cx: 580, cy: 390 };
type SavedPositions = Record<string, { x: number; y: number }>;
type DragState = { key: string; startClientX: number; startClientY: number; startX: number; startY: number } | null;

function polarPoint(angle: number, radius: number, wave = 0) {
  return {
    x: CANVAS.cx + Math.cos(angle) * radius + Math.sin(angle * 3) * wave,
    y: CANVAS.cy + Math.sin(angle) * radius + Math.cos(angle * 2) * wave,
  };
}

function getNodeBounds(item: PositionedNode, padding = 24) {
  const info = cleanInfo(item.node);
  const { width, height } = nodeSize(item.depth, Boolean(info));
  return {
    width,
    height,
    left: item.x - width / 2 - padding,
    right: item.x + width / 2 + padding,
    top: item.y - height / 2 - padding,
    bottom: item.y + height / 2 + padding,
  };
}

function resolveNodeOverlaps(nodes: PositionedNode[]) {
  const resolved = nodes.map((item) => ({ ...item }));

  for (let pass = 0; pass < 90; pass += 1) {
    let moved = false;

    for (let i = 0; i < resolved.length; i += 1) {
      for (let j = i + 1; j < resolved.length; j += 1) {
        const a = resolved[i];
        const b = resolved[j];
        const aBounds = getNodeBounds(a);
        const bBounds = getNodeBounds(b);
        const overlapX = Math.min(aBounds.right, bBounds.right) - Math.max(aBounds.left, bBounds.left);
        const overlapY = Math.min(aBounds.bottom, bBounds.bottom) - Math.max(aBounds.top, bBounds.top);
        if (overlapX <= 0 || overlapY <= 0) continue;

        const dx = b.x - a.x || Math.cos((i + j + 1) * 1.7);
        const dy = b.y - a.y || Math.sin((i + j + 1) * 1.7);
        const length = Math.hypot(dx, dy) || 1;
        const push = Math.min(34, Math.max(6, Math.min(overlapX, overlapY) / 2 + 4));
        const pushX = (dx / length) * push;
        const pushY = (dy / length) * push;

        const aFixed = a.depth === 0;
        const bFixed = b.depth === 0;
        if (!aFixed) {
          a.x -= bFixed ? pushX * 1.5 : pushX;
          a.y -= bFixed ? pushY * 1.5 : pushY;
        }
        if (!bFixed) {
          b.x += aFixed ? pushX * 1.5 : pushX;
          b.y += aFixed ? pushY * 1.5 : pushY;
        }

        [a, b].forEach((item) => {
          const info = cleanInfo(item.node);
          const { width, height } = nodeSize(item.depth, Boolean(info));
          const clamped = clampNodePosition(item.x, item.y, width, height);
          item.x = clamped.x;
          item.y = clamped.y;
        });
        moved = true;
      }
    }

    if (!moved) break;
  }

  return resolved;
}

function layoutMindmap(root: Node) {
  const positioned: PositionedNode[] = [];
  const branches = Array.isArray(root?.children) ? root.children : [];
  positioned.push({ node: root, depth: 0, branchIndex: 0, x: CANVAS.cx, y: CANVAS.cy, key: "root", angle: -Math.PI / 2 });

  const addChildren = (node: Node, parent: PositionedNode, depth: number, branchIndex: number, baseAngle: number) => {
    const rawChildren = Array.isArray(node?.children) ? node.children : [];
    const children = rawChildren.slice(0, depth === 1 ? 5 : 4);
    if (!children.length || depth > 3) return;
    const spread = depth === 1 ? 1.08 : 0.68;
    const radius = depth === 1 ? 355 : 505;
    children.forEach((child, childIndex) => {
      const offset = children.length === 1 ? 0 : (childIndex / (children.length - 1) - 0.5) * spread;
      const angle = baseAngle + offset;
      const point = polarPoint(angle, radius, depth === 1 ? 18 : 10);
      const key = `${parent.key}-${child.id || child.label}-${childIndex}`;
      const current = { node: child, depth: depth + 1, branchIndex, x: point.x, y: point.y, parentKey: parent.key, key, angle };
      positioned.push(current);
      addChildren(child, current, depth + 1, branchIndex, angle);
    });
  };

  branches.forEach((branch, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(branches.length, 1);
    const point = polarPoint(angle, 215, 18);
    const key = `root-${branch.id || branch.label}-${index}`;
    const current = { node: branch, depth: 1, branchIndex: index, x: point.x, y: point.y, parentKey: "root", key, angle };
    positioned.push(current);
    addChildren(branch, current, 1, index, angle);
  });

  return resolveNodeOverlaps(positioned);
}

function storageKeyForMindmap(root: Node | null | undefined) {
  if (!root) return "mindmap-layout-empty";
  const branches = Array.isArray(root.children) ? root.children : [];
  const raw = `${root.id || "root"}:${root.label || ""}:${branches.map((child) => child?.id || child?.label || "").join("|")}`;
  return `mindmap-layout:${encodeURIComponent(raw).slice(0, 220)}`;
}

function readSavedPositions(storageKey: string): SavedPositions {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function nodeSize(depth: number, hasInfo: boolean) {
  const isRoot = depth === 0;
  return {
    width: isRoot ? 192 : depth === 1 ? 162 : 140,
    height: isRoot ? 88 : hasInfo ? 88 : 64,
  };
}

function clampNodePosition(x: number, y: number, width: number, height: number) {
  return {
    x: Math.min(Math.max(x, width / 2 + 10), CANVAS.width - width / 2 - 10),
    y: Math.min(Math.max(y, height / 2 + 10), CANVAS.height - height / 2 - 10),
  };
}

export interface MindmapCard {
  key: string;
  label: string;
  info: string;
  depth: number;
}

export function flattenMindmapCards(data: Node | null | undefined): MindmapCard[] {
  if (!data) return [];
  return layoutMindmap(data).map((item) => ({
    key: item.key,
    label: cleanLabel(item.node.label),
    info: cleanInfo(item.node),
    depth: item.depth,
  }));
}

function MindmapNode({
  item,
  isDragging,
  isActive = false,
  isDimmed = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  item: PositionedNode;
  isDragging: boolean;
  isActive?: boolean;
  isDimmed?: boolean;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>, item: PositionedNode, width: number, height: number) => void;
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>, item: PositionedNode, width: number, height: number) => void;
  onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const { node, depth, branchIndex, x, y } = item;
  const color = BRANCH_COLORS[Math.max(0, branchIndex) % BRANCH_COLORS.length];
  const info = cleanInfo(node);
  const isRoot = depth === 0;
  const { width, height } = nodeSize(depth, Boolean(info));
  return (
    <div
      className={`absolute touch-none select-none rounded-xl border p-3 text-center shadow-sm backdrop-blur-sm transition-all duration-500 hover:z-20 hover:scale-105 ${
        isDragging ? "z-30 scale-105 cursor-grabbing" : isActive ? "z-30 scale-105 cursor-grab" : "cursor-grab"
      }`}
      onPointerDown={(event) => onPointerDown(event, item, width, height)}
      onPointerMove={(event) => onPointerMove(event, item, width, height)}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        left: x - width / 2,
        top: y - height / 2,
        width,
        minHeight: height,
        opacity: isDimmed ? 0.28 : 1,
        background: isRoot ? "hsl(var(--primary))" : depth === 1 ? color.bg : `linear-gradient(135deg, ${color.soft}, hsl(var(--card) / 0.88))`,
        borderColor: isActive ? "#67e8f9" : isRoot ? "hsl(var(--primary-foreground) / 0.45)" : color.border,
        boxShadow: isActive
          ? "0 0 0 3px rgba(103, 232, 249, 0.85), 0 0 42px rgba(34, 211, 238, 0.55)"
          : isDragging
            ? `0 18px 42px ${color.soft}, 0 0 0 2px ${color.border}`
            : isRoot ? "0 0 30px hsl(var(--primary) / 0.35)" : `0 0 ${depth === 1 ? 26 : 14}px ${color.soft}`,
      }}
    >
      {!isRoot && (
        <span
          className="mx-auto mb-1 block h-2 w-8 rounded-full"
          style={{ background: color.border, boxShadow: `0 0 12px ${color.border}` }}
        />
      )}
      <div
        className={`break-words font-display font-semibold leading-tight ${isRoot ? "text-base" : depth === 1 ? "text-sm" : "text-xs"}`}
        style={{ color: isRoot ? "hsl(var(--primary-foreground))" : depth === 1 ? color.text : "hsl(var(--foreground))" }}
      >
        {cleanLabel(node.label)}
      </div>
      {info && (
        <div
          className={`mt-1 text-[9.5px] leading-[1.25] ${isActive ? "" : "line-clamp-3"}`}
          style={{ color: isRoot ? "hsl(var(--primary-foreground) / 0.78)" : depth === 1 ? color.text : "hsl(var(--muted-foreground))" }}
        >
          {info}
        </div>
      )}
    </div>
  );
}

export function Mindmap({
  data,
  exportMode = false,
  fitView = false,
  fitHeight = false,
  activeKey = null,
}: {
  data: Node | null | undefined;
  exportMode?: boolean;
  fitView?: boolean;
  fitHeight?: boolean;
  activeKey?: string | null;
}) {
  const storageKey = useMemo(() => storageKeyForMindmap(data), [data]);
  const basePositioned = useMemo(() => data ? layoutMindmap(data) : [], [data]);
  const [savedPositions, setSavedPositions] = useState<SavedPositions>(() => readSavedPositions(storageKey));
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState>(null);

  useEffect(() => {
    setSavedPositions(readSavedPositions(storageKey));
    setDraggingKey(null);
    dragRef.current = null;
  }, [storageKey]);

  useEffect(() => {
    if (!fitView || !containerRef.current) return;
    const updateSize = () => {
      if (!containerRef.current) return;
      setContainerSize({
        width: containerRef.current.clientWidth || 0,
        height: containerRef.current.clientHeight || 0,
      });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [fitView, fitHeight]);

  const computeScale = () => {
    if (!fitView || !containerSize.width) return 1;
    const wScale = (containerSize.width - 16) / CANVAS.width;
    if (fitHeight && containerSize.height > 0) {
      const hScale = (containerSize.height - 16) / CANVAS.height;
      return Math.min(1, Math.max(0.2, Math.min(wScale, hScale)));
    }
    return Math.min(1, Math.max(0.58, wScale));
  };

  const positioned = useMemo(() => basePositioned.map((item) => {
    const saved = savedPositions[item.key];
    return saved ? { ...item, x: saved.x, y: saved.y } : item;
  }), [basePositioned, savedPositions]);

  const persistPositions = (next: SavedPositions) => {
    localStorage.setItem(storageKey, JSON.stringify(next));
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>, item: PositionedNode) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { key: item.key, startClientX: event.clientX, startClientY: event.clientY, startX: item.x, startY: item.y };
    setDraggingKey(item.key);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>, item: PositionedNode, width: number, height: number) => {
    const drag = dragRef.current;
    if (!drag || drag.key !== item.key) return;
    const scale = computeScale();
    const nextPoint = clampNodePosition(
      drag.startX + (event.clientX - drag.startClientX) / scale,
      drag.startY + (event.clientY - drag.startClientY) / scale,
      width,
      height,
    );
    setSavedPositions((current) => {
      const next = { ...current, [item.key]: nextPoint };
      persistPositions(next);
      return next;
    });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    setDraggingKey(null);
  };

  const resetLayout = () => {
    localStorage.removeItem(storageKey);
    setSavedPositions({});
  };

  if (!data) return null;
  const branches = Array.isArray(data.children) ? data.children : [];
  const byKey = new Map(positioned.map((item) => [item.key, item]));
  const activeTarget = activeKey ? byKey.get(activeKey) : undefined;
  const scale = computeScale();
  const zoomFactor = activeTarget
    ? Math.min(2.45, Math.max(1.65, 1.95 / Math.max(scale, 0.45)))
    : 1;
  const zoomTransform = activeTarget
    ? `scale(${zoomFactor}) translate(${(CANVAS.cx - activeTarget.x) * scale}px, ${(CANVAS.cy - activeTarget.y) * scale}px)`
    : "scale(1) translate(0px, 0px)";

  return (
    <div
      ref={containerRef}
      className={`w-full rounded-xl border border-border/70 bg-background/35 ${
        fitHeight
          ? "flex h-full items-center justify-center overflow-hidden p-2"
          : `p-3 ${exportMode ? "overflow-visible" : "overflow-auto"}`
      }`}
      style={exportMode ? { width: CANVAS.width + 24 } : undefined}
    >
      {branches.length > 0 ? (
        <div
          className="relative mx-auto overflow-hidden"
          style={{ width: CANVAS.width * scale, height: CANVAS.height * scale, minWidth: fitView ? undefined : CANVAS.width }}
        >
          <div
            className="h-full w-full"
            style={{
              transform: zoomTransform,
              transformOrigin: "center center",
              transition: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
          <div
            className="relative"
            style={{ width: CANVAS.width, height: CANVAS.height, transform: `scale(${scale})`, transformOrigin: "top left" }}
          >
            {!exportMode && (
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-2 top-2 z-40 h-8 bg-background/70 px-2 text-xs backdrop-blur"
                onClick={resetLayout}
                title="Reset mind map layout"
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset layout
              </Button>
            )}
            <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} aria-hidden="true">
              {[130, 235, 370, 505].map((radius) => (
                <circle
                  key={radius}
                  cx={CANVAS.cx}
                  cy={CANVAS.cy}
                  r={radius}
                  fill="none"
                  stroke="hsl(var(--border))"
                  strokeDasharray="5 8"
                  strokeOpacity="0.46"
                />
              ))}
              {branches.map((_branch, index) => {
                const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(branches.length, 1);
                const end = polarPoint(angle, 535);
                return <line key={index} x1={CANVAS.cx} y1={CANVAS.cy} x2={end.x} y2={end.y} stroke="hsl(var(--border))" strokeOpacity="0.28" />;
              })}
              {positioned.filter((item) => item.parentKey).map((item) => {
                const parent = byKey.get(item.parentKey!);
                if (!parent) return null;
                const color = BRANCH_COLORS[item.branchIndex % BRANCH_COLORS.length];
                const midRadius = item.depth === 1 ? 70 : 34;
                const cx1 = parent.x + Math.cos(parent.angle) * midRadius;
                const cy1 = parent.y + Math.sin(parent.angle) * midRadius;
                const cx2 = item.x - Math.cos(item.angle) * midRadius;
                const cy2 = item.y - Math.sin(item.angle) * midRadius;
                return (
                  <path
                    key={`${parent.key}-${item.key}`}
                    d={`M ${parent.x} ${parent.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${item.x} ${item.y}`}
                    fill="none"
                    stroke={color.border}
                    strokeWidth={item.depth === 1 ? 3 : 1.7}
                    strokeOpacity={item.depth === 1 ? 0.9 : 0.72}
                  />
                );
              })}
            </svg>
            {positioned.map((item) => (
              <MindmapNode
                key={item.key}
                item={item}
                isDragging={draggingKey === item.key}
                isActive={Boolean(activeKey && item.key === activeKey)}
                isDimmed={Boolean(activeKey && item.key !== activeKey)}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
              />
            ))}
          </div>
          </div>
        </div>
      ) : (
        <div className="text-center text-sm text-muted-foreground">No branches in this mind map yet.</div>
      )}
    </div>
  );
}

/** Generic mermaid renderer for flowcharts */
export function MermaidDiagram({
  code,
  isAdmin = false,
  onRepair,
  onManualFix,
}: {
  code: string;
  isAdmin?: boolean;
  onRepair?: (errorMessage: string) => void | Promise<void>;
  onManualFix?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [repairing, setRepairing] = useState(false);
  useEffect(() => {
    if (!code) return;
    let active = true;
    setError("");
    setSvg("");
    if (ref.current) ref.current.innerHTML = "";
    const candidates = mermaidCandidates(code);
    loadMermaid().then(async (mermaid) => {
      let lastError = "";
      for (const candidate of candidates) {
        const id = "md-" + Math.random().toString(36).slice(2, 9);
        try {
          const result = await mermaid.render(id, candidate);
          const nextSvg = result.svg || "";
          if (!nextSvg || isMermaidErrorSvg(nextSvg)) {
            lastError = "Mermaid graph could not render";
            continue;
          }
          return nextSvg;
        } catch (err: unknown) {
          lastError = err instanceof Error ? err.message : "Mermaid graph could not render";
        } finally {
          document.getElementById(`d${id}`)?.remove();
          document.getElementById(id)?.remove();
        }
      }
      throw new Error(lastError || "Mermaid graph could not render");
    }).then((nextSvg) => {
      if (active) setSvg(nextSvg);
    }).catch(err => {
      if (active) setError(err?.message || "Mermaid graph could not render");
    });
    return () => { active = false; };
  }, [code]);

  const repair = async () => {
    if (!onRepair) return;
    setRepairing(true);
    try {
      await onRepair(error);
    } finally {
      setRepairing(false);
    }
  };

  if (error) {
    if (!isAdmin) return null;
    return (
      <div className="rounded-xl border border-destructive/35 bg-destructive/5 p-3 text-sm">
        <div className="font-medium text-destructive">Mermaid graph needs repair</div>
        <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{error}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="neon" size="sm" onClick={repair} disabled={repairing || !onRepair}>
            {repairing ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Wand2 className="mr-1 h-3.5 w-3.5" />}
            Reimagine graph
          </Button>
          <Button variant="outline" size="sm" onClick={onManualFix} disabled={!onManualFix}>
            <Pencil className="mr-1 h-3.5 w-3.5" />
            Manual fix
          </Button>
        </div>
      </div>
    );
  }

  return <div ref={ref} className="w-full [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-full [&_svg]:max-w-full" dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />;
}
