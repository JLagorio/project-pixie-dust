import React, { useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  GitFork,
  Pin,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "../../api/client";
import type { FederatedAiHighlight } from "../../types";
import { StatusBadge } from "./StatusBadge";

export interface DiagramZone {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tone?: string;
}

export interface DiagramNode {
  id: string;
  label: string;
  stereotype?: string;
  zone?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  ports?: string[];
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  protocol?: string;
}

export interface DiagramSpec {
  diagram_type?: string;
  zones?: DiagramZone[];
  nodes?: DiagramNode[];
  edges?: DiagramEdge[];
}

export function SourceSystemBadge({ source }: { source?: string }) {
  const label = (source || "Local").trim() || "Local";
  return (
    <Badge
      variant="outline"
      className="shrink-0 whitespace-nowrap rounded border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground"
    >
      {label}
    </Badge>
  );
}

function InteractiveDiagramCanvas({ specJson }: { specJson: string }) {
  const [zoom, setZoom] = useState(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const spec = useMemo<DiagramSpec | null>(() => {
    try {
      const parsed = JSON.parse(specJson) as DiagramSpec;
      if (parsed && Array.isArray(parsed.nodes) && parsed.nodes.length > 0) return parsed;
    } catch {
      /* ignore invalid diagram json */
    }
    return null;
  }, [specJson]);

  if (!spec) return null;

  const zones = spec.zones || [];
  const nodes = spec.nodes || [];
  const edges = spec.edges || [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) || null : null;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <GitFork className="h-3.5 w-3.5 text-muted-foreground" />
          <span>{spec.diagram_type || "Architecture & Boundary Diagram"}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out diagram"
            className="h-7 w-7 rounded border-input text-muted-foreground hover:text-foreground"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setZoom(1)}
            className="h-7 rounded border-input px-2 font-mono text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            {Math.round(zoom * 100)}%
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in diagram"
            className="h-7 w-7 rounded border-input text-muted-foreground hover:text-foreground"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto bg-card p-3">
        <svg
          viewBox="0 0 780 320"
          style={{ width: `${Math.round(zoom * 100)}%`, minWidth: 560 }}
          className="mx-auto block h-auto select-none"
        >
          <defs>
            <marker
              id="pa-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L7,3 L0,6 Z" fill="var(--muted-foreground)" />
            </marker>
          </defs>

          {zones.map((z) => (
            <g key={z.id}>
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx={8}
                fill="var(--muted)"
                stroke="var(--border)"
                strokeWidth={1.25}
                strokeDasharray="4 3"
              />
              <text
                x={z.x + 12}
                y={z.y + 18}
                fontSize="9.5"
                fontWeight="700"
                fill="var(--muted-foreground)"
              >
                {z.label.toUpperCase()}
              </text>
            </g>
          ))}

          {edges.map((e, i) => {
            const src = nodeMap.get(e.from);
            const dst = nodeMap.get(e.to);
            if (!src || !dst) return null;
            const srcCx = src.x + src.w / 2;
            const srcCy = src.y + src.h / 2;
            const dstCx = dst.x + dst.w / 2;
            const dstCy = dst.y + dst.h / 2;
            const dx = dstCx - srcCx;
            const dy = dstCy - srcCy;
            let x1 = srcCx;
            let y1 = srcCy;
            let x2 = dstCx;
            let y2 = dstCy;
            if (Math.abs(dx) >= Math.abs(dy)) {
              if (dx >= 0) {
                x1 = src.x + src.w;
                x2 = dst.x;
              } else {
                x1 = src.x;
                x2 = dst.x + dst.w;
              }
            } else if (dy >= 0) {
              y1 = src.y + src.h;
              y2 = dst.y;
            } else {
              y1 = src.y;
              y2 = dst.y + dst.h;
            }
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const showPill = Math.abs(x2 - x1) >= 85 && Boolean(e.protocol || e.label);
            return (
              <g key={`${e.from}-${e.to}-${i}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.5}
                  strokeOpacity={0.85}
                  markerEnd="url(#pa-arrow)"
                />
                {showPill && (
                  <g transform={`translate(${mx}, ${my - 8})`}>
                    <rect
                      x={-54}
                      y={-9}
                      width={108}
                      height={16}
                      rx={4}
                      fill="var(--card)"
                      stroke="var(--border)"
                    />
                    <text
                      x={0}
                      y={2}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="600"
                      fill="var(--foreground)"
                    >
                      {e.protocol || e.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {nodes.map((n) => {
            const active = selectedNodeId === n.id;
            return (
              <g
                key={n.id}
                onClick={() => setSelectedNodeId(active ? null : n.id)}
                className="cursor-pointer"
              >
                <rect
                  x={n.x}
                  y={n.y}
                  width={n.w}
                  height={n.h}
                  rx={8}
                  fill="var(--card)"
                  stroke={active ? "var(--primary)" : "var(--border)"}
                  strokeWidth={active ? 2 : 1.25}
                />
                {n.stereotype && (
                  <text
                    x={n.x + n.w / 2}
                    y={n.y + 17}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="600"
                    fill="var(--muted-foreground)"
                  >
                    «{n.stereotype}»
                  </text>
                )}
                <text
                  x={n.x + n.w / 2}
                  y={n.y + 34}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="700"
                  fill="var(--foreground)"
                >
                  {n.label}
                </text>
                {n.ports && n.ports.length > 0 && (
                  <text
                    x={n.x + n.w / 2}
                    y={n.y + 52}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontFamily="monospace"
                    fill="var(--muted-foreground)"
                  >
                    {n.ports.join(" · ")}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="border-t border-border bg-muted/40 px-3.5 py-2 text-[11.5px] text-muted-foreground">
        {selectedNode ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-foreground">{selectedNode.label}</span>
              {selectedNode.stereotype && (
                <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                  «{selectedNode.stereotype}»
                </span>
              )}
              {selectedNode.ports && selectedNode.ports.length > 0 && (
                <span className="ml-2 font-mono text-[11px] text-foreground">
                  Ports: {selectedNode.ports.join(", ")}
                </span>
              )}
            </div>
            <span className="text-[11px] text-muted-foreground">
              {edges
                .filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
                .map((e) => `${e.label || ""} (${e.protocol || ""})`)
                .join(" · ") || "Boundary block"}
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {edges.slice(0, 4).map((e, idx) => (
              <span key={`${e.from}-${e.to}-f-${idx}`}>
                <strong className="font-medium text-foreground">{e.label || e.from}</strong>
                {e.protocol ? ` (${e.protocol})` : ""}
              </span>
            ))}
            <span className="ml-auto text-[10.5px] text-muted-foreground">Click node to inspect</span>
          </div>
        )}
      </div>
    </div>
  );
}

function renderInlineMarkdown(text: string): React.ReactNode {
  const segments = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return segments.map((seg, i) => {
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11.5px] text-foreground"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
      return (
        <strong key={i} className="font-semibold text-foreground">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{seg}</React.Fragment>;
  });
}

function MarkdownDocBody({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={`pre-${i}`}
          className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-[11.5px] leading-relaxed text-foreground"
        >
          {codeLines.join("\n")}
        </pre>,
      );
      continue;
    }

    if (line.trim().startsWith("|") && i + 1 < lines.length && lines[i + 1].includes("---")) {
      const headerCells = line
        .trim()
        .slice(1, line.trim().endsWith("|") ? -1 : undefined)
        .split("|")
        .map((c) => c.trim());
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const rowCells = lines[i]
          .trim()
          .slice(1, lines[i].trim().endsWith("|") ? -1 : undefined)
          .split("|")
          .map((c) => c.trim());
        bodyRows.push(rowCells);
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-muted text-[11px] font-semibold text-muted-foreground">
              <tr>
                {headerCells.map((h, ci) => (
                  <th key={ci} className="border-b border-border px-3 py-2 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-card">
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => {
                    const upper = cell.toUpperCase();
                    const isOk =
                      upper === "PASS" ||
                      upper === "APPROVED" ||
                      upper === "RETAIN" ||
                      upper === "SATISFIED";
                    const isBad = upper === "FAIL" || upper === "REJECTED";
                    return (
                      <td key={ci} className="px-3 py-2 text-foreground">
                        {isOk ? (
                          <StatusBadge label={cell} tone="ok" />
                        ) : isBad ? (
                          <StatusBadge label={cell} tone="bad" />
                        ) : (
                          renderInlineMarkdown(cell)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (line.startsWith("# ")) {
      blocks.push(
        <h3 key={`h1-${i}`} className="text-[15px] font-bold text-foreground">
          {renderInlineMarkdown(line.slice(2))}
        </h3>,
      );
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h4
          key={`h2-${i}`}
          className="pt-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-muted-foreground"
        >
          {renderInlineMarkdown(line.slice(3))}
        </h4>,
      );
      i++;
      continue;
    }
    if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))
      ) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5 text-[12.5px] text-foreground">
          {items.map((it, idx) => (
            <li key={idx}>{renderInlineMarkdown(it)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[12.5px] leading-relaxed text-foreground">
        {renderInlineMarkdown(line)}
      </p>,
    );
    i++;
  }

  return <div className="space-y-3">{blocks}</div>;
}

export function ArtifactDocumentViewer({
  title,
  sourceSystem,
  externalId,
  externalUrl,
  classification,
  versionLabel,
  sha256,
  fileId,
  fileName,
  contentMarkdown,
  diagramSpecJson,
  highlights,
  onPinHighlight,
}: {
  title: string;
  sourceSystem?: string;
  externalId?: string;
  externalUrl?: string;
  classification?: string;
  versionLabel?: string;
  sha256?: string;
  fileId?: string | null;
  fileName?: string;
  contentMarkdown?: string;
  diagramSpecJson?: string;
  highlights?: FederatedAiHighlight[];
  onPinHighlight?: (h: FederatedAiHighlight) => void;
}) {
  const hasDiagram = Boolean(diagramSpecJson && diagramSpecJson.trim());
  const hasMarkdown = Boolean(contentMarkdown && contentMarkdown.trim());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5 text-xs text-muted-foreground">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <SourceSystemBadge source={sourceSystem} />
          {externalId && (
            <span className="font-mono text-[11.5px] font-medium text-foreground">
              {externalId}
            </span>
          )}
          {versionLabel && <span>· {versionLabel}</span>}
          {classification && (
            <Badge
              variant="secondary"
              className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground"
            >
              {classification}
            </Badge>
          )}
          {sha256 && (
            <span className="font-mono text-[11px] text-muted-foreground">
              sha:{sha256.slice(0, 12)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {externalUrl && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:bg-muted"
            >
              <ExternalLink className="h-3 w-3 text-muted-foreground" />
              Open in {sourceSystem || "source"}
            </a>
          )}
          {fileId && (
            <a
              href={api.fileUrl(fileId, true)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:bg-muted"
            >
              <Download className="h-3 w-3 text-muted-foreground" />
              {fileName || "Download"}
            </a>
          )}
        </div>
      </div>

      {highlights && highlights.length > 0 && (
        <div className="space-y-2 border-b border-border pb-3.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Key Excerpts
          </div>
          <div className="space-y-2">
            {highlights.map((hl, idx) => (
              <div
                key={`${hl.locator}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-3 border-l-2 border-border py-0.5 pl-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[11px] font-semibold text-foreground">
                    {hl.locator}
                  </div>
                  <div className="mt-0.5 text-muted-foreground">“{hl.excerpt}”</div>
                </div>
                {onPinHighlight && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onPinHighlight(hl)}
                    className="shrink-0 rounded border-input px-2 py-0.5 text-[11px]"
                  >
                    <Pin className="h-3 w-3 text-muted-foreground" />
                    Use citation
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {hasDiagram && diagramSpecJson && <InteractiveDiagramCanvas specJson={diagramSpecJson} />}

      {hasMarkdown && contentMarkdown && (
        <div className="rounded-lg border border-border bg-card p-4">
          <MarkdownDocBody markdown={contentMarkdown} />
        </div>
      )}

      {!hasMarkdown && !hasDiagram && fileId && (
        <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-foreground">
            <FileText className="h-4 w-4 text-muted-foreground" />
            <span>Attached Artifact: {fileName || title}</span>
          </div>
          <iframe
            title={title}
            src={api.fileUrl(fileId, false)}
            className="h-72 w-full rounded border border-border bg-background"
          />
        </div>
      )}
    </div>
  );
}
