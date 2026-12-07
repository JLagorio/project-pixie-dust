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

type DocTab = "ssp" | "plans" | "policies" | "agreements";

export function DocumentsHubPage({ initialTab = "ssp" }: { initialTab?: DocTab }) {
  const { activeProgramId, activeProgram, actor, users, revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<DocTab>(initialTab);
  const [docs, setDocs] = useState<DocumentsBundle>({ plans: [], policies: [] });
  const [sysHub, setSysHub] = useState<SystemHubBundle | null>(null);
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
    void Promise.all([api.getDocuments(activeProgramId), api.getSystemHub(activeProgramId)])
      .then(([d, sh]) => {
        setDocs(d);
        setSysHub(sh);
      })
      .catch(() => {});
  }, [activeProgramId, revision]);

  const switchTab = (next: DocTab) => {
    setTab(next);
    if (next === "ssp") navigate("/ssp");
    else if (next === "plans") navigate("/plans");
    else if (next === "policies") navigate("/policies");
  };

  const today = new Date().toISOString().slice(0, 10);
  const attentionItems = [
    ...docs.plans
      .filter((p) => p.status === "Draft" || (p.review_due && p.review_due < today))
      .map((p) => ({ kind: "plan" as const, id: p.id, label: `${p.code} ${p.title}`, reason: p.status === "Draft" ? "Draft plan" : `Review overdue (${p.review_due})` })),
    ...docs.policies
      .filter((p) => p.status === "Draft" || (p.next_review && p.next_review < today))
      .map((p) => ({ kind: "policy" as const, id: p.id, label: `${p.code} ${p.title}`, reason: p.status === "Draft" ? "Draft policy" : `Review overdue (${p.next_review})` })),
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
      const mapped = pCtls.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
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
      render: (p) => <span className="font-semibold text-slate-900">{p.title}</span>,
    },
    {
      key: "type",
      header: "Type",
      nowrap: true,
      sortValue: (p) => p.plan_type,
      render: (p) => <span className="text-xs text-slate-600">{p.plan_type}</span>,
    },
    {
      key: "version",
      header: "Version",
      nowrap: true,
      sortValue: (p) => p.version,
      render: (p) => <span className="font-mono text-xs text-slate-700">{p.version}</span>,
    },
    { key: "owner", header: "Owner", sortValue: (p) => p.owner, render: (p) => <span>{p.owner}</span> },
    { key: "due", header: "Review due", sortValue: (p) => p.review_due, render: (p) => <span className="text-xs text-slate-600">{p.review_due}</span> },
    { key: "status", header: "Status", sortValue: (p) => p.status, render: (p) => <StatusBadge label={p.status} /> },
  ];

  const polCols: ColumnDef<PolicyRecord>[] = [
    {
      key: "title",
      header: "Policy",
      sortValue: (p) => p.title,
      render: (p) => <span className="font-semibold text-slate-900">{p.title}</span>,
    },
    {
      key: "category",
      header: "Category",
      nowrap: true,
      sortValue: (p) => p.category,
      render: (p) => <span className="text-xs text-slate-600">{p.category}</span>,
    },
    {
      key: "ctls",
      header: "Mapped controls",
      render: (p) => (
        <span className="font-mono text-xs text-slate-700">
          {p.mapped_controls.join(", ") || "—"}
        </span>
      ),
    },
    { key: "owner", header: "Owner", sortValue: (p) => p.owner, render: (p) => <span>{p.owner}</span> },
    { key: "status", header: "Status", sortValue: (p) => p.status, render: (p) => <StatusBadge label={p.status} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Documents &amp; SSP</h1>
        {tab === "plans" && (
          <button
            type="button"
            onClick={() => setPlanOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add security plan
          </button>
        )}
        {tab === "policies" && (
          <button
            type="button"
            onClick={() => {
              setPolStep(1);
              setPOwner(actor);
              setPolOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New policy
          </button>
        )}
      </div>

      {attentionItems.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-amber-900">
            <AlertCircle className="h-3.5 w-3.5 text-amber-700" />
            <span>Needs review ({attentionItems.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {attentionItems.map((it) => (
              <button
                key={`${it.kind}-${it.id}`}
                type="button"
                onClick={() => navigate(it.kind === "plan" ? `/plans/${it.id}` : `/policies/${it.id}`)}
                className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11.5px] font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                {it.label} · {it.reason}
              </button>
            ))}
          </div>
        </div>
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
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Interconnection Security Agreements (ISAs)
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/interconnections")}
                  className="text-xs font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                >
                  Manage connections →
                </button>
              </div>
              <div className="space-y-2">
                {(sysHub?.interconnections || []).map((ic) => (
                  <div key={ic.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {ic.code} · {ic.partner_system}
                      </span>
                      <StatusBadge label={ic.status} />
                    </div>
                    <div className="text-slate-600">
                      {ic.agreement_type} · {ic.direction} · {ic.classification}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                ITCSC &amp; Accreditation Artifacts ({sysHub?.itcsc.length || 0})
              </h2>
              <div className="space-y-2">
                {(sysHub?.itcsc || []).map((f) => (
                  <div key={f.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{f.label}</div>
                      <div className="text-slate-600">{f.value}</div>
                    </div>
                    <StatusBadge label={f.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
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
            <button type="button" onClick={() => setPlanOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-plan-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Create plan</button>
          </>
        }
      >
        <form id="add-plan-form" onSubmit={handleCreatePlan} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={nCode} onChange={(e) => setNCode(e.target.value)} placeholder="DRP-1090" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Plan type</label>
              <Select value={nType} onChange={setNType} options={["Contingency Plan", "Incident Response Plan", "Configuration Management Plan", "ConMon Plan", "Disaster Recovery Plan"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input type="text" required value={nTitle} onChange={(e) => setNTitle(e.target.value)} placeholder="Flightline Failover Recovery Plan" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Next review due</label>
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
            <button
              type="button"
              onClick={() => (polStep > 1 ? setPolStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5) : setPolOpen(false))}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {polStep > 1 ? "Back" : "Cancel"}
            </button>
            {polStep < 5 ? (
              <button
                type="button"
                onClick={() => setPolStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5)}
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Next step
              </button>
            ) : (
              <button
                type="button"
                disabled={!pCode.trim() || !pTitle.trim()}
                onClick={handleCreatePolicy}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
              >
                Publish policy
              </button>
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
                  st <= polStep ? "bg-blue-600" : "bg-slate-200"
                }`}
              />
            ))}
          </div>

          {polStep === 1 && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Policy code</label>
                <input type="text" required value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="POL-CRYPTO-04" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
                <input type="text" required value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder="FIPS 140-3 Key Zeroize SOP" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
          )}

          {polStep === 2 && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Domain category</label>
                <Select value={pCat} onChange={setPCat} options={["Access Control", "Flaw Remediation", "Supply Chain", "Cryptography", "Configuration Management"].map((v) => ({ value: v, label: v }))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Mapped NIST controls</label>
                <input type="text" value={pCtls} onChange={(e) => setPCtls(e.target.value)} placeholder="AC-2, AC-3, IA-2" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
              </div>
            </div>
          )}

          {polStep === 3 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Policy directive &amp; scope</label>
              <textarea rows={4} value={pSum} onChange={(e) => setPSum(e.target.value)} placeholder="State mandatory enforcement rules, exceptions process, and evidence requirements…" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          )}

          {polStep === 4 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Policy owner</label>
                <Select value={pOwner} onChange={setPOwner} options={users.map((u) => ({ value: u.name, label: u.name }))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Next annual review</label>
                <DatePicker value={pReview} onChange={setPReview} ariaLabel="Policy next review" />
              </div>
            </div>
          )}

          {polStep === 5 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div><strong>Code / Title:</strong> {pCode || "—"} · {pTitle || "—"}</div>
              <div><strong>Category:</strong> {pCat} · <strong>Controls:</strong> {pCtls}</div>
              <div><strong>Owner:</strong> {pOwner} · <strong>Review:</strong> {pReview}</div>
              <div className="text-slate-600 pt-1">{pSum || "No summary entered yet."}</div>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
