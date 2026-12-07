import React, { useEffect, useState } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { DashboardData, ReviewQueueItem, Task } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { Drawer } from "../components/primitives/Drawer";
import { LineTabs } from "../components/primitives/LineTabs";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { DueDate, StatusBadge } from "../components/primitives/StatusBadge";

interface SavedView {
  id: string;
  name: string;
  filter: "all" | "mine" | "blocked";
}

export function MyWorkPage() {
  const { actor, users, activeProgramId, toast, bump, revision, navigate } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dashSummary, setDashSummary] = useState<DashboardData | null>(null);
  const [reviewPending, setReviewPending] = useState(0);
  const [view, setView] = useState<"all" | "mine" | "blocked">("all");
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Task");
  const [priority, setPriority] = useState("Medium");
  const [owner, setOwner] = useState(actor);
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    void api.listTasks().then(setTasks);
    void api.dashboard().then(setDashSummary).catch(() => {});
    void api
      .listReviewQueue()
      .then((rq: ReviewQueueItem[]) => setReviewPending(rq.length))
      .catch(() => {});
    void api
      .getPref<SavedView[]>("mywork_views")
      .then((res) => {
        if (Array.isArray(res.value)) setSavedViews(res.value);
      })
      .catch(() => {});
  }, [revision]);

  const displayed = tasks.filter((t) => {
    if (view === "mine") return t.owner === actor && t.status !== "Completed";
    if (view === "blocked") return t.status === "Blocked";
    return true;
  });

  const saveCustomView = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewName.trim()) return;
    const next = [...savedViews, { id: `vw-${Date.now()}`, name: viewName.trim(), filter: view }];
    setSavedViews(next);
    await api.setPref("mywork_views", next);
    setViewName("");
    setSaveViewOpen(false);
    toast("Saved view created");
  };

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

  const columns: ColumnDef<Task>[] = [
    {
      key: "title",
      header: "Task",
      sortValue: (t) => t.title,
      render: (t) => <span className="font-medium text-slate-900">{t.title}</span>,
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
      render: (t) => <span className="whitespace-nowrap text-[12.5px] text-[#5e6370]">{t.kind}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (t) => t.owner,
      render: (t) => <span className="whitespace-nowrap text-[12.5px] text-[#353a46]">{t.owner}</span>,
    },
    {
      key: "due",
      header: "Due",
      nowrap: true,
      sortValue: (t) => t.due_date,
      render: (t) => <DueDate value={t.due_date} closed={t.status === "Completed"} />,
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
            ...(t.status !== "Completed"
              ? [
                  {
                    label: "Mark completed",
                    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                    onClick: async () => {
                      await api.updateTask(t.id, { status: "Completed" });
                      toast(`Completed: ${t.title}`);
                      bump();
                    },
                  },
                ]
              : []),
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: async () => {
                await api.deleteTask(t.id);
                toast("Task removed");
                bump();
              },
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>My work</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOwner(actor);
              setCreateOpen(true);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Create task
          </button>
        </div>
      </div>

      {/* 4-stat personal + portfolio summary bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "My open tasks",
            val: tasks.filter((t) => t.owner === actor && t.status !== "Completed").length,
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
          <button
            key={stat.label}
            type="button"
            onClick={() => navigate(stat.route)}
            className="rounded-xl border border-[#e3e5e9] bg-white p-3.5 text-left transition hover:border-[#bcc2cf] cursor-pointer"
          >
            <div className="text-xs font-medium text-[#5e6370]">{stat.label}</div>
            <div className="num mt-1 text-xl font-semibold text-[#1f2128]">{stat.val}</div>
            <div className="mt-0.5 text-[11.5px] text-[#6e7380]">{stat.sub}</div>
          </button>
        ))}
      </div>

      <LineTabs
        ariaLabel="Task views"
        tabs={[
          { id: "all" as const, label: "All tasks", count: tasks.length },
          {
            id: "mine" as const,
            label: "Assigned to me",
            count: tasks.filter((t) => t.owner === actor && t.status !== "Completed").length,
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

      <DataTable
        rows={displayed}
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
            options: ["Open", "In progress", "Blocked", "Completed"].map((v) => ({
              value: v,
              label: v,
            })),
            match: (t, v) => t.status === v,
          },
          {
            key: "priority",
            label: "Priority",
            options: ["High", "Medium", "Low"].map((v) => ({ value: v, label: v })),
            match: (t, v) => t.priority === v,
          },
        ]}
      />

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create task"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-task-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              Create task
            </button>
          </>
        }
      >
        <form id="create-task-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Verify STIG remediation on flightline image"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
              <Select
                value={kind}
                onChange={setKind}
                options={["Task", "Remediation", "Evidence Review", "Gate Deliverable", "ConMon Check"].map(
                  (v) => ({ value: v, label: v }),
                )}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Priority</label>
              <Select
                value={priority}
                onChange={setPriority}
                options={["High", "Medium", "Low"].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Owner</label>
              <Select
                value={owner}
                onChange={setOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Due date</label>
              <DatePicker value={dueDate} onChange={setDueDate} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={saveViewOpen}
        onClose={() => setSaveViewOpen(false)}
        title="Save view"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSaveViewOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="save-view-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save view
            </button>
          </>
        }
      >
        <form id="save-view-form" onSubmit={saveCustomView} className="space-y-3">
          <label className="block text-xs font-medium text-slate-700">View name</label>
          <input
            type="text"
            required
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            placeholder="Urgent reviews"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </form>
      </Dialog>

      {(() => {
        const idx = displayed.findIndex((t) => t.id === previewId);
        const cur = idx >= 0 ? displayed[idx] : null;
        return (
          <Drawer
            open={!!cur}
            onClose={() => setPreviewId(null)}
            recordKind="Task"
            title={cur?.title ?? ""}
            positionLabel={cur ? `${idx + 1} of ${displayed.length}` : undefined}
            onPrev={idx > 0 ? () => setPreviewId(displayed[idx - 1].id) : undefined}
            onNext={
              idx >= 0 && idx < displayed.length - 1
                ? () => setPreviewId(displayed[idx + 1].id)
                : undefined
            }
            onOpenFull={
              cur
                ? () => {
                    setPreviewId(null);
                    navigate(`/tasks/${encodeURIComponent(cur.id)}`);
                  }
                : undefined
            }
          >
            {cur && (
              <div className="space-y-4 text-[13px]">
                <div className="flex flex-wrap gap-2">
                  <StatusBadge label={cur.priority} />
                  <StatusBadge label={cur.status} />
                </div>
                <dl className="divide-y divide-[#f0f1f4] rounded-[10px] border border-[#e3e5e9] bg-white px-4">
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6e7380]">Kind</dt>
                    <dd className="font-medium text-[#1f2128]">{cur.kind}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6e7380]">Owner</dt>
                    <dd className="font-medium text-[#1f2128]">{cur.owner}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#6e7380]">Due date</dt>
                    <dd className="num font-medium text-[#1f2128]">{cur.due_date}</dd>
                  </div>
                </dl>
                {cur.notes && (
                  <div className="rounded-[10px] border border-[#e3e5e9] bg-[#f8f9fb] p-3 text-[#4a4f5c]">
                    {cur.notes}
                  </div>
                )}
              </div>
            )}
          </Drawer>
        );
      })()}
    </div>
  );
}
