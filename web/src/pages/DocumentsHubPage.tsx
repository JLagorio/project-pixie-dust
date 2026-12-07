import React, { useEffect, useState } from "react";
import { AlertCircle, Plus } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { DocumentsBundle, PolicyRecord, SecurityPlanRecord, SystemHubBundle } from "../types";
import { SspPage } from "./SspPage";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toSelectOptions } from "../lib/vocabulary";

type DocTab = "ssp" | "plans" | "policies" | "agreements";

export function DocumentsHubPage({ initialTab = "ssp" }: { initialTab?: DocTab }) {
  const { activeProgramId, activeProgram, actor, users, revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<DocTab>(initialTab);
  const [docs, setDocs] = useState<DocumentsBundle>({ plans: [], policies: [] });
  const [sysHub, setSysHub] = useState<SystemHubBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const [planOpen, setPlanOpen] = useState(false);
  const [nCode, setNCode] = useState("");
  const [nTitle, setNTitle] = useState("");
  const [nType, setNType] = useState("Contingency Plan");
  const [nDue, setNDue] = useState("2027-06-01");

  const [polOpen, setPolOpen] = useState(false);
  const [polStep, setPolStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [pCode, setPCode] = useState("");
  const [pTitle, setPTitle] = useState("");
  const [pCat, setPCat] = useState("Access Control");
  const [pCtls, setPCtls] = useState("AC-2, AC-3");
  const [pSum, setPSum] = useState("");
  const [pOwner, setPOwner] = useState(actor);
  const [pReview, setPReview] = useState("2027-06-01");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([api.getDocuments(activeProgramId), api.getSystemHub(activeProgramId)])
      .then(([d, sh]) => {
        if (cancelled) return;
        setDocs(d);
        setSysHub(sh);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load documents");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  const switchTab = (next: DocTab) => {
    setTab(next);
    if (next === "ssp") navigate("/ssp");
    else if (next === "plans") navigate("/plans");
    else if (next === "policies") navigate("/policies");
    else if (next === "agreements") navigate("/agreements");
  };

  const today = new Date().toISOString().slice(0, 10);
  const attentionItems = [
    ...docs.plans
      .filter((p) => p.status === "Draft" || (p.review_due && p.review_due < today))
      .map((p) => ({
        kind: "plan" as const,
        id: p.id,
        label: `${p.code} ${p.title}`,
        reason: p.status === "Draft" ? "Draft plan" : `Review overdue (${p.review_due})`,
      })),
    ...docs.policies
      .filter((p) => p.status === "Draft" || (p.next_review && p.next_review < today))
      .map((p) => ({
        kind: "policy" as const,
        id: p.id,
        label: `${p.code} ${p.title}`,
        reason: p.status === "Draft" ? "Draft policy" : `Review overdue (${p.next_review})`,
      })),
  ];

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createPlan(activeProgramId, {
        code: nCode,
        title: nTitle,
        plan_type: nType,
        review_due: nDue,
        content: `## ${nTitle}\nAuthored for ${activeProgram?.program.code || activeProgramId}.`,
      });
      setPlanOpen(false);
      setNCode("");
      setNTitle("");
      bump();
      toast(`Created plan ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreatePolicy = async () => {
    try {
      const mapped = pCtls
        .split(/[\s,]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const created = await api.createPolicy(activeProgramId, {
        code: pCode,
        title: pTitle,
        category: pCat,
        mapped_controls: mapped,
        summary: pSum,
        owner: pOwner,
        next_review: pReview,
      });
      setPolOpen(false);
      setPolStep(1);
      setPCode("");
      setPTitle("");
      setPSum("");
      bump();
      toast(`Added policy ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const planCols: ColumnDef<SecurityPlanRecord>[] = [
    {
      key: "title",
      header: "Security Plan",
      sortValue: (p) => p.title,
      render: (p) => <span className="font-semibold text-foreground">{p.title}</span>,
    },
    {
      key: "type",
      header: "Type",
      nowrap: true,
      sortValue: (p) => p.plan_type,
      render: (p) => <span className="text-xs text-muted-foreground">{p.plan_type}</span>,
    },
    {
      key: "version",
      header: "Version",
      nowrap: true,
      sortValue: (p) => p.version,
      render: (p) => <span className="font-mono text-xs text-foreground">{p.version}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      sortValue: (p) => p.owner,
      render: (p) => <span>{p.owner}</span>,
    },
    {
      key: "due",
      header: "Review due",
      sortValue: (p) => p.review_due,
      render: (p) => <span className="text-xs text-muted-foreground">{p.review_due}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge label={p.status} />,
    },
  ];

  const polCols: ColumnDef<PolicyRecord>[] = [
    {
      key: "title",
      header: "Policy",
      sortValue: (p) => p.title,
      render: (p) => <span className="font-semibold text-foreground">{p.title}</span>,
    },
    {
      key: "category",
      header: "Category",
      nowrap: true,
      sortValue: (p) => p.category,
      render: (p) => <span className="text-xs text-muted-foreground">{p.category}</span>,
    },
    {
      key: "ctls",
      header: "Mapped controls",
      render: (p) => (
        <span className="font-mono text-xs text-foreground">
          {p.mapped_controls.join(", ") || "—"}
        </span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      sortValue: (p) => p.owner,
      render: (p) => <span>{p.owner}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge label={p.status} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Documents &amp; SSP</h1>
        {tab === "plans" && (
          <Button type="button" size="sm" onClick={() => setPlanOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add security plan
          </Button>
        )}
        {tab === "policies" && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setPolStep(1);
              setPOwner(actor);
              setPolOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            New policy
          </Button>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load documents</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {attentionItems.length > 0 && (
        <Card className="border-warning/30 bg-warning-soft/50 py-3">
          <CardContent className="space-y-1.5 px-4 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-warning">
              <AlertCircle className="h-3.5 w-3.5" />
              <span>Needs review ({attentionItems.length})</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {attentionItems.map((it) => (
                <Button
                  key={`${it.kind}-${it.id}`}
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => navigate(it.kind === "plan" ? `/plans/${it.id}` : `/policies/${it.id}`)}
                  className="border-warning/40 bg-card text-warning hover:bg-warning-soft"
                >
                  {it.label} · {it.reason}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <LineTabs
        ariaLabel="Documents views"
        tabs={[
          { id: "ssp" as DocTab, label: "SSP" },
          { id: "plans" as DocTab, label: "Security plans", count: docs.plans.length },
          { id: "policies" as DocTab, label: "Policies", count: docs.policies.length },
          {
            id: "agreements" as DocTab,
            label: "ITCSC & agreements",
            count: (sysHub?.itcsc.length || 0) + (sysHub?.interconnections.length || 0),
          },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {tab === "ssp" && <SspPage embedded />}

      {tab === "plans" && (
        <DataTable
          loading={loading}
          rows={docs.plans}
          columns={planCols}
          rowKey={(p) => p.id}
          searchText={(p) => `${p.code} ${p.title} ${p.plan_type}`}
          onRowClick={(p) => navigate(`/plans/${encodeURIComponent(p.id)}`)}
          onPreview={(p) => setPreviewTarget({ kind: "plan", id: p.id })}
          previewLabel={(p) => `Preview ${p.title}`}
          emptyTitle="No supplemental security plans yet"
        />
      )}

      {tab === "policies" && (
        <DataTable
          loading={loading}
          rows={docs.policies}
          columns={polCols}
          rowKey={(p) => p.id}
          searchText={(p) => `${p.code} ${p.title} ${p.category}`}
          onRowClick={(p) => navigate(`/policies/${encodeURIComponent(p.id)}`)}
          onPreview={(p) => setPreviewTarget({ kind: "policy", id: p.id })}
          previewLabel={(p) => `Preview ${p.title}`}
          emptyTitle="No policies registered"
        />
      )}

      {tab === "agreements" && (
        loading && !sysHub ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="py-5">
              <CardHeader className="px-5 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">
                    Interconnection Security Agreements (ISAs)
                  </CardTitle>
                  <button
                    type="button"
                    onClick={() => navigate("/interconnections")}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Manage connections →
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 px-5">
                {(sysHub?.interconnections || []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                    No external interconnections registered.
                  </div>
                ) : (
                  (sysHub?.interconnections || []).map((ic) => (
                    <div
                      key={ic.id}
                      className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {ic.code} · {ic.partner_system}
                        </span>
                        <StatusBadge label={ic.status} />
                      </div>
                      <div className="text-muted-foreground">
                        {ic.agreement_type} · {ic.direction} · {ic.classification}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="py-5">
              <CardHeader className="px-5 pb-3">
                <CardTitle className="text-sm">
                  ITCSC &amp; Accreditation Artifacts ({sysHub?.itcsc.length || 0})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 px-5">
                {(sysHub?.itcsc || []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                    No ITCSC fields recorded.
                  </div>
                ) : (
                  (sysHub?.itcsc || []).map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground">{f.label}</div>
                        <div className="text-muted-foreground">{f.value}</div>
                      </div>
                      <StatusBadge label={f.status} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        )
      )}

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? (() => {
                const list = previewTarget.kind === "plan" ? docs.plans : docs.policies;
                const idx = list.findIndex((x) => x.id === previewTarget.id);
                return idx >= 0 ? `${idx + 1} of ${list.length}` : undefined;
              })()
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "plan" ? docs.plans : docs.policies;
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "plan" ? docs.plans : docs.policies;
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < list.length - 1
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx + 1].id })
            : undefined;
        })()}
      />

      <Dialog
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        title="Create security plan"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setPlanOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-plan-form" size="sm">
              Create plan
            </Button>
          </>
        }
      >
        <form id="add-plan-form" onSubmit={handleCreatePlan} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plan-code" className="text-xs">
                Code
              </Label>
              <Input
                id="plan-code"
                type="text"
                required
                value={nCode}
                onChange={(e) => setNCode(e.target.value)}
                placeholder="DRP-1090"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Plan type</Label>
              <Select
                value={nType}
                onChange={setNType}
                options={toSelectOptions([
                  "Contingency Plan",
                  "Incident Response Plan",
                  "Configuration Management Plan",
                  "ConMon Plan",
                  "Disaster Recovery Plan",
                ])}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-title" className="text-xs">
              Title
            </Label>
            <Input
              id="plan-title"
              type="text"
              required
              value={nTitle}
              onChange={(e) => setNTitle(e.target.value)}
              placeholder="Flightline Failover Recovery Plan"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Next review due</Label>
            <DatePicker value={nDue} onChange={setNDue} ariaLabel="Plan review due date" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={polOpen}
        onClose={() => setPolOpen(false)}
        title={`Policy Builder Wizard · Step ${polStep} of 5`}
        footer={
          <div className="flex w-full items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                polStep > 1
                  ? setPolStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5)
                  : setPolOpen(false)
              }
            >
              {polStep > 1 ? "Back" : "Cancel"}
            </Button>
            {polStep < 5 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setPolStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5)}
              >
                Next step
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={!pCode.trim() || !pTitle.trim()}
                onClick={handleCreatePolicy}
                className="bg-success text-success-foreground hover:bg-success/90"
              >
                Publish policy
              </Button>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((st) => (
              <div
                key={st}
                className={`h-1.5 flex-1 rounded-full ${
                  st <= polStep ? "bg-primary" : "bg-muted"
                }`}
              />
            ))}
          </div>

          {polStep === 1 && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="pol-code" className="text-xs">
                  Policy code
                </Label>
                <Input
                  id="pol-code"
                  type="text"
                  required
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  placeholder="POL-CRYPTO-04"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pol-title" className="text-xs">
                  Title
                </Label>
                <Input
                  id="pol-title"
                  type="text"
                  required
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  placeholder="FIPS 140-3 Key Zeroize SOP"
                />
              </div>
            </div>
          )}

          {polStep === 2 && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Domain category</Label>
                <Select
                  value={pCat}
                  onChange={setPCat}
                  options={toSelectOptions([
                    "Access Control",
                    "Flaw Remediation",
                    "Supply Chain",
                    "Cryptography",
                    "Configuration Management",
                  ])}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pol-ctls" className="text-xs">
                  Mapped NIST controls
                </Label>
                <Input
                  id="pol-ctls"
                  type="text"
                  value={pCtls}
                  onChange={(e) => setPCtls(e.target.value)}
                  placeholder="AC-2, AC-3, IA-2"
                  className="font-mono"
                />
              </div>
            </div>
          )}

          {polStep === 3 && (
            <div className="space-y-1.5">
              <Label htmlFor="pol-sum" className="text-xs">
                Policy directive &amp; scope
              </Label>
              <Textarea
                id="pol-sum"
                rows={4}
                value={pSum}
                onChange={(e) => setPSum(e.target.value)}
                placeholder="State mandatory enforcement rules, exceptions process, and evidence requirements…"
              />
            </div>
          )}

          {polStep === 4 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Policy owner</Label>
                <Select
                  value={pOwner}
                  onChange={setPOwner}
                  options={users.map((u) => ({ value: u.name, label: u.name }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Next annual review</Label>
                <DatePicker
                  value={pReview}
                  onChange={setPReview}
                  ariaLabel="Policy next review"
                />
              </div>
            </div>
          )}

          {polStep === 5 && (
            <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-xs space-y-1.5">
              <div>
                <strong>Code / Title:</strong> {pCode || "—"} · {pTitle || "—"}
              </div>
              <div>
                <strong>Category:</strong> {pCat} · <strong>Controls:</strong> {pCtls}
              </div>
              <div>
                <strong>Owner:</strong> {pOwner} · <strong>Review:</strong> {pReview}
              </div>
              <div className="text-muted-foreground pt-1">
                {pSum || "No summary entered yet."}
              </div>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
