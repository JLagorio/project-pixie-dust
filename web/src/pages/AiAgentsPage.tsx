import { useEffect, useState } from "react";
import { AlertCircle, Bot, Check, Play, RotateCcw, Sparkles, X } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { AiAgentRecord, AiDraftRecord, AiRunRecord } from "../types";
import { LineTabs } from "../components/primitives/LineTabs";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type AiTab = "approvals" | "runs" | "agents";

export function AiAgentsPage() {
  const { revision, bump, toast, activeProgramId, activeProgram } = useApp();
  const [tab, setTab] = useState<AiTab>("approvals");
  const [agents, setAgents] = useState<AiAgentRecord[]>([]);
  const [runs, setRuns] = useState<AiRunRecord[]>([]);
  const [drafts, setDrafts] = useState<AiDraftRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeProgramCode = activeProgram?.program.code || activeProgramId;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getAiOverview()
      .then((res) => {
        if (!cancelled) {
          setAgents(res.agents);
          setRuns(res.runs);
          setDrafts(res.drafts);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load AI agents overview";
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

  const pendingCount = drafts.filter((d) => d.status === "Pending").length;

  const handleDraftDecision = async (id: string, status: "Approved" | "Rejected" | "Pending") => {
    setBusyId(id);
    try {
      const updated = await api.decideAiDraft(id, status);
      bump();
      if (status === "Approved") {
        toast(`Applied AI proposal directly to ${updated.target_code}`);
      } else if (status === "Rejected") {
        toast(`Rejected AI proposal (${updated.target_code})`);
      } else {
        toast("Restored proposal to Pending queue");
      }
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleRunAgent = async (agent: AiAgentRecord) => {
    setBusyId(agent.id);
    try {
      await api.runAiAgent(agent.id, { program_id: activeProgramId });
      bump();
      setTab("approvals");
      toast(`${agent.name} completed on ${activeProgramCode} and queued 1 new draft for approval`);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>AI agents</h1>
        <Badge variant="outline" className="font-mono text-xs">
          Active program: {activeProgramCode}
        </Badge>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load AI agents</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <LineTabs
        ariaLabel="AI agent views"
        tabs={[
          { id: "approvals" as AiTab, label: "Needs approval", count: pendingCount },
          { id: "runs" as AiTab, label: "Runs", count: runs.length },
          { id: "agents" as AiTab, label: "Agents", count: agents.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading && agents.length === 0 && runs.length === 0 && drafts.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="py-5">
              <CardContent className="space-y-2.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-5 w-72" />
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <>
          {tab === "approvals" && (
            <div className="space-y-3">
              {drafts.length === 0 ? (
                <Card className="py-8">
                  <CardContent className="flex flex-col items-center justify-center gap-2 text-center">
                    <Sparkles className="h-6 w-6 text-muted-foreground" />
                    <div className="text-sm font-medium text-foreground">No AI draft proposals yet</div>
                    <p className="text-xs text-muted-foreground">
                      Run an agent from the Agents tab to generate SSP or control proposals for{" "}
                      <span className="font-mono font-medium text-foreground">{activeProgramCode}</span>.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                drafts.map((d) => (
                  <Card key={d.id} className="min-w-0 gap-3 py-5">
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 px-5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-muted-foreground">
                            {d.program_id} · {d.target_type.toUpperCase()} {d.target_code}
                          </span>
                          <StatusBadge label={d.status} />
                        </div>
                        <CardTitle className="mt-1.5 text-sm">{d.title}</CardTitle>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {d.status === "Pending" ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyId === d.id}
                              onClick={() => void handleDraftDecision(d.id, "Approved")}
                              className="bg-success text-success-foreground hover:bg-success/90"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve &amp; apply
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId === d.id}
                              onClick={() => void handleDraftDecision(d.id, "Rejected")}
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyId === d.id}
                            onClick={() => void handleDraftDecision(d.id, "Pending")}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Undo decision
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 px-5">
                      <div className="rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-foreground">
                        {d.proposed_text}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Rationale: {d.rationale}
                        {d.decided_by && ` · Decided by ${d.decided_by}`}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          )}

          {tab === "runs" && (
            <>
              {runs.length === 0 ? (
                <Card className="py-8">
                  <CardContent className="flex flex-col items-center justify-center gap-2 text-center">
                    <Bot className="h-6 w-6 text-muted-foreground" />
                    <div className="text-sm font-medium text-foreground">No agent runs recorded</div>
                    <p className="text-xs text-muted-foreground">
                      Trigger an agent run to inspect execution history and generated drafts.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="gap-0 divide-y divide-border overflow-hidden py-0">
                  {runs.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-foreground">{r.trigger_note}</div>
                        <div className="text-xs text-muted-foreground">
                          Agent {r.agent_id} · Program {r.program_id} · Drafted {r.items_drafted} proposal(s)
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="num text-xs text-muted-foreground">
                          {r.finished_at.slice(0, 16).replace("T", " ")}
                        </span>
                        <StatusBadge label={r.status} />
                      </div>
                    </div>
                  ))}
                </Card>
              )}
            </>
          )}

          {tab === "agents" && (
            <div className="grid gap-4 md:grid-cols-3">
              {agents.map((ag) => (
                <Card key={ag.id} className="min-w-0 gap-3 py-5">
                  <CardHeader className="flex flex-row items-start justify-between gap-2 px-5">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-medium text-muted-foreground">
                        {ag.code} · {ag.model_name}
                      </div>
                      <CardTitle className="mt-0.5 text-sm">{ag.name}</CardTitle>
                    </div>
                    <StatusBadge label={ag.enabled ? "Active" : "Paused"} />
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-3 px-5">
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-foreground">{ag.capability}</div>
                      <CardDescription className="text-xs">{ag.description}</CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        {ag.runs_count} runs
                      </span>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={async () => {
                            try {
                              await api.updateAiAgent(ag.id, !ag.enabled);
                              bump();
                              toast(`${ag.name} ${!ag.enabled ? "enabled" : "paused"}`);
                            } catch (err) {
                              toast(
                                err instanceof Error ? err.message : "Failed to update agent",
                                "error",
                              );
                            }
                          }}
                        >
                          {ag.enabled ? "Pause" : "Enable"}
                        </Button>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary" className="font-mono text-[11px]">
                            {activeProgramCode}
                          </Badge>
                          <Button
                            type="button"
                            size="xs"
                            disabled={!ag.enabled || busyId === ag.id}
                            onClick={() => void handleRunAgent(ag)}
                          >
                            <Play className="h-3 w-3" />
                            Run now
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
