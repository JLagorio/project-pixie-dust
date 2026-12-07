import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Inbox, RotateCcw } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { ReviewQueueItem } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";

export function ReviewQueuePage() {
  const { revision, bump, toast, navigate, setActiveProgramId } = useApp();
  const [items, setItems] = useState<ReviewQueueItem[]>([]);
  const [kindFilter, setKindFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setItems(await api.listReviewQueue());
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to load review queue", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [revision]);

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
      render: (r) => <span className="font-medium text-slate-900">{r.title}</span>,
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
      render: (r) => <span className="text-xs font-medium text-slate-600">{r.program_code}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.owner,
      render: (r) => <span className="whitespace-nowrap text-slate-700">{r.owner || "—"}</span>,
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
          <button
            type="button"
            disabled={busyId === r.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleQuickAction(r, "approve");
            }}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
          >
            <Check className="h-3 w-3 shrink-0" />
            {r.kind === "Component Offer" ? "Adopt" : "Approve"}
          </button>
          <button
            type="button"
            disabled={busyId === r.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleQuickAction(r, "reject");
            }}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-2.5 py-1 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8] disabled:opacity-60 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
            Return
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (r.program_id) setActiveProgramId(r.program_id, r.program_code || undefined);
              navigate(r.target_route, { programCode: r.program_code || undefined });
            }}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-2.5 py-1 text-xs text-[#4a4f5c] hover:bg-[#f6f7f8] cursor-pointer"
          >
            Open
            <ArrowRight className="h-3 w-3 shrink-0" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Review queue</h1>
        <div className="w-52">
          <Select
            variant="compact"
            ariaLabel="Filter queue type"
            value={kindFilter}
            onChange={setKindFilter}
            options={[
              { value: "All", label: `All pending (${items.length})` },
              { value: "Evidence", label: `Evidence (${counts["Evidence"] || 0})` },
              { value: "AI Draft", label: `AI Drafts (${counts["AI Draft"] || 0})` },
              { value: "Component Offer", label: `Component Offers (${counts["Component Offer"] || 0})` },
              { value: "SIA Change", label: `SIA Changes (${counts["SIA Change"] || 0})` },
              { value: "Lifecycle Gate", label: `Lifecycle Gates (${counts["Lifecycle Gate"] || 0})` },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {[
          { label: "Total pending", val: items.length },
          { label: "Evidence reviews", val: counts["Evidence"] || 0 },
          { label: "AI proposals", val: counts["AI Draft"] || 0 },
          { label: "Component offers", val: counts["Component Offer"] || 0 },
          { label: "SIA & gates", val: (counts["SIA Change"] || 0) + (counts["Lifecycle Gate"] || 0) },
        ].map((card) => (
          <div
            key={card.label}
            className="flex min-w-0 flex-col justify-between rounded-xl border border-[#e3e5e9] bg-white p-3.5"
          >
            <div className="whitespace-nowrap text-xs font-medium text-[#5e6370]">{card.label}</div>
            <div className="num mt-1 text-xl font-semibold text-[#1f2128]">{card.val}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading pending reviews…
        </div>
      ) : (
        <DataTable
          rows={filtered}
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

      {items.length === 0 && !loading && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <Inbox className="h-4 w-4" />
          Zero items awaiting decision across all active programs.
        </div>
      )}

      <RecordPreviewDrawer target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
}
