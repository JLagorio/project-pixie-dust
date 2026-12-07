import React, { useEffect, useState } from "react";
import { Eye, Plug, Plus, Search, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Evidence, IntegrationConnector } from "../types";
import { SourceSystemBadge } from "../components/primitives/ArtifactDocumentViewer";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { FederatedEvidenceExplorer, FederatedEvidenceModal } from "../components/primitives/FederatedEvidenceExplorer";
import { FileDropzone } from "../components/primitives/FileDropzone";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { EVIDENCE_KINDS, EVIDENCE_STATUSES, toSelectOptions } from "../lib/vocabulary";

export function EvidencePage({ initialTab = "register" }: { initialTab?: "register" | "search" | "sources" }) {
  const { activeProgramId, activeProgram, actor, toast, bump, revision, navigate, searchParams, setSearchParams } = useApp();
  const urlTab = searchParams.get("tab") as "register" | "search" | "sources" | null;
  const [tab, setTab] = useState<"register" | "search" | "sources">(urlTab || initialTab);
  const [sourcePreset, setSourcePreset] = useState<string>("All");
  const [items, setItems] = useState<Evidence[]>([]);
  const [sources, setSources] = useState<IntegrationConnector[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [fedModalOpen, setFedModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Evidence | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  useEffect(() => {
    setTab(urlTab || initialTab);
  }, [urlTab, initialTab]);

  const switchTab = (next: "register" | "search" | "sources", src = "All") => {
    setSourcePreset(src);
    setTab(next);
    setSearchParams((prev) => {
      if (next === "register") prev.delete("tab");
      else prev.set("tab", next);
    });
  };

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Test report");
  const [reqCode, setReqCode] = useState("REQ-064");
  const [ctlCode, setCtlCode] = useState("SI-2");
  const [renewBy, setRenewBy] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    void Promise.all([api.listEvidence(activeProgramId), api.listIntegrations()]).then(([ev, intg]) => {
      setItems(ev);
      setSources(intg);
    });
  }, [activeProgramId, revision]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setUploading(true);
    try {
      let fileId: string | null = null;
      let fileName = "";
      if (file) {
        const meta = await api.uploadFile(file, { kind: "evidence" });
        fileId = meta.id;
        fileName = meta.name;
      }
      await api.createEvidence(activeProgramId, {
        title: title.trim(),
        kind,
        requirement_code: reqCode.trim(),
        control_code: ctlCode.trim(),
        owner: actor,
        file_id: fileId,
        file_name: fileName,
        renew_by: renewBy,
      });
      setAddOpen(false);
      setTitle("");
      setFile(null);
      toast("Evidence artifact saved");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setUploading(false);
    }
  };

  const columns: ColumnDef<Evidence>[] = [
    {
      key: "title",
      header: "Artifact",
      sortValue: (e) => e.title,
      csvValue: (e) => e.title,
      render: (e) => <span className="font-medium text-slate-900">{e.title}</span>,
    },
    {
      key: "source",
      header: "Source",
      nowrap: true,
      sortValue: (e) => e.source_system || "Local",
      render: (e) => <SourceSystemBadge source={e.source_system || "Local"} />,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      sortValue: (e) => e.kind,
      render: (e) => <span className="whitespace-nowrap text-xs text-slate-600">{e.kind}</span>,
    },
    {
      key: "control",
      header: "Control",
      nowrap: true,
      sortValue: (e) => e.control_code,
      render: (e) => (
        <span className="font-mono text-xs text-slate-700">{e.control_code || "—"}</span>
      ),
    },
    {
      key: "file",
      header: "File",
      nowrap: true,
      sortValue: (e) => e.file_name,
      render: (e) => (
        <span className="text-xs text-slate-600">{e.file_name || "No attachment"}</span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (e) => e.owner,
      render: (e) => <span className="whitespace-nowrap text-xs text-slate-700">{e.owner}</span>,
    },
    {
      key: "status",
      header: "Review status",
      nowrap: true,
      sortValue: (e) => e.status,
      render: (e) => <StatusBadge label={e.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      hideable: false,
      render: (e) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${e.code}`}
          items={[
            {
              label: "Preview document",
              icon: <Eye className="h-3.5 w-3.5" />,
              onClick: () =>
                setPreviewTarget({
                  kind: "evidence",
                  id: e.id,
                  initialTab: "preview",
                  label: e.code,
                }),
            },
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeleteTarget(e),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Evidence</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSourcePreset("All");
              setFedModalOpen(true);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 text-[#5e6370]" />
            Pull from sources
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Upload evidence
          </button>
        </div>
      </div>

      <LineTabs
        ariaLabel="Evidence views"
        tabs={[
          { id: "register", label: "Register", count: items.length },
          { id: "search", label: "Connected search" },
          { id: "sources", label: "Sources", count: sources.length },
        ]}
        active={tab}
        onChange={(k) => switchTab(k)}
      />

      {tab === "register" ? (
        <DataTable
          rows={items}
          rowKey={(e) => e.id}
          columns={columns}
          storageKey={`evidence-${activeProgramId}`}
          searchPlaceholder="Search evidence…"
          searchText={(e) =>
            `${e.code} ${e.title} ${e.kind} ${e.control_code} ${e.requirement_code} ${e.file_name} ${e.source_system || ""}`
          }
          exportName={`${activeProgram?.program.code || "program"}-evidence`}
          filters={[
            {
              key: "status",
              label: "Status",
              options: toSelectOptions(EVIDENCE_STATUSES),
              match: (e, v) => e.status === v,
            },
            {
              key: "kind",
              label: "Kind",
              options: toSelectOptions(EVIDENCE_KINDS),
              match: (e, v) => e.kind === v,
            },
          ]}
          onRowClick={(e) => navigate(`/evidence/${encodeURIComponent(e.id)}`)}
          onPreview={(e) =>
            setPreviewTarget({ kind: "evidence", id: e.id, initialTab: "preview", label: e.code })
          }
          previewLabel={(e) => `Preview ${e.title}`}
        />
      ) : tab === "search" ? (
        <FederatedEvidenceExplorer
          programId={activeProgramId}
          programCode={activeProgram?.program.code || activeProgramId}
          initialSource={sourcePreset}
          onExpandFullScreen={() => setFedModalOpen(true)}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sources.map((src) => {
            const matchSrc =
              src.name.includes("Jama")
                ? "Jama"
                : src.name.includes("Cameo")
                  ? "Cameo"
                  : src.name.includes("SharePoint")
                    ? "SharePoint"
                    : src.name.includes("Confluence")
                      ? "Confluence"
                      : src.name.includes("Box")
                        ? "Box"
                        : src.name.includes("Quip")
                          ? "Quip"
                          : src.name.includes("Lucid")
                            ? "LucidDiagram"
                            : "All";
            return (
              <div key={src.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Plug className="h-4 w-4 shrink-0 text-[#0b5cff]" />
                    <div className="text-sm font-semibold text-slate-900 truncate">{src.name}</div>
                  </div>
                  <StatusBadge label={src.status} />
                </div>
                <div className="text-xs text-slate-600">{src.config_note}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                  <span>{src.synced_items} artifacts indexed</span>
                  <div className="flex items-center gap-3">
                    {matchSrc !== "All" && (
                      <button
                        type="button"
                        onClick={() => {
                          setSourcePreset(matchSrc);
                          setFedModalOpen(true);
                        }}
                        className="font-semibold text-[#1f2128] hover:underline cursor-pointer"
                      >
                        Search {matchSrc} →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate("/integrations")}
                      className="font-medium text-slate-600 hover:underline cursor-pointer"
                    >
                      Connector settings
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add evidence"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-ev-form"
              disabled={uploading}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
            >
              {uploading ? "Uploading…" : "Add evidence"}
            </button>
          </>
        }
      >
        <form id="add-ev-form" onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="FIPS 140-3 Verification Export"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
              <Select
                value={kind}
                onChange={setKind}
                options={toSelectOptions(EVIDENCE_KINDS)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Renew by</label>
              <DatePicker value={renewBy} onChange={setRenewBy} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Control</label>
              <input
                type="text"
                value={ctlCode}
                onChange={(e) => setCtlCode(e.target.value)}
                placeholder="SI-2"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Requirement</label>
              <input
                type="text"
                value={reqCode}
                onChange={(e) => setReqCode(e.target.value)}
                placeholder="REQ-064"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Artifact file</label>
            <FileDropzone file={file} onFile={setFile} />
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? `${items.findIndex((x) => x.id === previewTarget.id) + 1} of ${items.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const idx = items.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: "evidence", id: items[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const idx = items.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < items.length - 1
            ? () => setPreviewTarget({ kind: "evidence", id: items[idx + 1].id })
            : undefined;
        })()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.code}?` : "Delete evidence?"}
        message="This removes the artifact and unlinks its control/requirement verification."
        confirmLabel="Delete evidence"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await api.deleteEvidence(deleteTarget.id);
            toast(`Deleted ${deleteTarget.code}`);
            setDeleteTarget(null);
            bump();
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete evidence", "error");
          }
        }}
      />
      <FederatedEvidenceModal
        open={fedModalOpen}
        onClose={() => setFedModalOpen(false)}
        programId={activeProgramId}
        programCode={activeProgram?.program.code || activeProgramId}
        initialSource={sourcePreset}
        onPulled={() => bump()}
      />
    </div>
  );
}
