import { useEffect, useState } from "react";
import { AlertCircle, Database, Download, RotateCcw } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { WorkspaceHealth } from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function WorkspaceSettingsPage() {
  const { bump, toast, revision } = useApp();
  const [health, setHealth] = useState<WorkspaceHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .health()
      .then((res) => {
        if (!cancelled) setHealth(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to query workspace health");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const doReset = async () => {
    setResetting(true);
    try {
      await api.resetWorkspace();
      setConfirmOpen(false);
      toast("Workspace SQLite database reset to baseline seed");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      <h1>Workspace &amp; database</h1>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to reach local SQLite engine</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className="gap-5 py-6">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm">Local SQLite Engine</CardTitle>
              <CardDescription className="text-xs">
                {loading && !health ? "Checking database health…" : health?.db || "Unavailable"}
              </CardDescription>
            </div>
          </div>
          {health && <StatusBadge label={health.ok ? "Connected" : "Degraded"} />}
        </CardHeader>

        <CardContent className="space-y-6">
          {loading && !health ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-20 rounded-lg" />
              ))}
            </div>
          ) : health ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {[
                ["Programs", health.programs_count],
                ["Controls", health.controls_count],
                ["Evidence", health.evidence_count],
                ["Uploaded files", health.files_count],
                ["Audit events", health.audit_count],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-lg border border-border bg-card p-3">
                  <div className="whitespace-nowrap text-xs text-muted-foreground">{label}</div>
                  <div className="num mt-1 text-xl font-semibold text-foreground">{val}</div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="outline" size="sm">
                <a href={api.exportWorkspaceUrl()}>
                  <Download className="h-3.5 w-3.5" />
                  Download workspace JSON backup
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmOpen(true)}
                className="border-danger-border bg-danger-soft text-danger hover:bg-danger-soft/80 hover:text-danger"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset local database
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Resetting invokes <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">POST /api/reset</code> against SQLite and re-seeds baseline workspace tables.
            </p>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        title="Reset SQLite workspace?"
        message="This invokes POST /api/reset against SQLite and re-seeds the initial workspace tables. Unexported local changes will be lost."
        confirmLabel="Reset database"
        tone="danger"
        busy={resetting}
        onConfirm={() => void doReset()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
