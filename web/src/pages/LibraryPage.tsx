import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Download, Plus, RefreshCw } from "lucide-react";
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
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { Drawer } from "../components/primitives/Drawer";
import { EditableProse } from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

type LibTab = "frameworks" | "integrations" | "data-calls" | "reports";

export function LibraryPage({ initialTab = "frameworks" }: { initialTab?: LibTab }) {
  const { revision, bump, toast, activeProgramId, activeProgram, navigate, actor, users } = useApp();
  const [tab, setTab] = useState<LibTab>(initialTab);
  const [frameworks, setFrameworks] = useState<FrameworkOverlay[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationConnector[]>([]);
  const [dataCalls, setDataCalls] = useState<DataCallRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fwOpen, setFwOpen] = useState(false);
  const [fwCode, setFwCode] = useState("");
  const [fwName, setFwName] = useState("");
  const [fwKind, setFwKind] = useState("Overlay");
  const [fwCount, setFwCount] = useState("24");
  const [fwDesc, setFwDesc] = useState("");
  const [previewFwId, setPreviewFwId] = useState<string | null>(null);

  const [dcOpen, setDcOpen] = useState(false);
  const [dcCode, setDcCode] = useState("");
  const [dcTitle, setDcTitle] = useState("");
  const [dcRequester, setDcRequester] = useState("");
  const [dcOwner, setDcOwner] = useState(actor);
  const [dcDueDate, setDcDueDate] = useState("");
  const [dcQuestion, setDcQuestion] = useState("");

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
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.listFrameworks(),
      api.listIntegrations(),
      api.listDataCalls(),
      api.listReports(),
    ])
      .then(([fw, intg, dc, rep]) => {
        if (cancelled) return;
        setFrameworks(fw);
        setIntegrations(intg);
        setDataCalls(dc);
        setReports(rep);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load library catalog";
          setError(msg);
          toast(msg, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision, toast]);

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

  const handleCreateDataCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dcCode.trim() || !dcTitle.trim()) return;
    try {
      const questionsPayload = dcQuestion.trim()
        ? JSON.stringify([
            { id: "q1", question: dcQuestion.trim(), answer: "", status: "Open" },
          ])
        : undefined;
      const created = await api.createDataCall({
        code: dcCode.trim(),
        title: dcTitle.trim(),
        requester: dcRequester.trim() || "Customer Authorizing Official",
        owner: dcOwner || actor,
        due_date: dcDueDate || undefined,
        questions_json: questionsPayload,
      });
      setDcOpen(false);
      setDcCode("");
      setDcTitle("");
      setDcRequester("");
      setDcDueDate("");
      setDcQuestion("");
      bump();
      toast(`Created data call ${created.code}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create data call", "error");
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

  const previewFwIdx = useMemo(
    () => (previewFwId ? frameworks.findIndex((x) => x.id === previewFwId) : -1),
    [previewFwId, frameworks],
  );

  const fwCols: ColumnDef<FrameworkOverlay>[] = [
    {
      key: "name",
      header: "Framework / Overlay",
      sortValue: (f) => f.name,
      render: (f) => <span className="font-semibold text-foreground">{f.name}</span>,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      sortValue: (f) => f.kind,
      render: (f) => <StatusBadge label={f.kind} />,
    },
    {
      key: "cnt",
      header: "Controls",
      align: "right",
      nowrap: true,
      sortValue: (f) => f.control_count,
      render: (f) => (
        <span className="num whitespace-nowrap font-mono text-xs text-muted-foreground">
          {f.control_count}
        </span>
      ),
    },
    {
      key: "prog",
      header: "Applied to",
      render: (f) => (
        <span className="text-xs text-muted-foreground">
          {f.applied_programs.join(", ") || "None"}
        </span>
      ),
    },
    {
      key: "act",
      header: "Action",
      align: "right",
      nowrap: true,
      render: (f) => (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            void handleApplyFramework(f);
          }}
          className="text-primary hover:bg-primary-soft hover:text-primary"
        >
          Apply to {activeProgram?.program.code || "program"}
        </Button>
      ),
    },
  ];

  const dcCols: ColumnDef<DataCallRecord>[] = [
    {
      key: "title",
      header: "Questionnaire",
      sortValue: (d) => d.title,
      render: (d) => <span className="font-semibold text-foreground">{d.title}</span>,
    },
    {
      key: "requester",
      header: "Requester",
      nowrap: true,
      sortValue: (d) => d.requester,
      render: (d) => <span className="text-xs text-muted-foreground">{d.requester}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (d) => d.owner,
      render: (d) => <span className="whitespace-nowrap text-foreground">{d.owner}</span>,
    },
    {
      key: "due",
      header: "Due",
      nowrap: true,
      sortValue: (d) => d.due_date,
      render: (d) => <span className="num whitespace-nowrap text-xs text-muted-foreground">{d.due_date}</span>,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (d) => d.status,
      render: (d) => <StatusBadge label={d.status} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Library</h1>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "frameworks" && (
            <Button size="sm" onClick={() => setFwOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Create overlay
            </Button>
          )}
          {tab === "data-calls" && (
            <Button
              size="sm"
              onClick={() => {
                setDcOwner(actor);
                setDcOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              New data call
            </Button>
          )}
          {tab === "reports" && (
            <Button size="sm" onClick={() => setRepOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              New report
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load library catalog</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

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

      {loading && frameworks.length === 0 && integrations.length === 0 && dataCalls.length === 0 && reports.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <>
          {tab === "frameworks" && (
            <DataTable
              rows={frameworks}
              loading={loading}
              columns={fwCols}
              rowKey={(f) => f.id}
              storageKey="library-frameworks"
              searchText={(f) => `${f.code} ${f.name} ${f.kind} ${f.description}`}
              onRowClick={(f) => navigate(`/frameworks/${encodeURIComponent(f.id)}`)}
              onPreview={(f) => setPreviewFwId(f.id)}
              previewLabel={(f) => `Preview ${f.name}`}
              emptyTitle="No frameworks"
            />
          )}

          {tab === "integrations" && (
            <div className="grid gap-4 md:grid-cols-2">
              {integrations.map((intg) => (
                <Card key={intg.id} className="min-w-0 gap-3 py-5">
                  <CardHeader className="flex flex-row items-start justify-between gap-2 px-5">
                    <div className="min-w-0">
                      <CardTitle className="text-sm">{intg.name}</CardTitle>
                      <CardDescription className="text-xs">
                        {intg.category} · {intg.code}
                      </CardDescription>
                    </div>
                    <StatusBadge label={intg.status} />
                  </CardHeader>
                  <CardContent className="space-y-3 px-5">
                    <p className="text-xs text-muted-foreground">{intg.config_note}</p>
                    <div className="truncate rounded-lg bg-muted px-3 py-2 font-mono text-[11px] text-muted-foreground">
                      {intg.endpoint}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-muted-foreground">
                        {intg.synced_items} synced items · {intg.last_sync.slice(0, 10)}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={async () => {
                            try {
                              const next = intg.status === "Connected" ? "Disconnected" : "Connected";
                              await api.updateIntegration(intg.id, { status: next });
                              bump();
                              toast(`${intg.name} ${next.toLowerCase()}`);
                            } catch (err) {
                              toast(
                                err instanceof Error ? err.message : "Failed to update integration",
                                "error",
                              );
                            }
                          }}
                        >
                          {intg.status === "Connected" ? "Disconnect" : "Connect"}
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          onClick={async () => {
                            try {
                              const updated = await api.syncIntegration(intg.id);
                              bump();
                              toast(`Synced ${updated.name} (${updated.synced_items} items)`);
                            } catch (err) {
                              toast(
                                err instanceof Error ? err.message : "Failed to sync integration",
                                "error",
                              );
                            }
                          }}
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync now
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {tab === "data-calls" && (
            <DataTable
              rows={dataCalls}
              loading={loading}
              columns={dcCols}
              rowKey={(d) => d.id}
              searchText={(d) => `${d.code} ${d.title} ${d.requester} ${d.owner}`}
              onRowClick={openDcDrawer}
              emptyTitle="No customer data calls"
            />
          )}

          {tab === "reports" && (
            <div className="grid gap-4 md:grid-cols-3">
              {reports.map((rep) => {
                const downloadHref =
                  rep.kind === "OSCAL SSP"
                    ? api.exportSspUrl(rep.program_id, "json")
                    : rep.kind === "POA&M Register"
                      ? api.exportProgramCsvUrl(rep.program_id, "poam")
                      : api.exportWorkspaceUrl();
                return (
                  <Card key={rep.id} className="min-w-0 gap-3 py-5">
                    <CardHeader className="flex flex-row items-start justify-between gap-2 px-5">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-primary">{rep.code}</div>
                        <CardTitle className="mt-0.5 text-sm">{rep.title}</CardTitle>
                      </div>
                      <StatusBadge label={rep.format} />
                    </CardHeader>
                    <CardContent className="space-y-3 px-5">
                      <div className="text-xs text-muted-foreground">
                        {rep.kind} · {rep.schedule} · Last run {rep.last_generated.slice(0, 10)}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          size="xs"
                          onClick={async () => {
                            try {
                              await api.generateReport(rep.id);
                              bump();
                              toast(`Generated fresh ${rep.code}`);
                            } catch (err) {
                              toast(
                                err instanceof Error ? err.message : "Failed to generate report",
                                "error",
                              );
                            }
                          }}
                        >
                          <RefreshCw className="h-3 w-3" />
                          Generate
                        </Button>
                        <Button asChild variant="outline" size="xs">
                          <a href={downloadHref}>
                            <Download className="h-3 w-3" />
                            Download
                          </a>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      <Dialog
        open={fwOpen}
        onClose={() => setFwOpen(false)}
        title="Create framework / security overlay"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setFwOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="fw-create-form">
              Create overlay
            </Button>
          </>
        }
      >
        <form id="fw-create-form" onSubmit={handleCreateFramework} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fw-code" className="text-xs">Code</Label>
              <Input
                id="fw-code"
                type="text"
                required
                value={fwCode}
                onChange={(e) => setFwCode(e.target.value)}
                placeholder="SOSA-OVL"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select
                value={fwKind}
                onChange={setFwKind}
                options={["Overlay", "Baseline", "Tailoring"].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="fw-name" className="text-xs">Title</Label>
              <Input
                id="fw-name"
                type="text"
                required
                value={fwName}
                onChange={(e) => setFwName(e.target.value)}
                placeholder="SOSA Sensor Open Architecture Overlay"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fw-count" className="text-xs">Controls</Label>
              <Input
                id="fw-count"
                type="number"
                value={fwCount}
                onChange={(e) => setFwCount(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fw-desc" className="text-xs">Description</Label>
            <Textarea
              id="fw-desc"
              rows={2}
              value={fwDesc}
              onChange={(e) => setFwDesc(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={dcOpen}
        onClose={() => setDcOpen(false)}
        title="New data call"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setDcOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="dc-create-form">
              Create data call
            </Button>
          </>
        }
      >
        <form id="dc-create-form" onSubmit={handleCreateDataCall} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dc-code" className="text-xs">Code</Label>
              <Input
                id="dc-code"
                type="text"
                required
                value={dcCode}
                onChange={(e) => setDcCode(e.target.value)}
                placeholder="DC-2027-Q1"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dc-requester" className="text-xs">Requester</Label>
              <Input
                id="dc-requester"
                type="text"
                required
                value={dcRequester}
                onChange={(e) => setDcRequester(e.target.value)}
                placeholder="PEO Cyber Directorate"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-title" className="text-xs">Title</Label>
            <Input
              id="dc-title"
              type="text"
              required
              value={dcTitle}
              onChange={(e) => setDcTitle(e.target.value)}
              placeholder="Q1 Authorization & POA&M Readiness Call"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Owner</Label>
              <Select
                value={dcOwner}
                onChange={setDcOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Due date</Label>
              <DatePicker value={dcDueDate} onChange={setDcDueDate} ariaLabel="Data call due date" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-q" className="text-xs">Initial question (optional)</Label>
            <Textarea
              id="dc-q"
              rows={2}
              value={dcQuestion}
              onChange={(e) => setDcQuestion(e.target.value)}
              placeholder="Confirm current ATO / IATT status and open Critical/High POA&M count."
            />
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
            <p className="text-xs text-muted-foreground">
              Click any question response to edit · Answers save automatically on blur.
            </p>
            {dcQuestions.map((q, idx) => (
              <Card key={q.id} className="gap-2 py-4">
                <CardContent className="space-y-2 px-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-foreground">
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
                </CardContent>
              </Card>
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
            <Button type="button" variant="outline" size="sm" onClick={() => setRepOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="rep-create-form">
              Create report
            </Button>
          </>
        }
      >
        <form id="rep-create-form" onSubmit={handleCreateReport} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="rep-title" className="text-xs">Title</Label>
            <Input
              id="rep-title"
              type="text"
              required
              value={repTitle}
              onChange={(e) => setRepTitle(e.target.value)}
              placeholder="Q4 Executive ATO Status Summary"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select
                value={repKind}
                onChange={setRepKind}
                options={["Executive Posture", "OSCAL SSP", "POA&M Register"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Format</Label>
              <Select
                value={repFmt}
                onChange={setRepFmt}
                options={["JSON", "CSV"].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={previewFwId ? { kind: "framework", id: previewFwId } : null}
        onClose={() => setPreviewFwId(null)}
        positionLabel={
          previewFwIdx >= 0 ? `${previewFwIdx + 1} of ${frameworks.length}` : undefined
        }
        onPrev={
          previewFwIdx > 0
            ? () => setPreviewFwId(frameworks[previewFwIdx - 1].id)
            : undefined
        }
        onNext={
          previewFwIdx >= 0 && previewFwIdx < frameworks.length - 1
            ? () => setPreviewFwId(frameworks[previewFwIdx + 1].id)
            : undefined
        }
      />
    </div>
  );
}
