import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  ClipboardCheck,
  Cpu,
  Eye,
  FileText,
  FolderCheck,
  Layers,
  ListChecks,
  Plus,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { RecordDetailBundle } from "../../types";
import { StatusBadge } from "./StatusBadge";

export type MappedRecordKind =
  | "system"
  | "control"
  | "requirement"
  | "evidence"
  | "asset"
  | "finding"
  | "poam"
  | "risk"
  | "stig"
  | "assessment";

export interface MappedItem {
  id: string;
  kind: MappedRecordKind;
  code?: string;
  title: string;
  status?: string;
  route: string;
}

interface RelatedRecordsCardProps {
  title: string;
  icon: ReactNode;
  items: MappedItem[];
  emptyMessage: string;
  onOpenRecord: (item: MappedItem) => void;
  onPreviewRecord?: (item: MappedItem) => void;
  onOpenFullRecord?: (item: MappedItem) => void;
  onAdd?: () => void;
  addLabel?: string;
}

export function RelatedRecordsCard({
  title,
  icon,
  items,
  emptyMessage,
  onOpenRecord,
  onPreviewRecord,
  onOpenFullRecord,
  onAdd,
  addLabel = "Add",
}: RelatedRecordsCardProps) {
  return (
    <Card className="gap-0 overflow-hidden rounded-[10px] border-border bg-card p-0 text-card-foreground shadow-none">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-muted-foreground">{icon}</span>
          <h4 className="truncate text-[13px] font-semibold text-foreground">{title}</h4>
          <Badge
            variant="secondary"
            className="num bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
          >
            {items.length}
          </Badge>
        </div>
        {onAdd && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={onAdd}
            title={addLabel}
            aria-label={addLabel}
            className="h-6 rounded-md border-input px-2 text-[11.5px] font-medium"
          >
            <Plus className="h-3 w-3" />
            <span>{addLabel}</span>
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <div className="flex items-center justify-between gap-2 px-3.5 py-3 text-[12.5px] text-muted-foreground">
          <span>{emptyMessage}</span>
        </div>
      ) : (
        <ul className="divide-y divide-border/70">
          {items.map((item) => (
            <li
              key={`${item.kind}-${item.id}`}
              className="group flex items-center justify-between gap-2 px-3.5 py-2 transition-colors hover:bg-muted/40"
            >
              <button
                type="button"
                onClick={() => (onPreviewRecord ? onPreviewRecord(item) : onOpenRecord(item))}
                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
              >
                {item.code && (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                    {item.code}
                  </span>
                )}
                <span className="truncate text-[13px] font-medium text-foreground group-hover:text-primary">
                  {item.title}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                {item.status && <StatusBadge label={item.status} />}
                {onPreviewRecord && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    data-preview-btn="true"
                    title={`Quick preview ${item.title}`}
                    aria-label={`Quick preview ${item.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPreviewRecord(item);
                    }}
                    className="h-7 w-7 rounded-md text-muted-foreground hover:bg-primary-soft hover:text-primary"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                )}
                {onOpenFullRecord && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    title={`Open ${item.title}`}
                    aria-label={`Open ${item.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenFullRecord(item);
                    }}
                    className="h-7 w-7 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function MappedElementsStack({
  bundle,
  onOpenRecord,
  onPreviewRecord,
  onOpenFullRecord,
  showEmptyCore = true,
  actions,
}: {
  bundle: RecordDetailBundle<unknown>;
  onOpenRecord: (item: MappedItem) => void;
  onPreviewRecord?: (item: MappedItem) => void;
  onOpenFullRecord?: (item: MappedItem) => void;
  showEmptyCore?: boolean;
  actions?: Partial<Record<MappedRecordKind, { label: string; onAdd: () => void }>>;
}) {
  const kind = bundle.kind;

  const systemItems: MappedItem[] = (bundle.systems || []).map((s) => ({
    id: s.id,
    kind: "system",
    code: s.code,
    title: s.name,
    status: s.status,
    route: `/systems/${encodeURIComponent(s.id)}`,
  }));

  const controlItems: MappedItem[] = (bundle.controls || []).map((c) => ({
    id: c.id,
    kind: "control",
    code: c.code,
    title: c.title,
    status: c.implementation_status,
    route: `/controls/${encodeURIComponent(c.code)}`,
  }));

  const reqItems: MappedItem[] = (bundle.requirements || []).map((r) => ({
    id: r.id,
    kind: "requirement",
    code: r.code,
    title: r.title,
    status: r.status,
    route: `/requirements/${encodeURIComponent(r.id)}`,
  }));

  const evItems: MappedItem[] = (bundle.evidence || []).map((e) => ({
    id: e.id,
    kind: "evidence",
    code: e.code,
    title: e.title,
    status: e.status,
    route: `/evidence/${encodeURIComponent(e.id)}`,
  }));

  const assetItems: MappedItem[] = (bundle.inventory_assets || []).map((a) => ({
    id: a.id,
    kind: "asset",
    code: a.code,
    title: a.name,
    status: a.status,
    route: `/inventory/${encodeURIComponent(a.id)}`,
  }));

  const findingItems: MappedItem[] = (bundle.findings || []).map((f) => ({
    id: f.id,
    kind: "finding",
    code: f.severity,
    title: f.title,
    status: f.status,
    route: `/findings/${encodeURIComponent(f.id)}`,
  }));

  const poamItems: MappedItem[] = (bundle.poam_items || []).map((p) => ({
    id: p.id,
    kind: "poam",
    code: p.code,
    title: p.title,
    status: p.status,
    route: `/poam/${encodeURIComponent(p.id)}`,
  }));

  const riskItems: MappedItem[] = (bundle.risks || []).map((r) => ({
    id: r.id,
    kind: "risk",
    code: r.severity,
    title: r.title,
    status: r.status,
    route: `/risks/${encodeURIComponent(r.id)}`,
  }));

  const stigItems: MappedItem[] = (bundle.stig_rules || []).map((s) => ({
    id: s.id,
    kind: "stig",
    code: s.vuln_id,
    title: s.title,
    status: s.status,
    route: `/stig/${encodeURIComponent(s.id)}`,
  }));

  const groups: Array<{
    key: MappedRecordKind;
    title: string;
    icon: ReactNode;
    items: MappedItem[];
    emptyMessage: string;
    core?: boolean;
  }> = [
    {
      key: "system",
      title: "Systems & subsystems",
      icon: <Layers className="h-4 w-4" />,
      items: systemItems,
      emptyMessage: "Not scoped to a specific subsystem yet.",
      core: kind !== "system",
    },
    {
      key: "control",
      title: "Controls",
      icon: <Shield className="h-4 w-4" />,
      items: controlItems,
      emptyMessage: "No controls mapped yet.",
      core: kind !== "control",
    },
    {
      key: "requirement",
      title: "Requirements",
      icon: <FileText className="h-4 w-4" />,
      items: reqItems,
      emptyMessage: "No requirements linked yet.",
      core: kind !== "requirement",
    },
    {
      key: "evidence",
      title: "Evidence",
      icon: <FolderCheck className="h-4 w-4" />,
      items: evItems,
      emptyMessage: "No evidence artifacts attached yet.",
      core: kind !== "evidence",
    },
    {
      key: "asset",
      title: "System inventory assets",
      icon: <Cpu className="h-4 w-4" />,
      items: assetItems,
      emptyMessage: "No inventory assets assigned to this scope.",
      core: kind === "system" || kind === "stig",
    },
    {
      key: "finding",
      title: "Findings",
      icon: <ShieldAlert className="h-4 w-4" />,
      items: findingItems,
      emptyMessage: "No assessment findings linked.",
      core: kind === "system" || kind === "control" || kind === "poam",
    },
    {
      key: "poam",
      title: "POA&M items",
      icon: <ListChecks className="h-4 w-4" />,
      items: poamItems,
      emptyMessage: "No active POA&M items.",
    },
    {
      key: "risk",
      title: "Risks",
      icon: <AlertTriangle className="h-4 w-4" />,
      items: riskItems,
      emptyMessage: "No associated risk items.",
    },
    {
      key: "stig",
      title: "STIG checks",
      icon: <ClipboardCheck className="h-4 w-4" />,
      items: stigItems,
      emptyMessage: "No STIG benchmark checks linked.",
    },
  ];

  const visible = groups.filter((g) => {
    if (g.key === kind) return false;
    if (g.items.length > 0) return true;
    return showEmptyCore && Boolean(g.core);
  });

  if (visible.length === 0) {
    return (
      <div className="rounded-[10px] border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-[13px] text-muted-foreground">
        No related records mapped yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {visible.map((group) => (
        <RelatedRecordsCard
          key={group.key}
          title={group.title}
          icon={group.icon}
          items={group.items}
          emptyMessage={group.emptyMessage}
          onOpenRecord={onOpenRecord}
          onPreviewRecord={onPreviewRecord}
          onOpenFullRecord={onOpenFullRecord}
          onAdd={actions?.[group.key]?.onAdd}
          addLabel={actions?.[group.key]?.label}
        />
      ))}
    </div>
  );
}

export function countMappedElements(bundle: RecordDetailBundle<unknown> | null): number {
  if (!bundle) return 0;
  const k = bundle.kind;
  return (
    (k === "system" ? 0 : (bundle.systems || []).length) +
    (k === "control" ? 0 : (bundle.controls || []).length) +
    (k === "requirement" ? 0 : (bundle.requirements || []).length) +
    (k === "evidence" ? 0 : (bundle.evidence || []).length) +
    (k === "asset" ? 0 : (bundle.inventory_assets || []).length) +
    (k === "finding" ? 0 : (bundle.findings || []).length) +
    (k === "poam" ? 0 : (bundle.poam_items || []).length) +
    (k === "risk" ? 0 : (bundle.risks || []).length) +
    (k === "stig" ? 0 : (bundle.stig_rules || []).length)
  );
}
