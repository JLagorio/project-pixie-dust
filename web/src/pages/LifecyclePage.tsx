import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Flag } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { LifecycleGate } from "../types";
import { Dialog } from "../components/primitives/Dialog";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { RMF_ROLES, toSelectOptions } from "../lib/vocabulary";

export function LifecyclePage() {
  const { activeProgramId, bump, toast, revision } = useApp();
  const [gates, setGates] = useState<LifecycleGate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<LifecycleGate | null>(null);
  const [decisionStatus, setDecisionStatus] = useState("Approved");
  const [conditions, setConditions] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void api
      .listGates(activeProgramId)
      .then((rows) => {
        if (!cancelled) {
          setGates(rows);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load lifecycle gates");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await api.decideGate(selected.id, {
        status: decisionStatus,
        decision_type: decisionStatus,
        conditions: conditions.trim(),
      });
      toast(`Gate ${selected.code} marked ${decisionStatus}`);
      setSelected(null);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1>Lifecycle &amp; gates</h1>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load lifecycle gates</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-3">
          <Card className="py-4">
            <CardContent className="space-y-3 px-4">
              <Skeleton className="h-4 w-40" />
              <div className="grid gap-2 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-18 w-full" />
                ))}
              </div>
            </CardContent>
          </Card>
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="py-5">
              <CardContent className="space-y-2.5 px-5">
                <Skeleton className="h-5 w-64" />
                <Skeleton className="h-4 w-80" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : gates.length === 0 && !loadError ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Flag className="h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 text-sm font-semibold text-foreground">
              No lifecycle gates configured
            </h2>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              This program does not have any acquisition or RMF decision gates yet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {gates.length > 0 && (
            <Card className="py-4">
              <CardHeader className="px-4 pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-xs font-semibold text-muted-foreground">
                    Gate progression
                  </CardTitle>
                  <span className="num text-xs font-medium text-muted-foreground">
                    {gates.filter((g) => g.status === "Approved" || g.status === "Passed").length}{" "}
                    / {gates.length} approved
                  </span>
                </div>
              </CardHeader>
              <CardContent className="px-4">
                <div className="flex flex-wrap items-stretch gap-2 overflow-x-auto pb-1">
                  {gates.map((g, idx) => {
                    const done = g.status === "Approved" || g.status === "Passed";
                    const inReview = g.status === "In review";
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setSelected(g);
                          setDecisionStatus(
                            g.status === "Blocked" || g.status === "In review"
                              ? "Approved"
                              : g.status,
                          );
                          setConditions(g.conditions || "");
                        }}
                        className={`min-w-[145px] flex-1 rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                          done
                            ? "border-success/30 bg-success-soft/60 hover:border-success/60"
                            : inReview
                              ? "border-info/30 bg-info-soft/50 hover:border-info/60"
                              : "border-border bg-muted/40 hover:border-primary/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono text-muted-foreground">
                          <span>
                            {idx + 1}. {g.code}
                          </span>
                          <StatusBadge label={g.status} />
                        </div>
                        <div className="mt-1 truncate text-xs font-semibold text-foreground">
                          {g.name}
                        </div>
                        {g.due_date && (
                          <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                            Target {g.due_date}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            {gates.map((g) => {
              let criteria: Array<{ label: string; done: boolean }> = [];
              try {
                criteria = JSON.parse(g.criteria_json || "[]");
              } catch {
                criteria = [];
              }
              return (
                <Card key={g.id} className="py-5">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 px-5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                          {g.seq}
                        </span>
                        <span className="font-semibold text-foreground">
                          {g.code} · {g.name}
                        </span>
                        <Badge variant="secondary" className="text-[11px] font-medium">
                          {g.phase}
                        </Badge>
                        <StatusBadge label={g.status} />
                      </div>
                      <div className="num text-xs text-muted-foreground">
                        Owner: {g.owner} · Target date: {g.due_date}
                        {g.decided_by &&
                          ` · Decided by ${g.decided_by} (${g.decided_at?.slice(0, 10)})`}
                      </div>
                      {g.conditions && (
                        <div className="mt-1 rounded-lg bg-warning-soft px-3 py-1.5 text-xs text-warning">
                          Conditions: {g.conditions}
                        </div>
                      )}
                      {criteria.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-3 pt-1">
                          {criteria.map((c, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                            >
                              {c.done ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                              ) : (
                                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                              )}
                              {c.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelected(g);
                        setDecisionStatus(
                          g.status === "Blocked" || g.status === "In review"
                            ? "Approved"
                            : g.status,
                        );
                        setConditions(g.conditions || "");
                      }}
                    >
                      Record decision
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Dialog
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Record decision · ${selected.code}` : "Record decision"}
        subtitle={selected?.name}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setSelected(null)}>
              Cancel
            </Button>
            <Button type="submit" form="gate-decide-form" size="sm" disabled={saving}>
              {saving ? "Saving…" : "Save decision"}
            </Button>
          </>
        }
      >
        <form id="gate-decide-form" onSubmit={submitDecision} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Gate decision</Label>
            <Select
              value={decisionStatus}
              onChange={setDecisionStatus}
              options={[
                { value: "Approved", label: "Approved" },
                { value: "Approved with conditions", label: "Approved with conditions" },
                { value: "In review", label: "In review" },
                { value: "Planned", label: "Planned" },
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gate-conditions" className="text-xs">
              Conditions or authorization notes
            </Label>
            <Textarea
              id="gate-conditions"
              rows={3}
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              placeholder="Document open conditions, waivers, or ATO/IATT bounds…"
            />
          </div>
        </form>

        {selected && (
          <GateRoleSignOffPanel
            gateId={selected.id}
            onSigned={() => {
              bump();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function GateRoleSignOffPanel({ gateId, onSigned }: { gateId: string; onSigned: () => void }) {
  const { toast } = useApp();
  const [approvals, setApprovals] = useState<
    Array<{
      id: string;
      rmf_role: string;
      approver: string;
      status: string;
      comment: string;
      decided_at: string;
    }>
  >([]);
  const [outcomes, setOutcomes] = useState<
    Array<{
      id: string;
      outcome_code: string;
      title: string;
      process_title: string;
      status: string;
      evidence_note: string;
    }>
  >([]);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [rmfRole, setRmfRole] = useState<string>("ISSM");
  const [roleStatus, setRoleStatus] = useState("Approved");
  const [decisionType, setDecisionType] = useState("Approved");
  const [outcomeCode, setOutcomeCode] = useState("SSE-OUT-01");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const isAoRole = rmfRole.includes("AO");

  const load = async () => {
    setDetailsLoading(true);
    setDetailsError(null);
    try {
      const res = await api.getGateDetails(gateId);
      setApprovals(res.approvals);
      setOutcomes(res.outcomes);
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : "Failed to load gate sign-off details");
    } finally {
      setDetailsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateId]);

  const handleSignRole = async () => {
    setBusy(true);
    try {
      await api.signGateRole(gateId, {
        rmf_role: rmfRole,
        status: roleStatus,
        decision_type: isAoRole ? decisionType : undefined,
        outcome_code: outcomeCode.trim() || undefined,
        comment: comment.trim() || undefined,
      });
      toast(`${rmfRole} role sign-off recorded`);
      setComment("");
      await load();
      onSigned();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to record role sign-off", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border-t border-border pt-4 space-y-4">
      {detailsError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{detailsError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Role-Gated Sign-Offs ({approvals.length})
        </div>
        {detailsLoading ? (
          <Skeleton className="h-12 w-full" />
        ) : approvals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            No individual role sign-offs recorded yet for this gate.
          </div>
        ) : (
          <div className="space-y-1.5">
            {approvals.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-primary">{a.rmf_role}</span> ·{" "}
                  <span className="font-medium text-foreground">{a.approver}</span>
                  {a.comment && <span className="text-muted-foreground"> — {a.comment}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {a.decided_at.slice(0, 10)}
                  </span>
                  <StatusBadge label={a.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {outcomes.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            SP 800-160 Vol. 1 SSE Outcomes ({outcomes.length})
          </div>
          {outcomes.map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono font-semibold text-foreground">{o.outcome_code}</span>{" "}
                <span className="text-muted-foreground">{o.title}</span>
              </div>
              <StatusBadge label={o.status} />
            </div>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2.5">
        <div className="text-xs font-semibold text-foreground">Record Role Sign-Off</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select
            ariaLabel="RMF signing role"
            variant="compact"
            value={rmfRole}
            onChange={setRmfRole}
            options={toSelectOptions(RMF_ROLES)}
          />
          <Select
            ariaLabel="Role approval status"
            variant="compact"
            value={roleStatus}
            onChange={setRoleStatus}
            options={toSelectOptions(["Approved", "Approved with conditions", "Deferred"])}
          />
          {isAoRole ? (
            <Select
              ariaLabel="AO decision type"
              variant="compact"
              value={decisionType}
              onChange={setDecisionType}
              options={toSelectOptions(["IATT", "ATO", "Approved"])}
            />
          ) : (
            <Input
              value={outcomeCode}
              onChange={(e) => setOutcomeCode(e.target.value)}
              placeholder="SSE-OUT-01 (optional)"
              aria-label="SSE outcome code"
              className="h-8 font-mono text-xs bg-background"
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Role review rationale / conditions…"
            className="h-8 flex-1 text-xs bg-background"
          />
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void handleSignRole()}
          >
            {busy ? "Signing…" : `Sign as ${rmfRole}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
