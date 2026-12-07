import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { TASK_PRIORITIES, TASK_STATUSES, toSelectOptions } from "../lib/vocabulary";
import type { DashboardData, Task } from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { DueDate, StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

function isTaskClosed(status: string): boolean {
  return status === "Done" || status === "Completed";
}

export function MyWorkPage() {
  const { actor, users, activeProgramId, toast, bump, revision, navigate } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dashSummary, setDashSummary] = useState<DashboardData | null>(null);
  const [reviewPending, setReviewPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"all" | "mine" | "blocked">("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Task");
  const [priority, setPriority] = useState<string>("Medium");
  const [owner, setOwner] = useState(actor);
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([api.listTasks(), api.dashboard(), api.listReviewQueue()])
      .then(([taskRows, dash, rq]) => {
        if (!cancelled) {
          setTasks(taskRows);
          setDashSummary(dash);
          setReviewPending(rq.length);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load workspace tasks";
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

  const displayed = tasks.filter((t) => {
    if (view === "mine") return t.owner === actor && !isTaskClosed(t.status);
    if (view === "blocked") return t.status === "Blocked";
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.createTask({
        program_id: activeProgramId,
        title: title.trim(),
        kind,
        priority,
        owner,
        due_date: dueDate,
        notes,
      });
      setTitle("");
      setNotes("");
      setCreateOpen(false);
      toast("Task created");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteTask(deleteTarget.id);
      if (previewId === deleteTarget.id) setPreviewId(null);
      setDeleteTarget(null);
      toast("Task removed");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to remove task", "error");
    } finally {
      setDeleting(false);
    }
  };

  const columns: ColumnDef<Task>[] = [
    {
      key: "title",
      header: "Task",
      sortValue: (t) => t.title,
      render: (t) => <span className="font-medium text-foreground">{t.title}</span>,
    },
    {
      key: "priority",
      header: "Priority",
      nowrap: true,
      sortValue: (t) => t.priority,
      render: (t) => <StatusBadge label={t.priority} variant="dot" />,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      sortValue: (t) => t.kind,
      render: (t) => <span className="whitespace-nowrap text-[12.5px] text-muted-foreground">{t.kind}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (t) => t.owner,
      render: (t) => <span className="whitespace-nowrap text-[12.5px] text-foreground">{t.owner}</span>,
    },
    {
      key: "due",
      header: "Due",
      nowrap: true,
      sortValue: (t) => t.due_date,
      render: (t) => <DueDate value={t.due_date} closed={isTaskClosed(t.status)} />,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (t) => t.status,
      render: (t) => <StatusBadge label={t.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      nowrap: true,
      hideable: false,
      render: (t) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${t.title}`}
          items={[
            ...(!isTaskClosed(t.status)
              ? [
                  {
                    label: "Mark done",
                    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                    onClick: async () => {
                      try {
                        await api.updateTask(t.id, { status: "Done" });
                        toast(`Completed: ${t.title}`);
                        bump();
                      } catch (err) {
                        toast(err instanceof Error ? err.message : "Failed to update task", "error");
                      }
                    },
                  },
                ]
              : []),
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeleteTarget(t),
            },
          ]}
        />
      ),
    },
  ];

  const previewIdx = previewId ? displayed.findIndex((t) => t.id === previewId) : -1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>My work</h1>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              setOwner(actor);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Create task
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load work items</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* 4-stat personal + portfolio summary bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "My open tasks",
            val: tasks.filter((t) => t.owner === actor && !isTaskClosed(t.status)).length,
            sub: `${tasks.filter((t) => t.status === "Blocked").length} blocked`,
            route: "/my-work",
          },
          {
            label: "Pending reviews",
            val: reviewPending,
            sub: "Awaiting sign-off",
            route: "/review-queue",
          },
          {
            label: "Open findings",
            val: (dashSummary?.programs || []).reduce((acc, p) => acc + p.open_findings, 0),
            sub: "Across programs",
            route: "/findings",
          },
          {
            label: "Open POA&M",
            val: (dashSummary?.programs || []).reduce((acc, p) => acc + p.open_poam, 0),
            sub: "Remediation items",
            route: "/poam",
          },
        ].map((stat) => (
          <Card
            key={stat.label}
            role="button"
            tabIndex={0}
            onClick={() => navigate(stat.route)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate(stat.route);
              }
            }}
            className="cursor-pointer gap-0 py-3.5 transition hover:border-primary/40"
          >
            <CardContent className="px-4">
              <div className="text-xs font-medium text-muted-foreground">{stat.label}</div>
              <div className="num mt-1 text-xl font-semibold text-foreground">{stat.val}</div>
              <div className="mt-0.5 text-[11.5px] text-muted-foreground">{stat.sub}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <LineTabs
        ariaLabel="Task views"
        tabs={[
          { id: "all" as const, label: "All tasks", count: tasks.length },
          {
            id: "mine" as const,
            label: "Assigned to me",
            count: tasks.filter((t) => t.owner === actor && !isTaskClosed(t.status)).length,
          },
          {
            id: "blocked" as const,
            label: "Blocked",
            count: tasks.filter((t) => t.status === "Blocked").length,
          },
        ]}
        active={view}
        onChange={setView}
      />

      {loading && tasks.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          rows={displayed}
          loading={loading}
          rowKey={(t) => t.id}
          columns={columns}
          storageKey="my-work-tasks"
          searchPlaceholder="Search tasks…"
          searchText={(t) => `${t.title} ${t.owner} ${t.kind} ${t.notes}`}
          onRowClick={(t) => navigate(`/tasks/${encodeURIComponent(t.id)}`)}
          onPreview={(t) => setPreviewId(t.id)}
          previewLabel={(t) => `Preview ${t.title}`}
          exportName="my-work-tasks"
          filters={[
            {
              key: "status",
              label: "Status",
              options: toSelectOptions(TASK_STATUSES),
              match: (t, v) => t.status === v,
            },
            {
              key: "priority",
              label: "Priority",
              options: toSelectOptions(TASK_PRIORITIES),
              match: (t, v) => t.priority === v,
            },
          ]}
        />
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create task"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="create-task-form">
              Create task
            </Button>
          </>
        }
      >
        <form id="create-task-form" onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-title" className="text-xs">Title</Label>
            <Input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Verify STIG remediation on flightline image"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select
                value={kind}
                onChange={setKind}
                options={["Task", "Remediation", "Evidence Review", "Gate Deliverable", "ConMon Check"].map(
                  (v) => ({ value: v, label: v }),
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Priority</Label>
              <Select
                value={priority}
                onChange={setPriority}
                options={toSelectOptions(TASK_PRIORITIES)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Owner</Label>
              <Select
                value={owner}
                onChange={setOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Due date</Label>
              <DatePicker value={dueDate} onChange={setDueDate} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-notes" className="text-xs">Notes</Label>
            <Textarea
              id="task-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task?"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" from workspace tasks?`
            : ""
        }
        confirmLabel="Delete task"
        tone="danger"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <RecordPreviewDrawer
        target={previewId ? { kind: "task", id: previewId } : null}
        onClose={() => setPreviewId(null)}
        positionLabel={
          previewIdx >= 0 ? `${previewIdx + 1} of ${displayed.length}` : undefined
        }
        onPrev={previewIdx > 0 ? () => setPreviewId(displayed[previewIdx - 1].id) : undefined}
        onNext={
          previewIdx >= 0 && previewIdx < displayed.length - 1
            ? () => setPreviewId(displayed[previewIdx + 1].id)
            : undefined
        }
      />
    </div>
  );
}
