import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { TASK_PRIORITIES, TASK_STATUSES, toSelectOptions } from "../lib/vocabulary";
import type { DashboardData, ReviewQueueItem, Task } from "../types";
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
import { cn } from "cn";

function isTaskClosed(status: string): boolean {
  return status === "Done" || status === "Completed";
}

export function MyWorkPage() {
  const { actor, users, activeProgramId, setActiveProgramId, toast, bump, revision, navigate } =
    useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dashSummary, setDashSummary] = useState<DashboardData | null>(null);
  const [reviewItems, setReviewItems] = useState<ReviewQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"inbox" | "tasks">("inbox");
  const [taskFilter, setTaskFilter] = useState<"all" | "mine" | "blocked">("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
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
          setReviewItems(rq);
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

  const progById = useMemo(
    () => new Map((dashSummary?.programs || []).map((p) => [p.program.id, p.program])),
    [dashSummary],
  );

  const displayed = tasks.filter((t) => {
    if (taskFilter === "mine") return t.owner === actor && !isTaskClosed(t.status);
    if (taskFilter === "blocked") return t.status === "Blocked";
    return true;
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const openTasks = useMemo(() => tasks.filter((t) => !isTaskClosed(t.status)), [tasks]);
  const urgentTasks = useMemo(
    () =>
      openTasks.filter(
        (t) =>
          t.status === "Blocked" ||
          t.priority === "High" ||
          t.priority === "Critical" ||
          (t.due_date && t.due_date.slice(0, 10) < todayIso),
      ),
    [openTasks, todayIso],
  );
  const upcomingTasks = useMemo(
    () => openTasks.filter((t) => !urgentTasks.some((u) => u.id === t.id)),
    [openTasks, urgentTasks],
  );
  const criticalFindings = dashSummary?.critical_findings || [];
  const totalActionItems = urgentTasks.length + criticalFindings.length + reviewItems.length + upcomingTasks.length;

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>My work</h1>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            Prioritized reviews, findings, and tasks across your programs.
          </p>
        </div>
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

      <LineTabs
        ariaLabel="My work views"
        tabs={[
          { id: "inbox" as const, label: "Action items", count: totalActionItems },
          { id: "tasks" as const, label: "Tasks", count: tasks.length },
        ]}
        active={tab}
        onChange={setTab}
        right={
          tab === "tasks" ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "all", label: "All", count: tasks.length },
                {
                  id: "mine",
                  label: "Assigned to me",
                  count: tasks.filter((t) => t.owner === actor && !isTaskClosed(t.status)).length,
                },
                {
                  id: "blocked",
                  label: "Blocked",
                  count: tasks.filter((t) => t.status === "Blocked").length,
                },
              ].map((f) => {
                const active = taskFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTaskFilter(f.id as "all" | "mine" | "blocked")}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-medium transition cursor-pointer",
                      active
                        ? "border-foreground/25 bg-muted font-semibold text-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                    )}
                  >
                    <span>{f.label}</span>
                    <span className="num text-[11.5px] opacity-80">{f.count}</span>
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
      />

      {loading && tasks.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : tab === "inbox" ? (
        <div className="space-y-6">
          {[
            {
              title: "Urgent & overdue",
              rows: [
                ...criticalFindings.map((f) => {
                  const prog = progById.get(f.program_id);
                  return {
                    id: `fnd-${f.id}`,
                    title: f.title,
                    meta: `${f.kind} · ${f.severity} · Due ${f.due_date || "—"}`,
                    programCode: prog?.code || "",
                    status: f.status,
                    onClick: () => {
                      if (prog) setActiveProgramId(f.program_id, prog.code);
                      navigate(`/findings/${encodeURIComponent(f.id)}`, {
                        programCode: prog?.code,
                      });
                    },
                  };
                }),
                ...urgentTasks.map((t) => {
                  const prog = progById.get(t.program_id);
                  return {
                    id: `tsk-${t.id}`,
                    title: t.title,
                    meta: `${t.kind} · ${t.owner} · Due ${t.due_date || "—"}`,
                    programCode: prog?.code || "",
                    status: t.status,
                    onClick: () => navigate(`/tasks/${encodeURIComponent(t.id)}`),
                  };
                }),
              ],
            },
            {
              title: "Needs review",
              rows: reviewItems.slice(0, 10).map((r) => ({
                id: `rq-${r.id}`,
                title: r.title,
                meta: `${r.kind} · ${r.owner || "Unassigned"}`,
                programCode: r.program_code,
                status: r.status,
                onClick: () => {
                  if (r.program_id) setActiveProgramId(r.program_id, r.program_code || undefined);
                  navigate(r.target_route, { programCode: r.program_code || undefined });
                },
              })),
            },
            {
              title: "Upcoming tasks",
              rows: upcomingTasks.map((t) => {
                const prog = progById.get(t.program_id);
                return {
                  id: `up-${t.id}`,
                  title: t.title,
                  meta: `${t.kind} · ${t.owner} · Due ${t.due_date || "—"}`,
                  programCode: prog?.code || "",
                  status: t.status,
                  onClick: () => navigate(`/tasks/${encodeURIComponent(t.id)}`),
                };
              }),
            },
          ].map((group) => {
            const isCollapsed = collapsedGroups.has(group.title);
            return (
              <section key={group.title} className="space-y-2">
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() =>
                    setCollapsedGroups((prev) => {
                      const next = new Set(prev);
                      if (next.has(group.title)) next.delete(group.title);
                      else next.add(group.title);
                      return next;
                    })
                  }
                  className="flex items-center gap-2 py-1 text-left cursor-pointer"
                >
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 text-muted-foreground transition-transform",
                      isCollapsed && "-rotate-90",
                    )}
                  />
                  <span className="text-[15px] font-semibold text-foreground">{group.title}</span>
                  <span className="num text-[13.5px] font-normal text-muted-foreground">
                    ({group.rows.length})
                  </span>
                </button>
                {!isCollapsed &&
                  (group.rows.length === 0 ? (
                    <div className="border-t border-b border-border py-4 text-[13px] text-muted-foreground">
                      Nothing pending in this group.
                    </div>
                  ) : (
                    <div className="divide-y divide-border border-t border-b border-border">
                      {group.rows.map((row) => (
                        <button
                          key={row.id}
                          type="button"
                          onClick={row.onClick}
                          className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-4 px-2 py-2.5 text-left transition hover:bg-[#f7f7f9]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13.5px] font-medium text-foreground">
                              {row.title}
                            </div>
                            <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                              {row.meta}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            {row.programCode && (
                              <span className="rounded-[4px] bg-[#f1f0f3] px-2 py-0.5 font-mono text-[11.5px] font-medium text-[#51525a]">
                                {row.programCode}
                              </span>
                            )}
                            <StatusBadge label={row.status} />
                          </div>
                        </button>
                      ))}
                    </div>
                  ))}
              </section>
            );
          })}
        </div>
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
