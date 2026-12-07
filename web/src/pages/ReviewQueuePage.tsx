import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, RotateCcw } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { ReviewQueueItem } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";

export function ReviewQueuePage() {
  const { revision, bump, toast, navigate, setActiveProgramId } = useApp();
  const [items, setItems] = useState<ReviewQueueItem[]>([]);
  const [kindFilter, setKindFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.listReviewQueue());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load review queue";
      setError(msg);
      toast(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [revision, load]);

  const filtered = useMemo(
    () => items.filter((item) => kindFilter === "All" || item.kind === kindFilter),
    [items, kindFilter],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const i of items) {
      map[i.kind] = (map[i.kind] || 0) + 1;
    }
    return map;
  }, [items]);

  const handleQuickAction = async (item: ReviewQueueItem, decision: "approve" | "reject") => {
    setBusyId(item.id);
    try {
      if (item.kind === "Evidence") {
        await api.reviewEvidence(item.source_id, {
          status: decision === "approve" ? "Accepted" : "Needs revision",
          note: decision === "approve" ? "Accepted from Review Queue" : "Returned for revision from Review Queue",
        });
      } else if (item.kind === "AI Draft") {
        await api.decideAiDraft(item.source_id, decision === "approve" ? "Approved" : "Rejected");
      } else if (item.kind === "Component Offer") {
        await api.updateComponent(item.source_id, {
          action: decision === "approve" ? "adopt" : "update",
          status: decision === "approve" ? "Adopted" : "Active",
          program_id: item.program_id,
        });
      } else if (item.kind === "SIA Change") {
        await api.updateChange(item.source_id, {
          sia_status: decision === "approve" ? "Approved (No Re-ATO)" : "Requires Re-Assessment",
        });
      } else if (item.kind === "Lifecycle Gate") {
        await api.decideGate(item.source_id, {
          status: decision === "approve" ? "Approved" : "Blocked",
          decision_type: decision === "approve" ? "Approved" : "Deferred",
        });
      }
      bump();
      toast(
        decision === "approve"
          ? `Approved ${item.kind}: ${item.title}`
          : `Returned ${item.kind}: ${item.title}`,
      );
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const columns: ColumnDef<ReviewQueueItem>[] = [
    {
      key: "title",
      header: "Item awaiting review",
      sortValue: (r) => r.title,
      render: (r) => <span className="font-medium text-foreground">{r.title}</span>,
    },
    {
      key: "kind",
      header: "Type",
      nowrap: true,
      sortValue: (r) => r.kind,
      render: (r) => <StatusBadge label={r.kind} />,
    },
    {
      key: "program",
      header: "Program",
      nowrap: true,
      sortValue: (r) => r.program_code,
      render: (r) => <span className="text-xs font-medium text-muted-foreground">{r.program_code}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.owner,
      render: (r) => <span className="whitespace-nowrap text-foreground">{r.owner || "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
    {
      key: "actions",
      header: "Decision",
      align: "right",
      nowrap: true,
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          <Button
            type="button"
            size="xs"
            disabled={busyId === r.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleQuickAction(r, "approve");
            }}
            className="bg-success text-success-foreground hover:bg-success/90"
          >
            <Check className="h-3 w-3 shrink-0" />
            {r.kind === "Component Offer" ? "Adopt" : "Approve"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={busyId === r.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleQuickAction(r, "reject");
            }}
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
            Return
          </Button>
        </div>
      ),
    },
  ];

  const kindChips = [
    { value: "All", label: "All", count: items.length },
    { value: "Evidence", label: "Evidence", count: counts["Evidence"] || 0 },
    { value: "AI Draft", label: "AI Drafts", count: counts["AI Draft"] || 0 },
    { value: "Component Offer", label: "Component Offers", count: counts["Component Offer"] || 0 },
    { value: "SIA Change", label: "SIA Changes", count: counts["SIA Change"] || 0 },
    { value: "Lifecycle Gate", label: "Gates", count: counts["Lifecycle Gate"] || 0 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Review queue</h1>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load review queue</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {kindChips.map((chip) => {
          const active = kindFilter === chip.value;
          return (
            <button
              key={chip.value}
              type="button"
              onClick={() => setKindFilter(chip.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium transition cursor-pointer",
                active
                  ? "border-foreground/25 bg-muted font-semibold text-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span>{chip.label}</span>
              <span className="num text-[12px] opacity-80">{chip.count}</span>
            </button>
          );
        })}
      </div>

      {loading && items.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          rows={filtered}
          loading={loading}
          columns={columns}
          rowKey={(r) => r.id}
          storageKey="workspace-review-queue"
          searchText={(r) => `${r.kind} ${r.program_code} ${r.title} ${r.subtitle} ${r.owner}`}
          emptyTitle="Review queue is clear"
          emptyText="All evidence, AI proposals, component offers, and SIA checks are resolved."
          onRowClick={(r) => {
            if (r.program_id) setActiveProgramId(r.program_id, r.program_code || undefined);
            navigate(r.target_route, { programCode: r.program_code || undefined });
          }}
          onPreview={(r) => {
            if (r.kind === "Evidence") {
              setPreviewTarget({ kind: "evidence", id: r.source_id });
            } else {
              if (r.program_id) setActiveProgramId(r.program_id, r.program_code || undefined);
              navigate(r.target_route, { programCode: r.program_code || undefined });
            }
          }}
          previewLabel={(r) => `Preview ${r.title}`}
        />
      )}

      <RecordPreviewDrawer target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
}
