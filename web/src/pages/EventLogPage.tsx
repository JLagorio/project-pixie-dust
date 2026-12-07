import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { AuditEvent } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { formatShortDate } from "../components/primitives/StatusBadge";

export function EventLogPage() {
  const { revision } = useApp();
  const [events, setEvents] = useState<AuditEvent[]>([]);

  useEffect(() => {
    void api.listAudit(300).then(setEvents);
  }, [revision]);

  const actors = Array.from(new Set(events.map((e) => e.actor))).sort();
  const entities = Array.from(new Set(events.map((e) => e.entity_type))).sort();

  const columns: ColumnDef<AuditEvent>[] = [
    {
      key: "when",
      header: "Timestamp",
      nowrap: true,
      sortValue: (e) => e.created_at,
      render: (e) => (
        <span className="num whitespace-nowrap text-xs text-[#5e6370]">
          {formatShortDate(e.created_at)} · {e.created_at.slice(11, 16)}
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      nowrap: true,
      sortValue: (e) => e.actor,
      render: (e) => <span className="whitespace-nowrap text-xs font-semibold text-[#1f2128]">{e.actor}</span>,
    },
    {
      key: "action",
      header: "Action",
      nowrap: true,
      sortValue: (e) => e.action,
      render: (e) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs text-[#4a4f5c]">
          {e.action}
        </span>
      ),
    },
    {
      key: "entity",
      header: "Entity",
      nowrap: true,
      sortValue: (e) => e.entity_type,
      render: (e) => <span className="whitespace-nowrap text-xs text-slate-600">{e.entity_type}</span>,
    },
    {
      key: "summary",
      header: "Summary",
      sortValue: (e) => e.summary,
      render: (e) => <span className="text-sm text-slate-800">{e.summary}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <h1>Event log</h1>

      <DataTable
        rows={events}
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
    </div>
  );
}
