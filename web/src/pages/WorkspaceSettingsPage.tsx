import { useEffect, useState } from "react";
import { Database, Download, RotateCcw } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { WorkspaceHealth } from "../types";
import { Dialog } from "../components/primitives/Dialog";
import { StatusBadge } from "../components/primitives/StatusBadge";

export function WorkspaceSettingsPage() {
  const { bump, toast, revision } = useApp();
  const [health, setHealth] = useState<WorkspaceHealth | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    void api.health().then(setHealth);
  }, [revision]);

  const doReset = async () => {
    try {
      await api.resetWorkspace();
      setConfirmOpen(false);
      toast("Workspace SQLite database reset to baseline seed");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-5">
      <h1>Workspace &amp; database</h1>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Local SQLite Engine</h2>
              <p className="text-xs text-slate-500">{health?.db || "Loading…"}</p>
            </div>
          </div>
          {health && <StatusBadge label={health.ok ? "Connected" : "Degraded"} />}
        </div>

        {health && (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["Programs", health.programs_count],
              ["Controls", health.controls_count],
              ["Evidence", health.evidence_count],
              ["Uploaded files", health.files_count],
              ["Audit events", health.audit_count],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="whitespace-nowrap text-xs text-slate-500">{label}</div>
                <div className="num mt-1 text-xl font-semibold text-slate-900">{val}</div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a
            href="/api/export/workspace"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-3.5 py-2 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8]"
          >
            <Download className="h-3.5 w-3.5" />
            Download workspace JSON backup
          </a>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset local database
          </button>
        </div>
      </section>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Reset SQLite workspace?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={doReset}
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Reset database
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          This runs `POST /api/reset` against SQLite and re-seeds the initial workspace tables.
        </p>
      </Dialog>
    </div>
  );
}
