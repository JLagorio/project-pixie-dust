import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { AuditEvent } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { formatShortDate } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function EventLogPage() {
  const { revision } = useApp();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await api.listAudit(300));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit events");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [revision, load]);

  const actors = Array.from(new Set(events.map((e) => e.actor))).sort();
  const entities = Array.from(new Set(events.map((e) => e.entity_type))).sort();

  const columns: ColumnDef<AuditEvent>[] = [
    {
      key: "when",
      header: "Timestamp",
      nowrap: true,
      sortValue: (e) => e.created_at,
      render: (e) => (
        <span className="num whitespace-nowrap text-xs text-muted-foreground">
          {formatShortDate(e.created_at)} · {e.created_at.slice(11, 16)}
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      nowrap: true,
      sortValue: (e) => e.actor,
      render: (e) => <span className="whitespace-nowrap text-xs font-semibold text-foreground">{e.actor}</span>,
    },
    {
      key: "action",
      header: "Action",
      nowrap: true,
      sortValue: (e) => e.action,
      render: (e) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground">
          {e.action}
        </span>
      ),
    },
    {
      key: "entity",
      header: "Entity",
      nowrap: true,
      sortValue: (e) => e.entity_type,
      render: (e) => <span className="whitespace-nowrap text-xs text-muted-foreground">{e.entity_type}</span>,
    },
    {
      key: "summary",
      header: "Summary",
      sortValue: (e) => e.summary,
      render: (e) => <span className="text-sm text-foreground">{e.summary}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Event log</h1>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load event log</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading && events.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          rows={events}
          loading={loading}
          rowKey={(e) => String(e.id)}
          columns={columns}
          storageKey="workspace-event-log"
          searchPlaceholder="Search audit log…"
          searchText={(e) => `${e.actor} ${e.action} ${e.entity_type} ${e.entity_id} ${e.summary}`}
          exportName="workspace-audit-events"
          filters={[
            {
              key: "actor",
              label: "Actor",
              options: actors.map((v) => ({ value: v, label: v })),
              match: (e, v) => e.actor === v,
            },
            {
              key: "entity",
              label: "Entity",
              options: entities.map((v) => ({ value: v, label: v })),
              match: (e, v) => e.entity_type === v,
            },
          ]}
        />
      )}
    </div>
  );
}
