import { useEffect, useState } from "react";
import { AlertCircle, Download, Upload } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { StigChecklistSummary, StigRule } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { FileDropzone } from "../components/primitives/FileDropzone";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { STIG_SEVERITIES, STIG_STATUSES, toSelectOptions } from "../lib/vocabulary";

export function StigPage() {
  const { activeProgramId, activeProgram, revision, toast, bump, navigate } = useApp();
  const [rules, setRules] = useState<StigRule[]>([]);
  const [checklists, setChecklists] = useState<StigChecklistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [impFile, setImpFile] = useState<File | null>(null);
  const [impFilename, setImpFilename] = useState("enclave-baseline.ckl");
  const [impContent, setImpContent] = useState("");
  const [impAsset, setImpAsset] = useState("LRU-001");
  const [impAutoFind, setImpAutoFind] = useState(true);
  const [impBusy, setImpBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.listStig(activeProgramId),
      api.listStigChecklists(activeProgramId),
    ])
      .then(([r, chks]) => {
        if (cancelled) return;
        setRules(r);
        setChecklists(chks);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load STIG checklists");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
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
      setImpFile(null);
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
      render: (r) => <span className="font-medium text-foreground">{r.title}</span>,
    },
    {
      key: "vuln",
      header: "Vuln ID",
      nowrap: true,
      sortValue: (r) => r.vuln_id,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-foreground">{r.vuln_id}</span>
      ),
    },
    {
      key: "rule",
      header: "Rule ID",
      nowrap: true,
      sortValue: (r) => r.rule_id,
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.rule_id}</span>,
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
        <Badge variant="secondary" className="text-xs font-medium">
          {r.control_code}
        </Badge>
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
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted-foreground">
            <span className="num">
              <strong className="font-semibold text-danger">{openCount("CAT I")}</strong> CAT I open
            </span>
            <span aria-hidden="true" className="text-border">
              ·
            </span>
            <span className="num">
              <strong className="font-semibold text-warning">{openCount("CAT II")}</strong> CAT II
              open
            </span>
            <span aria-hidden="true" className="text-border">
              ·
            </span>
            <span className="num">
              <strong className="font-semibold text-foreground">{openCount("CAT III")}</strong> CAT
              III open
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={api.exportStigCklUrl(activeProgramId)} download>
              <Download className="h-3.5 w-3.5" />
              Export .ckl
            </a>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadChecklistJson}>
            <Download className="h-3.5 w-3.5" />
            JSON
          </Button>
          <Button type="button" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            Import checklist
          </Button>
        </div>
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load STIG checklists</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading && checklists.length === 0 ? (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : (
        checklists.length > 0 && (
          <Card className="py-4">
            <CardHeader className="px-4 pb-2.5">
              <CardTitle className="text-xs font-semibold text-muted-foreground">
                Imported checklists ({checklists.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {checklists.map((chk) => (
                  <div
                    key={chk.id}
                    className="rounded-lg border border-border bg-card px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground truncate">{chk.title}</span>
                      <span className="font-mono text-[11px] font-medium text-muted-foreground">
                        {chk.asset_code}
                      </span>
                    </div>
                    <div className="mt-1 num text-[11.5px] text-muted-foreground">
                      {chk.total_rules} rules ·{" "}
                      <span className="font-medium text-danger">{chk.open_count} open</span> ·{" "}
                      <span className="text-success">{chk.naf_count} NAF</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )
      )}

      <DataTable
        loading={loading}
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
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="stig-import-form" size="sm" disabled={impBusy}>
              {impBusy ? "Importing…" : "Import checklist"}
            </Button>
          </>
        }
      >
        <form id="stig-import-form" onSubmit={handleImport} className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Upload checklist file</Label>
            <FileDropzone
              file={impFile}
              accept=".ckl,.cklb,.xml,.json"
              label="Choose a .ckl, .cklb, or XCCDF file or drop here"
              onFile={(f) => {
                setImpFile(f);
                if (!f) return;
                setImpFilename(f.name);
                void f.text().then(setImpContent);
              }}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="stig-filename" className="text-xs">
                Checklist filename
              </Label>
              <Input
                id="stig-filename"
                required
                value={impFilename}
                onChange={(e) => setImpFilename(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stig-asset" className="text-xs">
                Target asset code
              </Label>
              <Input
                id="stig-asset"
                value={impAsset}
                onChange={(e) => setImpAsset(e.target.value)}
                placeholder="LRU-001"
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stig-content" className="text-xs">
              Checklist content (XML / JSON)
            </Label>
            <Textarea
              id="stig-content"
              rows={5}
              required
              value={impContent}
              onChange={(e) => setImpContent(e.target.value)}
              placeholder="<CHECKLIST>...</CHECKLIST> or CKLB JSON..."
              className="font-mono text-[11px]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <Checkbox
              checked={impAutoFind}
              onCheckedChange={(v) => setImpAutoFind(Boolean(v))}
            />
            Auto-open findings for Open CAT I / CAT II rules
          </label>
        </form>
      </Dialog>
    </div>
  );
}
