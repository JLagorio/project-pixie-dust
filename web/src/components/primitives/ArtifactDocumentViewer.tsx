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
import { api } from "../../api/client";
import type { FederatedAiHighlight } from "../../types";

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
    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded border border-[#e3e5e9] bg-[#f6f7f9] px-1.5 py-0.5 text-[11px] font-medium text-[#374151]">
      {label}
    </span>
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
    <div className="overflow-hidden rounded-lg border border-[#e5e7eb] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebedf0] bg-[#fafafa] px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1f2128]">
          <GitFork className="h-3.5 w-3.5 text-[#5e6370]" />
          <span>{spec.diagram_type || "Architecture & Boundary Diagram"}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out diagram"
            className="inline-grid h-7 w-7 place-items-center rounded border border-[#e3e5e9] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="h-7 rounded border border-[#e3e5e9] bg-white px-2 font-mono text-[11px] font-medium text-[#4a4f5c] hover:bg-[#f2f3f5] cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in diagram"
            className="inline-grid h-7 w-7 place-items-center rounded border border-[#e3e5e9] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto bg-white p-3">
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
              <path d="M0,0 L7,3 L0,6 Z" fill="#64748b" />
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
                fill="#f8f9fb"
                stroke="#d5d9e2"
                strokeWidth={1.25}
                strokeDasharray="4 3"
              />
              <text
                x={z.x + 12}
                y={z.y + 18}
                fontSize="9.5"
                fontWeight="700"
                fill="#6e7380"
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
                  stroke="#64748b"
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
                      fill="#ffffff"
                      stroke="#d5d9e2"
                    />
                    <text
                      x={0}
                      y={2}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="600"
                      fill="#374151"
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
                  fill="#ffffff"
                  stroke={active ? "#1f2128" : "#cbd5e1"}
                  strokeWidth={active ? 2 : 1.25}
                />
                {n.stereotype && (
                  <text
                    x={n.x + n.w / 2}
                    y={n.y + 17}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="600"
                    fill="#6e7380"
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
                  fill="#1f2128"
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
                    fill="#475569"
                  >
                    {n.ports.join(" · ")}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="border-t border-[#ebedf0] bg-[#fafafa] px-3.5 py-2 text-[11.5px] text-[#4a4f5c]">
        {selectedNode ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[#1f2128]">{selectedNode.label}</span>
              {selectedNode.stereotype && (
                <span className="ml-2 font-mono text-[11px] text-[#6e7380]">
                  «{selectedNode.stereotype}»
                </span>
              )}
              {selectedNode.ports && selectedNode.ports.length > 0 && (
                <span className="ml-2 font-mono text-[11px] text-[#374151]">
                  Ports: {selectedNode.ports.join(", ")}
                </span>
              )}
            </div>
            <span className="text-[11px] text-[#6e7380]">
              {edges
                .filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
                .map((e) => `${e.label || ""} (${e.protocol || ""})`)
                .join(" · ") || "Boundary block"}
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6e7380]">
            {edges.slice(0, 4).map((e, idx) => (
              <span key={`${e.from}-${e.to}-f-${idx}`}>
                <strong className="font-medium text-[#374151]">{e.label || e.from}</strong>
                {e.protocol ? ` (${e.protocol})` : ""}
              </span>
            ))}
            <span className="ml-auto text-[10.5px] text-[#8a909e]">Click node to inspect</span>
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
          className="rounded bg-[#f3f4f6] px-1.5 py-0.5 font-mono text-[11.5px] text-[#1f2128]"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[#1f2128]">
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
          className="overflow-x-auto rounded-lg border border-[#e5e7eb] bg-[#f8f9fa] p-3 font-mono text-[11.5px] leading-relaxed text-[#1f2128]"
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
        <div key={`tbl-${i}`} className="overflow-x-auto rounded-lg border border-[#e3e5e9]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#f7f8fa] text-[11px] font-semibold text-[#4a4f5c]">
              <tr>
                {headerCells.map((h, ci) => (
                  <th key={ci} className="border-b border-[#e3e5e9] px-3 py-2 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f2f5] bg-white">
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => {
                    const upper = cell.toUpperCase();
                    const pillTone =
                      upper === "PASS" || upper === "APPROVED" || upper === "RETAIN" || upper === "SATISFIED"
                        ? "inline-block rounded bg-[#f3f4f6] px-1.5 py-0.5 font-medium text-[#1f2128]"
                        : upper === "FAIL" || upper === "REJECTED"
                          ? "inline-block rounded bg-[#fef2f2] px-1.5 py-0.5 font-medium text-[#991b1b]"
                          : "";
                    return (
                      <td key={ci} className="px-3 py-2 text-[#1f2128]">
                        {pillTone ? <span className={pillTone}>{cell}</span> : renderInlineMarkdown(cell)}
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
        <h3 key={`h1-${i}`} className="text-[15px] font-bold text-[#1f2128]">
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
          className="pt-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-[#4a4f5c]"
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
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5 text-[12.5px] text-[#2c303a]">
          {items.map((it, idx) => (
            <li key={idx}>{renderInlineMarkdown(it)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[12.5px] leading-relaxed text-[#2c303a]">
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebedf0] pb-2.5 text-xs text-[#6e7380]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <SourceSystemBadge source={sourceSystem} />
          {externalId && (
            <span className="font-mono text-[11.5px] font-medium text-[#1f2128]">
              {externalId}
            </span>
          )}
          {versionLabel && <span>· {versionLabel}</span>}
          {classification && (
            <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[10.5px] font-medium text-[#4a4f5c]">
              {classification}
            </span>
          )}
          {sha256 && (
            <span className="font-mono text-[11px] text-[#8a909e]">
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
              className="inline-flex items-center gap-1 rounded-md border border-[#e3e5e9] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1f2128] hover:bg-[#f4f5f7]"
            >
              <ExternalLink className="h-3 w-3 text-[#6e7380]" />
              Open in {sourceSystem || "source"}
            </a>
          )}
          {fileId && (
            <a
              href={api.fileUrl(fileId, true)}
              className="inline-flex items-center gap-1 rounded-md border border-[#e3e5e9] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1f2128] hover:bg-[#f4f5f7]"
            >
              <Download className="h-3 w-3 text-[#6e7380]" />
              {fileName || "Download"}
            </a>
          )}
        </div>
      </div>

      {highlights && highlights.length > 0 && (
        <div className="space-y-2 border-b border-[#ebedf0] pb-3.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8a909e]">
            Key Excerpts
          </div>
          <div className="space-y-2">
            {highlights.map((hl, idx) => (
              <div
                key={`${hl.locator}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-3 border-l-2 border-[#d0d5dd] py-0.5 pl-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[11px] font-semibold text-[#1f2128]">
                    {hl.locator}
                  </div>
                  <div className="mt-0.5 text-[#4a4f5c]">“{hl.excerpt}”</div>
                </div>
                {onPinHighlight && (
                  <button
                    type="button"
                    onClick={() => onPinHighlight(hl)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-[#e3e5e9] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1f2128] hover:bg-[#f4f5f7] cursor-pointer"
                  >
                    <Pin className="h-3 w-3 text-[#6e7380]" />
                    Use citation
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {hasDiagram && diagramSpecJson && <InteractiveDiagramCanvas specJson={diagramSpecJson} />}

      {hasMarkdown && contentMarkdown && (
        <div className="rounded-lg border border-[#e5e7eb] bg-white p-4">
          <MarkdownDocBody markdown={contentMarkdown} />
        </div>
      )}

      {!hasMarkdown && !hasDiagram && fileId && (
        <div className="rounded-lg border border-[#e5e7eb] bg-[#fafafa] p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1f2128]">
            <FileText className="h-4 w-4 text-[#6e7380]" />
            <span>Attached Artifact: {fileName || title}</span>
          </div>
          <iframe
            title={title}
            src={api.fileUrl(fileId, false)}
            className="h-72 w-full rounded border border-[#e5e7eb] bg-white"
          />
        </div>
      )}
    </div>
  );
}
