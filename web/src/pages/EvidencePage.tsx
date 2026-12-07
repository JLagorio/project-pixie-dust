import React, { useEffect, useState } from "react";
import { AlertCircle, Eye, FileCheck2, Plug, Plus, Search, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Evidence, IntegrationConnector } from "../types";
import { SourceSystemBadge } from "../components/primitives/ArtifactDocumentViewer";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import {
  FederatedEvidenceExplorer,
  FederatedEvidenceModal,
} from "../components/primitives/FederatedEvidenceExplorer";
import { FileDropzone } from "../components/primitives/FileDropzone";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { EVIDENCE_KINDS, EVIDENCE_STATUSES, toSelectOptions } from "../lib/vocabulary";

export function EvidencePage({
  initialTab = "register",
}: {
  initialTab?: "register" | "search" | "sources";
}) {
  const {
    activeProgramId,
    activeProgram,
    actor,
    toast,
    bump,
    revision,
    navigate,
    searchParams,
    setSearchParams,
  } = useApp();
  const urlTab = searchParams.get("tab") as "register" | "search" | "sources" | null;
  const [tab, setTab] = useState<"register" | "search" | "sources">(urlTab || initialTab);
  const [sourcePreset, setSourcePreset] = useState<string>("All");
  const [items, setItems] = useState<Evidence[]>([]);
  const [sources, setSources] = useState<IntegrationConnector[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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
  const [kind, setKind] = useState<string>(EVIDENCE_KINDS[0]);
  const [reqCode, setReqCode] = useState("REQ-064");
  const [ctlCode, setCtlCode] = useState("SI-2");
  const [renewBy, setRenewBy] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([api.listEvidence(activeProgramId), api.listIntegrations()])
      .then(([ev, intg]) => {
        if (cancelled) return;
        setItems(ev);
        setSources(intg);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load evidence");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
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
      render: (e) => <span className="font-medium text-foreground">{e.title}</span>,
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
      render: (e) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">{e.kind}</span>
      ),
    },
    {
      key: "control",
      header: "Control",
      nowrap: true,
      sortValue: (e) => e.control_code,
      render: (e) => (
        <span className="font-mono text-xs text-foreground">{e.control_code || "—"}</span>
      ),
    },
    {
      key: "file",
      header: "File",
      nowrap: true,
      sortValue: (e) => e.file_name,
      render: (e) => (
        <span className="text-xs text-muted-foreground">{e.file_name || "No attachment"}</span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (e) => e.owner,
      render: (e) => (
        <span className="whitespace-nowrap text-xs text-foreground">{e.owner}</span>
      ),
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSourcePreset("All");
              setFedModalOpen(true);
            }}
          >
            <Search className="h-3.5 w-3.5" />
            Pull from sources
          </Button>
          <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Upload evidence
          </Button>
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

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load evidence</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "register" ? (
        !loading && items.length === 0 && !loadError ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <FileCheck2 className="h-8 w-8 text-muted-foreground" />
              <h2 className="mt-3 text-sm font-semibold text-foreground">
                No evidence artifacts yet
              </h2>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Upload verification artifacts or pull linked evidence from connected enterprise
                repositories.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSourcePreset("All");
                    setFedModalOpen(true);
                  }}
                >
                  <Search className="h-3.5 w-3.5" />
                  Pull from sources
                </Button>
                <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Upload evidence
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <DataTable
            loading={loading}
            rows={items}
            rowKey={(e) => e.id}
            columns={columns}
            storageKey={`evidence-${activeProgramId}`}
            searchPlaceholder="Search evidence…"
            searchText={(e) =>
              `${e.code} ${e.title} ${e.kind} ${e.control_code} ${e.requirement_code} ${e.file_name} ${e.source_system || ""}`
            }
            exportName={`${activeProgram?.program.code || "program"}-evidence`}
            emptyTitle="No matching evidence"
            emptyText="Try clearing your search or status/kind filters, or upload a new artifact."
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
              setPreviewTarget({
                kind: "evidence",
                id: e.id,
                initialTab: "preview",
                label: e.code,
              })
            }
            previewLabel={(e) => `Preview ${e.title}`}
          />
        )
      ) : tab === "search" ? (
        <FederatedEvidenceExplorer
          programId={activeProgramId}
          programCode={activeProgram?.program.code || activeProgramId}
          initialSource={sourcePreset}
          onExpandFullScreen={() => setFedModalOpen(true)}
        />
      ) : loading && sources.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : sources.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Plug className="h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 text-sm font-semibold text-foreground">
              No connected evidence sources
            </h2>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Configure integration connectors in the workspace library to index external artifacts.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sources.map((src) => {
            const matchSrc = src.name.includes("Jama")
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
              <Card key={src.id} className="min-w-0 py-4">
                <CardContent className="space-y-2 px-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Plug className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="text-sm font-semibold text-foreground truncate">
                        {src.name}
                      </div>
                    </div>
                    <StatusBadge label={src.status} />
                  </div>
                  <div className="text-xs text-muted-foreground">{src.config_note}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                    <span>{src.synced_items} artifacts indexed</span>
                    <div className="flex items-center gap-3">
                      {matchSrc !== "All" && (
                        <button
                          type="button"
                          onClick={() => {
                            setSourcePreset(matchSrc);
                            setFedModalOpen(true);
                          }}
                          className="font-semibold text-foreground hover:underline cursor-pointer"
                        >
                          Search {matchSrc} →
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate("/integrations")}
                        className="font-medium text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                      >
                        Connector settings
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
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
            <Button type="button" variant="outline" size="sm" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-ev-form" size="sm" disabled={uploading}>
              {uploading ? "Uploading…" : "Add evidence"}
            </Button>
          </>
        }
      >
        <form id="add-ev-form" onSubmit={handleAdd} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ev-title" className="text-xs">
              Title
            </Label>
            <Input
              id="ev-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="FIPS 140-3 Verification Export"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select
                value={kind}
                onChange={setKind}
                options={toSelectOptions(EVIDENCE_KINDS)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Renew by</Label>
              <DatePicker value={renewBy} onChange={setRenewBy} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ev-ctl" className="text-xs">
                Control
              </Label>
              <Input
                id="ev-ctl"
                type="text"
                value={ctlCode}
                onChange={(e) => setCtlCode(e.target.value)}
                placeholder="SI-2"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ev-req" className="text-xs">
                Requirement
              </Label>
              <Input
                id="ev-req"
                type="text"
                value={reqCode}
                onChange={(e) => setReqCode(e.target.value)}
                placeholder="REQ-064"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Artifact file</Label>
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
