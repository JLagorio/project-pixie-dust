import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { AuthorizationBundle, ChangeImpact, PackageShare } from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import {
  EditableDate,
  EditableProse,
  EditableSelect,
  EditableText,
} from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toSelectOptions } from "../lib/vocabulary";

type AuthTab = "decision" | "package-room" | "sia";

export function AuthorizationPage({ initialTab = "decision" }: { initialTab?: AuthTab }) {
  const { activeProgramId, revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [bundle, setBundle] = useState<AuthorizationBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [sOrg, setSOrg] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sScope, setSScope] = useState("Full Authorization Package (SSP + SAR + POA&M)");
  const [sExpires, setSExpires] = useState("2027-06-30");
  const [shareToRevoke, setShareToRevoke] = useState<PackageShare | null>(null);
  const [revokingShare, setRevokingShare] = useState(false);

  const [chgOpen, setChgOpen] = useState(false);
  const [cTitle, setCTitle] = useState("");
  const [cType, setCType] = useState("Software / Patch");
  const [cImpact, setCImpact] = useState("Moderate");
  const [cCtls, setCCtls] = useState("CM-2, SI-2");
  const [cNote, setCNote] = useState("");
  const [ledger, setLedger] = useState<{
    decisions: Array<{
      id: string;
      gate_id: string;
      decision_type: string;
      status: string;
      ao_name: string;
      issued_on: string;
      expires_on: string;
      conditions_summary: string;
      created_at: string;
    }>;
    conditions: Array<{
      id: string;
      code: string;
      description: string;
      poam_code: string;
      due_date: string;
      status: string;
    }>;
  }>({ decisions: [], conditions: [] });
  const [condDesc, setCondDesc] = useState("");
  const [condPoam, setCondPoam] = useState("");
  const [condDue, setCondDue] = useState("");
  const [condBusy, setCondBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.getAuthorization(activeProgramId),
      api.getAuthLedger(activeProgramId),
    ])
      .then(([res, led]) => {
        if (cancelled) return;
        setBundle(res);
        setLedger(led);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load authorization data");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    if (next === "package-room") navigate("/package-room");
    else if (next === "sia") navigate("/sia");
    else navigate("/authorization");
  };

  const saveDecisionPatch = async (patch: Record<string, string>, msg: string) => {
    if (!bundle) return;
    try {
      await api.updateAuthorization(activeProgramId, {
        decision_type: patch.decision_type ?? bundle.package.decision_type,
        decision_status: patch.decision_status ?? bundle.package.decision_status,
        ao_name: patch.ao_name ?? bundle.package.ao_name,
        sca_recommendation: patch.sca_recommendation ?? bundle.package.sca_recommendation,
        issued_on: patch.issued_on ?? bundle.package.issued_on ?? "2026-11-15",
        expires_on: patch.expires_on ?? bundle.package.expires_on ?? "2029-11-15",
        conditions: patch.conditions ?? bundle.package.conditions,
      });
      bump();
      toast(msg);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleGrantShare = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createShare(activeProgramId, {
        recipient_org: sOrg,
        recipient_email: sEmail,
        access_scope: sScope,
        expires_on: sExpires,
      });
      setShareOpen(false);
      setSOrg("");
      setSEmail("");
      bump();
      toast(`Granted Package Room access to ${created.recipient_org}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleReportChange = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ctls = cCtls
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await api.createChange(activeProgramId, {
        title: cTitle,
        change_type: cType,
        impact_level: cImpact,
        affected_controls: ctls,
        decision_note: cNote,
      });
      setChgOpen(false);
      setCTitle("");
      setCNote("");
      bump();
      toast(`Logged SIA change ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const shareCols: ColumnDef<PackageShare>[] = [
    {
      key: "org",
      header: "Recipient",
      sortValue: (s) => s.recipient_org,
      render: (s) => <span className="font-semibold text-foreground">{s.recipient_org}</span>,
    },
    {
      key: "email",
      header: "Email",
      sortValue: (s) => s.recipient_email,
      render: (s) => <span className="text-xs text-muted-foreground">{s.recipient_email}</span>,
    },
    {
      key: "scope",
      header: "Access scope",
      render: (s) => <span className="text-xs text-foreground">{s.access_scope}</span>,
    },
    {
      key: "exp",
      header: "Expires",
      sortValue: (s) => s.expires_on,
      render: (s) => <span className="text-xs text-muted-foreground">{s.expires_on}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge label={s.status} />,
    },
    {
      key: "act",
      header: "Revoke",
      align: "right",
      render: (s) => (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={(e) => {
            e.stopPropagation();
            setShareToRevoke(s);
          }}
          aria-label={`Revoke ${s.recipient_org}`}
          className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  const changeCols: ColumnDef<ChangeImpact>[] = [
    {
      key: "title",
      header: "Change / Delta",
      sortValue: (c) => c.title,
      render: (c) => <span className="font-semibold text-foreground">{c.title}</span>,
    },
    {
      key: "type",
      header: "Type",
      nowrap: true,
      sortValue: (c) => c.change_type,
      render: (c) => <span className="text-xs text-muted-foreground">{c.change_type}</span>,
    },
    {
      key: "controls",
      header: "Controls",
      render: (c) => (
        <span className="font-mono text-xs text-foreground">
          {c.affected_controls.join(", ") || "—"}
        </span>
      ),
    },
    {
      key: "impact",
      header: "Impact",
      nowrap: true,
      sortValue: (c) => c.impact_level,
      render: (c) => <StatusBadge label={c.impact_level} />,
    },
    {
      key: "status",
      header: "SIA Decision",
      nowrap: true,
      sortValue: (c) => c.sia_status,
      render: (c) => <StatusBadge label={c.sia_status} />,
    },
    {
      key: "act",
      header: "Evaluate SIA",
      align: "right",
      nowrap: true,
      render: (c) => (
        <div
          className="flex items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          {c.sia_status === "Pending SIA" && (
            <>
              <Button
                type="button"
                size="xs"
                className="bg-success text-success-foreground hover:bg-success/90"
                onClick={async () => {
                  try {
                    await api.updateChange(c.id, { sia_status: "Approved (No Re-ATO)" });
                    bump();
                    toast(`Approved SIA for ${c.code}`);
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Failed to update SIA", "error");
                  }
                }}
              >
                Approve SIA
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="text-warning hover:bg-warning-soft"
                onClick={async () => {
                  try {
                    await api.updateChange(c.id, { sia_status: "Requires Re-Assessment" });
                    bump();
                    toast(`Flagged ${c.code} for SCA re-assessment`);
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Failed to update SIA", "error");
                  }
                }}
              >
                Trigger Re-Test
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Authorization</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={api.exportSspUrl(activeProgramId, "json")} download>
              <Download className="h-3.5 w-3.5" />
              Export OSCAL
            </a>
          </Button>
          {tab === "package-room" && (
            <Button type="button" size="sm" onClick={() => setShareOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Grant access
            </Button>
          )}
          {tab === "sia" && (
            <Button type="button" size="sm" onClick={() => setChgOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Report change
            </Button>
          )}
        </div>
      </div>

      <LineTabs
        ariaLabel="Authorization views"
        tabs={[
          { id: "decision" as AuthTab, label: "ATO decision" },
          {
            id: "package-room" as AuthTab,
            label: "Package room",
            count: bundle?.shares.length || 0,
          },
          { id: "sia" as AuthTab, label: "Change SIA", count: bundle?.changes.length || 0 },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load authorization package</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "decision" && (
        loading && !bundle ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl lg:col-span-2" />
          </div>
        ) : (
          bundle && (
            <div className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-3">
                <Card className="min-w-0 py-5">
                  <CardHeader className="px-5 pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm">Authorization Readiness</CardTitle>
                      <span className="num text-sm font-bold text-primary">
                        {bundle.package.readiness_pct}%
                      </span>
                    </div>
                    <Progress value={bundle.package.readiness_pct} className="mt-2 h-1.5" />
                  </CardHeader>
                  <CardContent className="space-y-3 px-5">
                    {bundle.checklist.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3"
                      >
                        {item.ready ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground">{item.label}</div>
                          <div className="text-[11px] text-muted-foreground">{item.detail}</div>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="min-w-0 lg:col-span-2 py-5">
                  <CardHeader className="border-b border-border px-5 pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-sm">
                          Authorizing Official Determination
                        </CardTitle>
                        <CardDescription className="text-[11.5px]">
                          Click any field to update · Auto-saves immediately
                        </CardDescription>
                      </div>
                      <StatusBadge label={bundle.package.decision_status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 px-5 pt-4">
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">
                          Decision type
                        </div>
                        <EditableSelect
                          ariaLabel="Decision type"
                          value={bundle.package.decision_type}
                          onSave={(next) =>
                            saveDecisionPatch({ decision_type: next }, "Decision type updated")
                          }
                          options={[
                            { value: "ATO", label: "ATO" },
                            { value: "IATT", label: "IATT" },
                            { value: "IATT -> ATO", label: "IATT → ATO" },
                            { value: "ATO with Conditions", label: "ATO with Conditions" },
                            { value: "DATO", label: "DATO" },
                          ]}
                        />
                      </div>
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">
                          Status
                        </div>
                        <EditableSelect
                          ariaLabel="Decision status"
                          value={bundle.package.decision_status}
                          onSave={(next) =>
                            saveDecisionPatch(
                              { decision_status: next },
                              "Authorization status updated",
                            )
                          }
                          renderValue={(sel) => (
                            <StatusBadge label={sel?.label || bundle.package.decision_status} />
                          )}
                          options={toSelectOptions([
                            "In Preparation",
                            "In Assessment",
                            "Authorized",
                            "Conditioned",
                            "Denied",
                          ])}
                        />
                      </div>
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">
                          Authorizing Official
                        </div>
                        <EditableText
                          value={bundle.package.ao_name}
                          ariaLabel="Authorizing Official"
                          onSave={(next) =>
                            saveDecisionPatch({ ao_name: next }, "Authorizing Official updated")
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-medium text-muted-foreground">
                        SCA Recommendation
                      </div>
                      <EditableText
                        value={bundle.package.sca_recommendation}
                        ariaLabel="SCA Recommendation"
                        placeholder="Click to enter SCA recommendation…"
                        onSave={(next) =>
                          saveDecisionPatch(
                            { sca_recommendation: next },
                            "SCA recommendation saved",
                          )
                        }
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">
                          Issued date
                        </div>
                        <EditableDate
                          value={bundle.package.issued_on || "2026-11-15"}
                          ariaLabel="Authorization issued date"
                          onSave={(next) =>
                            saveDecisionPatch({ issued_on: next }, "Issued date saved")
                          }
                        />
                      </div>
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">
                          Expiration date
                        </div>
                        <EditableDate
                          value={bundle.package.expires_on || "2029-11-15"}
                          ariaLabel="Authorization expiration date"
                          onSave={(next) =>
                            saveDecisionPatch({ expires_on: next }, "Expiration date saved")
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-medium text-muted-foreground">
                        Conditions / AO Stipulations
                      </div>
                      <EditableProse
                        value={bundle.package.conditions}
                        ariaLabel="Conditions or AO stipulations"
                        rows={3}
                        placeholder="Click to record AO stipulations or conditions…"
                        onSave={(next) =>
                          saveDecisionPatch({ conditions: next }, "Conditions saved")
                        }
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="py-5">
                  <CardHeader className="px-5 pb-3">
                    <CardTitle className="text-sm">
                      Conditions of Authorization ({ledger.conditions.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Track AO stipulations tied to POA&amp;M milestones and closure dates.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 px-5">
                    {ledger.conditions.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
                        No structured conditions recorded yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {ledger.conditions.map((c) => {
                          const nextStatus = c.status === "Satisfied" ? "Open" : "Satisfied";
                          return (
                            <div
                              key={c.id}
                              className="flex items-start justify-between gap-3 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-semibold text-primary">
                                    {c.code}
                                  </span>
                                  {c.poam_code && (
                                    <Badge
                                      variant="secondary"
                                      className="font-mono text-[10.5px]"
                                    >
                                      {c.poam_code}
                                    </Badge>
                                  )}
                                  {c.due_date && (
                                    <span className="text-[11px] text-muted-foreground">
                                      Due {c.due_date}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 text-foreground">{c.description}</div>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await api.updateAuthCondition(c.id, nextStatus);
                                    toast(`Condition ${c.code} marked ${nextStatus}`);
                                    bump();
                                  } catch (err) {
                                    toast(
                                      err instanceof Error
                                        ? err.message
                                        : "Failed to update condition",
                                      "error",
                                    );
                                  }
                                }}
                                className="shrink-0 cursor-pointer"
                              >
                                <StatusBadge label={c.status} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!condDesc.trim()) return;
                        setCondBusy(true);
                        try {
                          await api.createAuthCondition(activeProgramId, {
                            description: condDesc.trim(),
                            poam_code: condPoam.trim() || undefined,
                            due_date: condDue || undefined,
                          });
                          toast("Condition of authorization added");
                          setCondDesc("");
                          setCondPoam("");
                          setCondDue("");
                          bump();
                        } catch (err) {
                          toast(
                            err instanceof Error ? err.message : "Failed to add condition",
                            "error",
                          );
                        } finally {
                          setCondBusy(false);
                        }
                      }}
                      className="grid grid-cols-1 gap-2 sm:grid-cols-3 border-t border-border pt-3"
                    >
                      <Input
                        required
                        value={condDesc}
                        onChange={(e) => setCondDesc(e.target.value)}
                        placeholder="Condition stipulation…"
                        className="sm:col-span-3 h-8 text-xs"
                      />
                      <Input
                        value={condPoam}
                        onChange={(e) => setCondPoam(e.target.value)}
                        placeholder="POA&M code (optional)"
                        className="h-8 text-xs font-mono"
                      />
                      <DatePicker
                        value={condDue}
                        onChange={setCondDue}
                        placeholder="Due date…"
                        ariaLabel="Condition due date"
                      />
                      <Button type="submit" size="sm" disabled={condBusy} className="h-8">
                        {condBusy ? "Adding…" : "+ Add condition"}
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <Card className="py-5">
                  <CardHeader className="px-5 pb-3">
                    <CardTitle className="text-sm">
                      Authorization Decision Ledger ({ledger.decisions.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Immutable history of IATT, ATO, and AO gate determinations.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="px-5">
                    {ledger.decisions.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
                        No historical authorization decisions logged yet. Sign an AO gate decision on
                        Lifecycle to append entries.
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {ledger.decisions.map((d) => (
                          <div key={d.id} className="py-2.5 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-primary">
                                  {d.decision_type}
                                </span>
                                <span className="font-medium text-foreground">
                                  AO: {d.ao_name}
                                </span>
                              </div>
                              <StatusBadge label={d.status} />
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Issued {d.issued_on || d.created_at.slice(0, 10)} · Expires{" "}
                              {d.expires_on || "TBD"}
                            </div>
                            {d.conditions_summary && (
                              <div className="text-foreground">{d.conditions_summary}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )
        )
      )}

      {tab === "package-room" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "System Security Plan (HTML)",
                desc: "13-section printable SSP & Section 11 appendix",
                href: api.exportSspUrl(activeProgramId, "html"),
                badge: "SSP",
              },
              {
                title: "OSCAL SSP JSON",
                desc: "Machine-readable NIST OSCAL system-security-plan",
                href: api.exportSspUrl(activeProgramId, "json"),
                badge: "OSCAL",
              },
              {
                title: "OSCAL POA&M JSON",
                desc: "Open POA&M items, milestones & date slips",
                href: api.exportPoamOscalUrl(activeProgramId),
                badge: "POA&M",
              },
              {
                title: "DISA STIG Checklist (.ckl)",
                desc: "Latest enclave STIG rule checklist export",
                href: api.exportStigCklUrl(activeProgramId),
                badge: "STIG",
              },
            ].map((art) => (
              <a
                key={art.title}
                href={art.href}
                download
                className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition hover:border-primary/50 hover:shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant="secondary"
                      className="bg-info-soft text-primary font-mono text-[10.5px]"
                    >
                      {art.badge}
                    </Badge>
                    <Download className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                  <div className="mt-2 text-xs font-semibold text-foreground">{art.title}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{art.desc}</div>
                </div>
              </a>
            ))}
          </div>
          <Card className="py-3">
            <CardContent className="flex items-center gap-2 px-4 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 text-primary" />
              Controlled external access for AO Boards, Independent SCAs, and Partner Program
              Offices.
            </CardContent>
          </Card>
          <DataTable
            loading={loading}
            rows={bundle?.shares || []}
            columns={shareCols}
            rowKey={(s) => s.id}
            searchText={(s) => `${s.recipient_org} ${s.recipient_email}`}
            emptyTitle="No active Package Room shares"
          />
        </div>
      )}

      {tab === "sia" && (
        <DataTable
          loading={loading}
          rows={bundle?.changes || []}
          columns={changeCols}
          rowKey={(c) => c.id}
          searchText={(c) => `${c.code} ${c.title} ${c.change_type}`}
          emptyTitle="No change impacts logged"
        />
      )}

      <Dialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Grant Package Room access"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setShareOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="share-form" size="sm">
              Grant access
            </Button>
          </>
        }
      >
        <form id="share-form" onSubmit={handleGrantShare} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="share-org" className="text-xs">
              Recipient organization
            </Label>
            <Input
              id="share-org"
              type="text"
              required
              value={sOrg}
              onChange={(e) => setSOrg(e.target.value)}
              placeholder="USAF 46th Test Squadron"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="share-email" className="text-xs">
              Recipient email
            </Label>
            <Input
              id="share-email"
              type="email"
              required
              value={sEmail}
              onChange={(e) => setSEmail(e.target.value)}
              placeholder="sca-office@us.af.mil"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Access scope</Label>
            <Select
              value={sScope}
              onChange={setSScope}
              options={toSelectOptions([
                "Full Authorization Package (SSP + SAR + POA&M)",
                "Assessment Evidence & STIG Checklists",
                "Executive ATO Summary & POA&M",
              ])}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Access expires</Label>
            <DatePicker
              value={sExpires}
              onChange={setSExpires}
              ariaLabel="Share expiration date"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={chgOpen}
        onClose={() => setChgOpen(false)}
        title="Report system change (Security Impact Analysis)"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setChgOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="chg-form" size="sm">
              Submit SIA
            </Button>
          </>
        }
      >
        <form id="chg-form" onSubmit={handleReportChange} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="chg-title" className="text-xs">
              Change summary
            </Label>
            <Input
              id="chg-title"
              type="text"
              required
              value={cTitle}
              onChange={(e) => setCTitle(e.target.value)}
              placeholder="Update kernel & OpenSSL FIPS module across LRU-001"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Change category</Label>
              <Select
                value={cType}
                onChange={setCType}
                options={toSelectOptions([
                  "Software / Patch",
                  "Network / PPSM",
                  "Hardware / LRU",
                  "Crypto / Firmware",
                ])}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Estimated impact</Label>
              <Select
                value={cImpact}
                onChange={setCImpact}
                options={toSelectOptions(["Minor", "Moderate", "Major"])}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="chg-ctls" className="text-xs">
              Affected controls
            </Label>
            <Input
              id="chg-ctls"
              type="text"
              value={cCtls}
              onChange={(e) => setCCtls(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="chg-note" className="text-xs">
              Impact notes
            </Label>
            <Textarea
              id="chg-note"
              rows={2}
              value={cNote}
              onChange={(e) => setCNote(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={!!shareToRevoke}
        title={
          shareToRevoke
            ? `Revoke access for ${shareToRevoke.recipient_org}?`
            : "Revoke Package Room access?"
        }
        message={
          shareToRevoke
            ? `This immediately revokes Package Room access for ${shareToRevoke.recipient_email}.`
            : ""
        }
        confirmLabel="Revoke access"
        tone="danger"
        busy={revokingShare}
        onCancel={() => setShareToRevoke(null)}
        onConfirm={async () => {
          if (!shareToRevoke) return;
          setRevokingShare(true);
          try {
            await api.deleteShare(shareToRevoke.id);
            toast(`Revoked access for ${shareToRevoke.recipient_org}`);
            setShareToRevoke(null);
            bump();
          } catch (err) {
            toast(
              err instanceof Error ? err.message : "Failed to revoke package share",
              "error",
            );
          } finally {
            setRevokingShare(false);
          }
        }}
      />
    </div>
  );
}
