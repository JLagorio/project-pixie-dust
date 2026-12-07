import { useEffect, useState } from "react";
import { Download, Upload } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { StigRule } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { STIG_SEVERITIES, STIG_STATUSES, toSelectOptions } from "../lib/vocabulary";

export function StigPage() {
  const { activeProgramId, activeProgram, revision, toast, bump, navigate } = useApp();
  const [rules, setRules] = useState<StigRule[]>([]);
  const [checklists, setChecklists] = useState<
    Array<{
      id: string;
      asset_code: string;
      title: string;
      version: string;
      imported_by: string;
      imported_at: string;
      total_rules: number;
      open_count: number;
      naf_count: number;
    }>
  >([]);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [impFilename, setImpFilename] = useState("enclave-baseline.ckl");
  const [impContent, setImpContent] = useState("");
  const [impAsset, setImpAsset] = useState("LRU-001");
  const [impAutoFind, setImpAutoFind] = useState(true);
  const [impBusy, setImpBusy] = useState(false);

  useEffect(() => {
    void Promise.all([
      api.listStig(activeProgramId),
      api.listStigChecklists(activeProgramId).catch(() => []),
    ]).then(([r, chks]) => {
      setRules(r);
      setChecklists(chks);
    });
  }, [activeProgramId, revision]);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!impContent.trim()) {
      toast("Paste or upload a .ckl, .cklb, or XCCDF file first", "error");
      return;
    }
    setImpBusy(true);
    try {
      const res = await api.importStigFile(activeProgramId, {
        filename: impFilename.trim() || "checklist.ckl",
        content: impContent,
        asset_code: impAsset.trim() || "LRU-001",
        auto_open_findings: impAutoFind,
      });
      toast(
        `Imported ${res.total_rules} STIG rule(s) (${res.open_count} Open, ${res.findings_created} finding(s) opened)`,
      );
      setImportOpen(false);
      setImpContent("");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to import STIG checklist", "error");
    } finally {
      setImpBusy(false);
    }
  };

  const openCount = (sev: string) =>
    rules.filter((r) => r.severity === sev && r.status === "Open").length;

  const downloadChecklistJson = () => {
    const payload = {
      program: activeProgram?.program.code || activeProgramId,
      exported_at: new Date().toISOString(),
      rules,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeProgram?.program.code || "program"}-stig-checklist.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const columns: ColumnDef<StigRule>[] = [
    {
      key: "title",
      header: "Requirement",
      sortValue: (r) => r.title,
      render: (r) => <span className="font-medium text-slate-900">{r.title}</span>,
    },
    {
      key: "vuln",
      header: "Vuln ID",
      nowrap: true,
      sortValue: (r) => r.vuln_id,
      render: (r) => <span className="font-mono text-xs font-semibold text-slate-800">{r.vuln_id}</span>,
    },
    {
      key: "rule",
      header: "Rule ID",
      nowrap: true,
      sortValue: (r) => r.rule_id,
      render: (r) => <span className="font-mono text-xs text-slate-500">{r.rule_id}</span>,
    },
    {
      key: "severity",
      header: "CAT",
      nowrap: true,
      sortValue: (r) => r.severity,
      render: (r) => <StatusBadge label={r.severity} />,
    },
    {
      key: "ctl",
      header: "Control",
      nowrap: true,
      sortValue: (r) => r.control_code,
      render: (r) => (
        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-xs font-medium text-[#4a4f5c]">
          {r.control_code}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>STIG checklists</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[#5e6370]">
            <span className="num">
              <strong className="font-semibold text-[#c43230]">{openCount("CAT I")}</strong> CAT I open
            </span>
            <span aria-hidden="true" className="text-[#c5cad4]">·</span>
            <span className="num">
              <strong className="font-semibold text-[#a86200]">{openCount("CAT II")}</strong> CAT II open
            </span>
            <span aria-hidden="true" className="text-[#c5cad4]">·</span>
            <span className="num">
              <strong className="font-semibold text-[#1f2128]">{openCount("CAT III")}</strong> CAT III open
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/programs/${encodeURIComponent(activeProgramId)}/stig/export.ckl`}
            download
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc]"
          >
            <Download className="h-3.5 w-3.5 text-[#5e6370]" />
            Export .ckl
          </a>
          <button
            type="button"
            onClick={downloadChecklistJson}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#5e6370]" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import checklist
          </button>
        </div>
      </div>

      {checklists.length > 0 && (
        <div className="rounded-xl border border-[#e3e5e9] bg-white p-4 space-y-2.5">
          <div className="text-xs font-semibold text-[#5e6370]">
            Imported checklists ({checklists.length})
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {checklists.map((chk) => (
              <div
                key={chk.id}
                className="rounded-lg border border-[#e3e5e9] bg-[#fafbfc] px-3 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#1f2128] truncate">{chk.title}</span>
                  <span className="font-mono text-[11px] font-medium text-[#0b5cff]">
                    {chk.asset_code}
                  </span>
                </div>
                <div className="mt-1 num text-[11.5px] text-[#5e6370]">
                  {chk.total_rules} rules ·{" "}
                  <span className="font-medium text-[#c43230]">{chk.open_count} open</span> ·{" "}
                  <span className="text-[#0b7a53]">{chk.naf_count} NAF</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <DataTable
        rows={rules}
        storageKey={`stig-${activeProgramId}`}
        rowKey={(r) => r.id}
        columns={columns}
        searchPlaceholder="Search STIG rules…"
        searchText={(r) => `${r.vuln_id} ${r.rule_id} ${r.title} ${r.control_code}`}
        exportName={`${activeProgram?.program.code || "program"}-stig`}
        filters={[
          {
            key: "severity",
            label: "Severity",
            options: toSelectOptions(STIG_SEVERITIES),
            match: (r, v) => r.severity === v,
          },
          {
            key: "status",
            label: "Status",
            options: toSelectOptions(STIG_STATUSES),
            match: (r, v) => r.status === v,
          },
        ]}
        onRowClick={(r) => navigate(`/stig/${encodeURIComponent(r.id)}`)}
        onPreview={(r) => setPreviewTarget({ kind: "stig", id: r.id })}
        previewLabel={(r) => `Preview ${r.vuln_id}`}
      />

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? `${rules.findIndex((x) => x.id === previewTarget.id) + 1} of ${rules.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const idx = rules.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: "stig", id: rules[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const idx = rules.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < rules.length - 1
            ? () => setPreviewTarget({ kind: "stig", id: rules[idx + 1].id })
            : undefined;
        })()}
      />
      <Dialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import STIG checklist (.ckl / .cklb / XCCDF)"
      >
        <form onSubmit={handleImport} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Upload checklist file
            </label>
            <input
              type="file"
              accept=".ckl,.cklb,.xml,.json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setImpFilename(f.name);
                setImpContent(await f.text());
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-full file:border file:border-[#e3e5e9] file:bg-[#f7f8fa] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#1f2128]"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Checklist filename</label>
              <input
                required
                value={impFilename}
                onChange={(e) => setImpFilename(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Target asset code</label>
              <input
                value={impAsset}
                onChange={(e) => setImpAsset(e.target.value)}
                placeholder="LRU-001"
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Checklist content (XML / JSON)
            </label>
            <textarea
              rows={5}
              required
              value={impContent}
              onChange={(e) => setImpContent(e.target.value)}
              placeholder="<CHECKLIST>...</CHECKLIST> or CKLB JSON..."
              className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-[11px]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={impAutoFind}
              onChange={(e) => setImpAutoFind(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
            />
            Auto-open findings for Open CAT I / CAT II rules
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={impBusy}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              {impBusy ? "Importing…" : "Import checklist"}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
