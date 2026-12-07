import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "@/api/client";
import { ConfirmDialog } from "@/components/primitives/ConfirmDialog";
import { EditableDate, EditableProse, EditableSelect } from "@/components/primitives/Editable";
import { AsideLayout, DetailsCard, RecordPageHeader } from "@/components/primitives/RecordLayout";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApp } from "@/context/AppContext";
import { RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/vocabulary";
import type { FrameworkOverlay, Task } from "@/types";
import { SectionCard, toOptions } from "./showShared";

/* ==================== FRAMEWORK SHOW PAGE ==================== */

export function FrameworkShowPage({ id }: { id: string }) {
  const { activeProgramId, activeProgram, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<FrameworkOverlay>("framework", id, false);
  const fw = bundle?.record ?? null;
  const [busy, setBusy] = useState(false);

  if (!bundle || !fw) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/frameworks"
        backLabel="Back to frameworks"
      />
    );
  }

  const applyToActive = async () => {
    if (!activeProgramId) return;
    setBusy(true);
    try {
      await api.applyFramework(fw.id, activeProgramId);
      toast(`Applied ${fw.name} to active program`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: "Workspace", route: "/home" },
          { label: "Frameworks & overlays", route: "/frameworks" },
        ]}
        currentTrailLabel={fw.name}
        controlCode={fw.code}
        title={fw.name}
        subtitle={`${fw.kind} · ${fw.control_count} controls`}
        badges={<StatusBadge label={fw.status} />}
        facts={[
          { label: "Kind", value: fw.kind },
          { label: "Controls", value: fw.control_count },
          { label: "Applied", value: `${fw.applied_programs.length} programs` },
        ]}
        actions={
          <Button
            type="button"
            size="sm"
            disabled={busy || !activeProgramId}
            onClick={applyToActive}
          >
            {busy ? "Applying…" : `Apply to ${activeProgram?.program.code || "active program"}`}
          </Button>
        }
      />

      <AsideLayout
        main={
          <SectionCard title="Framework description">
            <p className="text-[13.5px] leading-relaxed text-muted-foreground">
              {fw.description || "Control catalog / overlay baseline."}
            </p>
            <div>
              <div className="text-xs font-medium text-muted-foreground">Applied programs</div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {fw.applied_programs.length === 0 ? (
                  <span className="text-[13px] text-muted-foreground">
                    Not applied to any program yet.
                  </span>
                ) : (
                  fw.applied_programs.map((p) => (
                    <Badge key={p} variant="secondary" className="px-3 py-1 text-xs font-semibold">
                      {p}
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </SectionCard>
        }
        aside={
          <DetailsCard
            title="Framework details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{fw.code}</span> },
              { label: "Kind", value: fw.kind },
              { label: "Controls", value: fw.control_count },
              { label: "Status", value: <StatusBadge label={fw.status} /> },
              { label: "Applied count", value: fw.applied_programs.length },
              { label: "Updated", value: fw.updated_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== TASK SHOW PAGE ==================== */

export function TaskShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<Task>("task", id, false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const task = bundle?.record ?? null;

  if (!bundle || !task) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/my-work"
        backLabel="Back to my work"
      />
    );
  }

  const saveTask = async (patch: Partial<Task>, label = "Task updated") => {
    try {
      await api.updateTask(task.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.deleteTask(task.id);
      setDeleteOpen(false);
      toast("Task deleted");
      bump();
      navigate("/my-work", { replace: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to delete task", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: "Workspace", route: "/home" },
          { label: "My work", route: "/my-work" },
        ]}
        currentTrailLabel={task.title}
        title={task.title}
        subtitle={`${task.kind} · Owner ${task.owner}`}
        badges={
          <>
            <StatusBadge label={task.priority} />
            <StatusBadge label={task.status} />
          </>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-danger-border bg-danger-soft text-danger hover:bg-danger-soft/80"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        }
        facts={[
          { label: "Kind", value: task.kind },
          { label: "Priority", value: task.priority },
          { label: "Owner", value: task.owner || "Unassigned" },
        ]}
      />

      <AsideLayout
        main={
          <SectionCard title="Task notes & progress" hint="Click to edit · Auto-saves">
            <EditableProse
              value={task.notes}
              ariaLabel="Task notes"
              rows={4}
              onSave={(next) => saveTask({ notes: next }, "Notes saved")}
            />
          </SectionCard>
        }
        aside={
          <DetailsCard
            title="Task details"
            rows={[
              { label: "Kind", value: task.kind },
              {
                label: "Priority",
                value: (
                  <EditableSelect
                    value={task.priority}
                    ariaLabel="Task priority"
                    options={toOptions(TASK_PRIORITIES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || task.priority} />}
                    onSave={(next) => saveTask({ priority: next }, "Priority updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={task.status}
                    ariaLabel="Task status"
                    options={toOptions(TASK_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || task.status} />}
                    onSave={(next) => saveTask({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={task.owner}
                    ariaLabel="Task owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveTask({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Due date",
                value: (
                  <EditableDate
                    value={task.due_date}
                    ariaLabel="Task due date"
                    onSave={(next) => saveTask({ due_date: next }, "Due date updated")}
                  />
                ),
              },
              { label: "Program", value: bundle.program_code || "Workspace" },
            ]}
          />
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete task?"
        message={`This permanently removes "${task.title}".`}
        confirmLabel="Delete task"
        tone="danger"
        busy={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
