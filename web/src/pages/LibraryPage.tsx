import React, { useEffect, useState } from "react";
import { Download, Plus, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type {
  DataCallQuestion,
  DataCallRecord,
  FrameworkOverlay,
  IntegrationConnector,
  ReportRecord,
} from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { Drawer } from "../components/primitives/Drawer";
import { EditableProse } from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";

type LibTab = "frameworks" | "integrations" | "data-calls" | "reports";

export function LibraryPage({ initialTab = "frameworks" }: { initialTab?: LibTab }) {
  const { revision, bump, toast, activeProgramId, activeProgram, navigate } = useApp();
  const [tab, setTab] = useState<LibTab>(initialTab);
  const [frameworks, setFrameworks] = useState<FrameworkOverlay[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationConnector[]>([]);
  const [dataCalls, setDataCalls] = useState<DataCallRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);

  const [fwOpen, setFwOpen] = useState(false);
  const [fwCode, setFwCode] = useState("");
  const [fwName, setFwName] = useState("");
  const [fwKind, setFwKind] = useState("Overlay");
  const [fwCount, setFwCount] = useState("24");
  const [fwDesc, setFwDesc] = useState("");
  const [previewFw, setPreviewFw] = useState<FrameworkOverlay | null>(null);

  const [selectedDc, setSelectedDc] = useState<DataCallRecord | null>(null);
  const [dcQuestions, setDcQuestions] = useState<DataCallQuestion[]>([]);

  const [repOpen, setRepOpen] = useState(false);
  const [repTitle, setRepTitle] = useState("");
  const [repKind, setRepKind] = useState("Executive Posture");
  const [repFmt, setRepFmt] = useState("JSON");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.listFrameworks(),
      api.listIntegrations(),
      api.listDataCalls(),
      api.listReports(),
    ])
      .then(([fw, intg, dc, rep]) => {
        setFrameworks(fw);
        setIntegrations(intg);
        setDataCalls(dc);
        setReports(rep);
      })
      .catch(() => {});
  }, [revision]);

  const switchTab = (next: LibTab) => {
    setTab(next);
    navigate(`/${next}`);
  };

  const handleCreateFramework = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createFramework({
        code: fwCode,
        name: fwName,
        kind: fwKind,
        control_count: Number(fwCount) || 20,
        description: fwDesc,
      });
      setFwOpen(false);
      setFwCode("");
      setFwName("");
      setFwDesc("");
      bump();
      toast(`Created ${created.kind} ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleApplyFramework = async (fw: FrameworkOverlay) => {
    try {
      await api.applyFramework(fw.id, activeProgramId);
      bump();
      toast(`Applied ${fw.code} to ${activeProgram?.program.code || activeProgramId}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const openDcDrawer = (dc: DataCallRecord) => {
    setSelectedDc(dc);
    try {
      setDcQuestions(JSON.parse(dc.questions_json) as DataCallQuestion[]);
    } catch {
      setDcQuestions([]);
    }
  };

  const saveQuestionAnswer = async (qId: string, answer: string) => {
    if (!selectedDc) return;
    const next = dcQuestions.map((q) =>
      q.id === qId
        ? { ...q, answer, status: answer.trim() ? "Answered" : "Open" }
        : q,
    );
    setDcQuestions(next);
    const allAnswered = next.every((q) => q.answer.trim().length > 0);
    const updated = await api.updateDataCall(selectedDc.id, {
      questions_json: JSON.stringify(next),
      status: allAnswered ? "Ready for review" : "In progress",
    });
    setSelectedDc(updated);
    bump();
    toast(`Saved response in ${updated.code}`);
  };

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createReport({
        title: repTitle,
        kind: repKind,
        format: repFmt,
        program_id: activeProgramId,
      });
      setRepOpen(false);
      setRepTitle("");
      bump();
      toast(`Created report ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const fwCols: ColumnDef<FrameworkOverlay>[] = [
    {
      key: "name",
      header: "Framework / Overlay",
      sortValue: (f) => f.name,
      render: (f) => <span className="font-semibold text-slate-900">{f.name}</span>,
    },
    { key: "kind", header: "Kind", nowrap: true, sortValue: (f) => f.kind, render: (f) => <StatusBadge label={f.kind} /> },
    {
      key: "cnt",
      header: "Controls",
      align: "right",
      nowrap: true,
      sortValue: (f) => f.control_count,
      render: (f) => <span className="num whitespace-nowrap font-mono text-xs text-slate-700">{f.control_count}</span>,
    },
    {
      key: "prog",
      header: "Applied to",
      render: (f) => (
        <span className="text-xs text-slate-600">{f.applied_programs.join(", ") || "None"}</span>
      ),
    },
    {
      key: "act",
      header: "Action",
      align: "right",
      nowrap: true,
      render: (f) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void handleApplyFramework(f);
          }}
          className="shrink-0 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-2.5 py-1 text-xs font-medium text-[#0b5cff] hover:bg-[#eef4ff] cursor-pointer"
        >
          Apply to {activeProgram?.program.code || "program"}
        </button>
      ),
    },
  ];

  const dcCols: ColumnDef<DataCallRecord>[] = [
    {
      key: "title",
      header: "Questionnaire",
      sortValue: (d) => d.title,
      render: (d) => <span className="font-semibold text-slate-900">{d.title}</span>,
    },
    {
      key: "requester",
      header: "Requester",
      nowrap: true,
      sortValue: (d) => d.requester,
      render: (d) => <span className="text-xs text-slate-600">{d.requester}</span>,
    },
    { key: "owner", header: "Owner", nowrap: true, sortValue: (d) => d.owner, render: (d) => <span className="whitespace-nowrap">{d.owner}</span> },
    { key: "due", header: "Due", nowrap: true, sortValue: (d) => d.due_date, render: (d) => <span className="num whitespace-nowrap text-xs text-slate-600">{d.due_date}</span> },
    { key: "status", header: "Status", nowrap: true, sortValue: (d) => d.status, render: (d) => <StatusBadge label={d.status} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Library</h1>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "frameworks" && (
            <button
              type="button"
              onClick={() => setFwOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Create overlay
            </button>
          )}
          {tab === "reports" && (
            <button
              type="button"
              onClick={() => setRepOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New report
            </button>
          )}
        </div>
      </div>

      <LineTabs
        ariaLabel="Library views"
        tabs={[
          { id: "frameworks" as LibTab, label: "Frameworks & overlays", count: frameworks.length },
          { id: "integrations" as LibTab, label: "Integrations", count: integrations.length },
          { id: "data-calls" as LibTab, label: "Data calls", count: dataCalls.length },
          { id: "reports" as LibTab, label: "Reports", count: reports.length },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {tab === "frameworks" && (
        <DataTable
          rows={frameworks}
          columns={fwCols}
          rowKey={(f) => f.id}
          storageKey="library-frameworks"
          searchText={(f) => `${f.code} ${f.name} ${f.kind} ${f.description}`}
          onRowClick={(f) => navigate(`/frameworks/${encodeURIComponent(f.id)}`)}
          onPreview={(f) => setPreviewFw(f)}
          previewLabel={(f) => `Preview ${f.name}`}
          emptyTitle="No frameworks"
        />
      )}

      {tab === "integrations" && (
        <div className="grid gap-4 md:grid-cols-2">
          {integrations.map((intg) => (
            <div key={intg.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{intg.name}</div>
                  <div className="text-xs text-slate-500">{intg.category} · {intg.code}</div>
                </div>
                <StatusBadge label={intg.status} />
              </div>
              <p className="text-xs text-slate-600">{intg.config_note}</p>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 truncate">
                {intg.endpoint}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-slate-500">
                  {intg.synced_items} synced items · {intg.last_sync.slice(0, 10)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const next = intg.status === "Connected" ? "Disconnected" : "Connected";
                      await api.updateIntegration(intg.id, { status: next });
                      bump();
                      toast(`${intg.name} ${next.toLowerCase()}`);
                    }}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-3 py-1 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
                  >
                    {intg.status === "Connected" ? "Disconnect" : "Connect"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = await api.syncIntegration(intg.id);
                      bump();
                      toast(`Synced ${updated.name} (${updated.synced_items} items)`);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Sync now
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "data-calls" && (
        <DataTable
          rows={dataCalls}
          columns={dcCols}
          rowKey={(d) => d.id}
          searchText={(d) => `${d.code} ${d.title} ${d.requester} ${d.owner}`}
          onRowClick={openDcDrawer}
          emptyTitle="No customer data calls"
        />
      )}

      {tab === "reports" && (
        <div className="grid gap-4 md:grid-cols-3">
          {reports.map((rep) => (
            <div key={rep.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-blue-700">{rep.code}</div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900">{rep.title}</div>
                </div>
                <StatusBadge label={rep.format} />
              </div>
              <div className="text-xs text-slate-500">
                {rep.kind} · {rep.schedule} · Last run {rep.last_generated.slice(0, 10)}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    await api.generateReport(rep.id);
                    bump();
                    toast(`Generated fresh ${rep.code}`);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Generate
                </button>
                <a
                  href={
                    rep.kind === "OSCAL SSP"
                      ? `/api/programs/${encodeURIComponent(rep.program_id)}/ssp/export/oscal`
                      : rep.kind === "POA&M Register"
                        ? `/api/programs/${encodeURIComponent(rep.program_id)}/export/poam`
                        : `/api/export/workspace`
                  }
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-3 py-1.5 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8]"
                >
                  <Download className="h-3 w-3" />
                  Download
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={fwOpen}
        onClose={() => setFwOpen(false)}
        title="Create framework / security overlay"
        footer={
          <>
            <button type="button" onClick={() => setFwOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="fw-create-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Create overlay</button>
          </>
        }
      >
        <form id="fw-create-form" onSubmit={handleCreateFramework} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={fwCode} onChange={(e) => setFwCode(e.target.value)} placeholder="SOSA-OVL" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
              <Select value={fwKind} onChange={setFwKind} options={["Overlay", "Baseline", "Tailoring"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
              <input type="text" required value={fwName} onChange={(e) => setFwName(e.target.value)} placeholder="SOSA Sensor Open Architecture Overlay" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Controls</label>
              <input type="number" value={fwCount} onChange={(e) => setFwCount(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea rows={2} value={fwDesc} onChange={(e) => setFwDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <Drawer
        open={Boolean(selectedDc)}
        onClose={() => setSelectedDc(null)}
        title={selectedDc ? `${selectedDc.code} · ${selectedDc.title}` : ""}
        subtitle={selectedDc ? `${selectedDc.requester} · Due ${selectedDc.due_date}` : ""}
      >
        {selectedDc && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">
              Click any question response to edit · Answers save automatically on blur.
            </p>
            {dcQuestions.map((q, idx) => (
              <div key={q.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Q{idx + 1}. {q.question}
                  </div>
                  <StatusBadge label={q.status} />
                </div>
                <EditableProse
                  value={q.answer}
                  ariaLabel={`Response to question ${idx + 1}`}
                  rows={2}
                  placeholder="Click to enter verified program response…"
                  onSave={(next) => saveQuestionAnswer(q.id, next)}
                />
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <Dialog
        open={repOpen}
        onClose={() => setRepOpen(false)}
        title="New compliance report"
        footer={
          <>
            <button type="button" onClick={() => setRepOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="rep-create-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Create report</button>
          </>
        }
      >
        <form id="rep-create-form" onSubmit={handleCreateReport} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input type="text" required value={repTitle} onChange={(e) => setRepTitle(e.target.value)} placeholder="Q4 Executive ATO Status Summary" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
              <Select value={repKind} onChange={setRepKind} options={["Executive Posture", "OSCAL SSP", "POA&M Register"].map((v) => ({ value: v, label: v }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Format</label>
              <Select value={repFmt} onChange={setRepFmt} options={["JSON", "CSV"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
        </form>
      </Dialog>

      <Drawer
        open={Boolean(previewFw)}
        onClose={() => setPreviewFw(null)}
        recordKind="Framework"
        title={previewFw?.name || ""}
        positionLabel={
          previewFw
            ? `${frameworks.findIndex((x) => x.id === previewFw.id) + 1} of ${frameworks.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewFw) return undefined;
          const idx = frameworks.findIndex((x) => x.id === previewFw.id);
          return idx > 0 ? () => setPreviewFw(frameworks[idx - 1]) : undefined;
        })()}
        onNext={(() => {
          if (!previewFw) return undefined;
          const idx = frameworks.findIndex((x) => x.id === previewFw.id);
          return idx >= 0 && idx < frameworks.length - 1
            ? () => setPreviewFw(frameworks[idx + 1])
            : undefined;
        })()}
        onOpenFull={
          previewFw
            ? () => {
                const fid = previewFw.id;
                setPreviewFw(null);
                navigate(`/frameworks/${encodeURIComponent(fid)}`);
              }
            : undefined
        }
      >
        {previewFw && (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap gap-2">
              <StatusBadge label={previewFw.kind} />
              <StatusBadge label={previewFw.status} />
            </div>
            <p className="rounded-[10px] border border-[#e3e5e9] bg-[#f8f9fb] p-3.5 text-[#1f2128]">
              {previewFw.description || "Security baseline overlay."}
            </p>
            <dl className="divide-y divide-[#f0f1f4] rounded-[10px] border border-[#e3e5e9] bg-white px-4">
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Code</dt>
                <dd className="font-mono font-medium text-[#1f2128]">{previewFw.code}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Controls</dt>
                <dd className="num font-mono font-medium text-[#1f2128]">{previewFw.control_count}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Applied programs</dt>
                <dd className="font-medium text-[#1f2128]">
                  {previewFw.applied_programs.join(", ") || "None"}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </Drawer>
    </div>
  );
}
