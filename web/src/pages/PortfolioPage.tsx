import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { ProgramSummaryRow } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { MiniProgressRing, OwnerCell } from "../components/primitives/Visualizations";

export function PortfolioPage() {
  const { navigate, setActiveProgramId, revision } = useApp();
  const [rows, setRows] = useState<ProgramSummaryRow[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    void api.listPrograms(showArchived).then(setRows);
  }, [showArchived, revision]);

  const columns: ColumnDef<ProgramSummaryRow>[] = [
    {
      key: "name",
      header: "Program",
      sortValue: (r) => r.program.name,
      csvValue: (r) => r.program.name,
      className: "max-w-[225px]",
      render: (r) => <span className="font-medium text-[#1f2128]">{r.program.name}</span>,
    },
    {
      key: "host",
      header: "Host",
      sortValue: (r) => r.program.host,
      className: "max-w-[155px]",
      render: (r) => <span className="text-xs text-[#6e7380]">{r.program.host}</span>,
    },
    {
      key: "phase",
      header: "Phase / RMF",
      nowrap: true,
      sortValue: (r) => r.program.acq_phase,
      render: (r) => (
        <span className="whitespace-nowrap text-xs text-[#4a4f5c]">
          {r.program.acq_phase} · {r.program.rmf_step}
        </span>
      ),
    },
    {
      key: "impact",
      header: "Categorization",
      nowrap: true,
      defaultHidden: true,
      sortValue: (r) => r.program.confidentiality,
      render: (r) => (
        <span className="whitespace-nowrap text-xs text-[#5e6370]">
          {r.program.confidentiality} / {r.program.integrity} / {r.program.availability}
        </span>
      ),
    },
    {
      key: "posture",
      header: "Control readiness",
      nowrap: true,
      sortValue: (r) => (r.posture.total > 0 ? r.posture.satisfied / r.posture.total : 0),
      csvValue: (r) => `${r.posture.satisfied}/${r.posture.total}`,
      render: (r) => {
        const pct = r.posture.total > 0 ? Math.round((r.posture.satisfied / r.posture.total) * 100) : 0;
        return (
          <MiniProgressRing
            pct={pct}
            label={`${pct}% (${r.posture.satisfied}/${r.posture.total})`}
          />
        );
      },
    },
    {
      key: "open",
      header: "Issues",
      align: "right",
      nowrap: true,
      sortValue: (r) => r.open_findings + r.open_poam,
      render: (r) => (
        <span className="num whitespace-nowrap text-xs text-[#5e6370]">
          {r.open_findings} · {r.open_poam}
        </span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.program.owner,
      render: (r) => <OwnerCell name={r.program.owner} />,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (r) => (r.program.archived ? "Archived" : r.program.status),
      render: (r) => (
        <StatusBadge label={r.program.archived ? "Archived" : r.program.status} />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Portfolio</h1>
        <div className="flex items-center gap-2">
          <label className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-xs font-medium text-[#1f2128] cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300 accent-[#0b5cff]"
            />
            Show archived
          </label>
          <button
            type="button"
            onClick={() => navigate("/programs/new")}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New program
          </button>
        </div>
      </div>

      <DataTable
        rows={rows}
        rowKey={(r) => r.program.id}
        columns={columns}
        storageKey="workspace-portfolio"
        searchPlaceholder="Search programs…"
        searchText={(r) => `${r.program.code} ${r.program.name} ${r.program.host} ${r.program.owner}`}
        exportName="portfolio-programs"
        filters={[
          {
            key: "phase",
            label: "Phase",
            options: ["MSA", "TMRR", "EMD", "Production & Deployment", "O&S"].map((v) => ({
              value: v,
              label: v,
            })),
            match: (r, v) => r.program.acq_phase === v,
          },
          {
            key: "impact",
            label: "Confidentiality",
            options: ["High", "Moderate", "Low"].map((v) => ({ value: v, label: v })),
            match: (r, v) => r.program.confidentiality === v,
          },
        ]}
        onRowClick={(r) => {
          setActiveProgramId(r.program.id, r.program.code);
          navigate("/overview", { programCode: r.program.code });
        }}
      />
    </div>
  );
}
