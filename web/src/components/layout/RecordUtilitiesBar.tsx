import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronsLeft,
  Clock,
  Flag,
  History,
  Lock,
  MessageSquare,
  Plus,
  ShieldAlert,
  Ticket,
  Trash2,
} from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { registerEscapeHandler } from "../../lib/escape-stack";
import { matchActiveRecordRoute, type RecordRouteKind } from "../../lib/routes";
import { FINDING_SEVERITIES, toSelectOptions } from "../../lib/vocabulary";
import type { AuditEvent, Comment, Finding, PoamItem, RecordDetailBundle, Task } from "../../types";
import { DatePicker } from "../primitives/DatePicker";
import { Select } from "../primitives/Select";
import { StatusBadge } from "../primitives/StatusBadge";

export type UtilityPaneKey = "comments" | "issues" | "tasks" | "activity";

const VALID_PANES: readonly UtilityPaneKey[] = ["comments", "issues", "tasks", "activity"];

function isUtilityPane(val: string | null): val is UtilityPaneKey {
  return Boolean(val && (VALID_PANES as readonly string[]).includes(val));
}

function defaultDueIso(days = 14): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate(),
  ).padStart(2, "0")}`;
}

function isPastDue(isoDate: string, done: boolean): boolean {
  if (done || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return false;
  const today = new Date().toISOString().slice(0, 10);
  return isoDate.slice(0, 10) < today;
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "PA"
  );
}

function formatTimestamp(ts: string): string {
  if (!ts) return "";
  return ts.slice(0, 16).replace("T", " ");
}

function extractRecordIdentity(
  bundle: RecordDetailBundle<unknown> | null,
  fallbackId: string,
): { id: string; code: string; title: string; owner: string; controlCode: string } {
  const rec = (bundle?.record ?? {}) as Record<string, unknown>;
  const id = typeof rec.id === "string" && rec.id ? rec.id : fallbackId;
  const code =
    (typeof rec.code === "string" && rec.code) ||
    (typeof rec.rule_id === "string" && rec.rule_id) ||
    (typeof rec.vuln_id === "string" && rec.vuln_id) ||
    (typeof rec.mitre_id === "string" && rec.mitre_id) ||
    "";
  const title =
    (typeof rec.title === "string" && rec.title) ||
    (typeof rec.name === "string" && rec.name) ||
    code ||
    fallbackId;
  const owner =
    (typeof rec.owner === "string" && rec.owner) ||
    (typeof rec.lead_assessor === "string" && rec.lead_assessor) ||
    "";
  const controlCode =
    bundle?.kind === "control"
      ? code
      : (typeof rec.control_code === "string" && rec.control_code.split(/[,\s;]+/)[0]) ||
        (Array.isArray(rec.control_codes) && typeof rec.control_codes[0] === "string"
          ? rec.control_codes[0]
          : "") ||
        bundle?.controls?.[0]?.code ||
        "";

  return { id, code, title, owner, controlCode };
}

function bundleMatchesRoute(
  bundle: RecordDetailBundle<unknown> | null,
  kind: RecordRouteKind,
  routeId: string,
): boolean {
  if (!bundle || bundle.kind !== kind) return false;
  const rec = (bundle.record ?? {}) as Record<string, unknown>;
  const target = routeId.trim().toLowerCase();
  const candidates = [rec.id, rec.code, rec.rule_id, rec.vuln_id, rec.mitre_id]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());
  return candidates.includes(target);
}

const NOTE_MAX_CHARS = 1000;

export function RecordUtilitiesBar() {
  const {
    innerPath,
    searchParams,
    setSearchParams,
    activeProgramId,
    activeRecordBundle,
    actor,
    users,
    revision,
    bump,
    toast,
    navigate,
  } = useApp();

  const routeMatch = useMemo(() => matchActiveRecordRoute(innerPath), [innerPath]);
  const [fallbackBundle, setFallbackBundle] = useState<RecordDetailBundle<unknown> | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(false);
  const [lastPane, setLastPane] = useState<UtilityPaneKey>("comments");

  const urlPanel = searchParams.get("panel");
  const activePane: UtilityPaneKey | null = isUtilityPane(urlPanel) ? urlPanel : null;

  useEffect(() => {
    if (activePane) {
      setLastPane(activePane);
    }
  }, [activePane]);

  // Backward-compatible redirect: if a link points to ?tab=history on a record page,
  // open the Activity pane in the right utilities bar instead.
  const urlTab = searchParams.get("tab");
  useEffect(() => {
    if (!routeMatch || urlTab !== "history") return;
    setSearchParams((prev) => {
      prev.delete("tab");
      prev.set("panel", "activity");
    }, true);
  }, [routeMatch, urlTab, setSearchParams]);

  const setPane = (next: UtilityPaneKey | null) => {
    setSearchParams((prev) => {
      if (next) prev.set("panel", next);
      else prev.delete("panel");
    }, true);
  };

  const routeKind = routeMatch?.kind ?? null;
  const routeId = routeMatch?.id ?? null;
  const routeProgramScoped = routeMatch?.programScoped ?? false;

  // Register Escape handler while docked pane is expanded
  useEffect(() => {
    if (!routeKind || !routeId || !activePane) return;
    return registerEscapeHandler(() => {
      setSearchParams((prev) => {
        prev.delete("panel");
      }, true);
    });
  }, [routeKind, routeId, activePane, setSearchParams]);

  const sharedMatches =
    routeKind && routeId ? bundleMatchesRoute(activeRecordBundle, routeKind, routeId) : false;

  // Fallback fetch only if the mounted page hasn't populated activeRecordBundle yet
  useEffect(() => {
    if (!routeKind || !routeId) {
      setFallbackBundle(null);
      return;
    }
    if (sharedMatches) {
      setFallbackBundle(null);
      setLoadingFallback(false);
      return;
    }
    let cancelled = false;
    setLoadingFallback(true);
    api
      .getRecordDetail(
        routeKind,
        routeId,
        routeProgramScoped ? activeProgramId || undefined : undefined,
      )
      .then((res) => {
        if (!cancelled) setFallbackBundle(res);
      })
      .catch(() => {
        if (!cancelled) setFallbackBundle(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingFallback(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeKind, routeId, routeProgramScoped, sharedMatches, activeProgramId, revision]);

  // ---------- Pane 1: Notes & Comments state ----------
  const [noteBody, setNoteBody] = useState("");
  const [noteVisibility, setNoteVisibility] = useState<"Internal" | "Assessor">("Internal");
  const [savingNote, setSavingNote] = useState(false);

  // ---------- Pane 2: Issues & POA&M state ----------
  const [issueFormKind, setIssueFormKind] = useState<"finding" | "poam" | null>(null);
  const [issueTitle, setIssueTitle] = useState("");
  const [issueSeverity, setIssueSeverity] = useState("High");
  const [issueDetail, setIssueDetail] = useState("");
  const [savingIssue, setSavingIssue] = useState(false);

  // ---------- Pane 3: Tasks state ----------
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [taskFilter, setTaskFilter] = useState<"open" | "all">("open");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskKind, setTaskKind] = useState("Task");
  const [taskPriority, setTaskPriority] = useState("Medium");
  const [taskOwner, setTaskOwner] = useState("");
  const [taskDue, setTaskDue] = useState(() => defaultDueIso(14));
  const [taskNotes, setTaskNotes] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  // ---------- Pane 4: Activity History filter ----------
  const [activityFilter, setActivityFilter] = useState<"all" | "updates" | "notes" | "tasks">(
    "all",
  );

  // Reset inline forms when navigating between different records
  useEffect(() => {
    setNoteBody("");
    setIssueFormKind(null);
    setIssueTitle("");
    setIssueDetail("");
    setTaskFormOpen(false);
    setTaskTitle("");
    setTaskNotes("");
  }, [routeMatch?.kind, routeMatch?.id]);

  if (!routeMatch) return null;

  const bundle = sharedMatches
    ? activeRecordBundle
    : bundleMatchesRoute(fallbackBundle, routeMatch.kind, routeMatch.id)
      ? fallbackBundle
      : null;

  const identity = extractRecordIdentity(bundle, routeMatch.id);
  const effectiveProgramId = bundle?.program_id || activeProgramId;

  const comments: Comment[] = bundle?.comments ?? [];
  const tasks: Task[] = bundle?.tasks ?? [];
  const findings: Finding[] = bundle?.findings ?? [];
  const poamItems: PoamItem[] = bundle?.poam_items ?? [];
  const auditEvents: AuditEvent[] = bundle?.audit_events ?? [];

  const openTasks = tasks.filter(
    (t) => t.status !== "Completed" && t.status !== "Closed" && t.status !== "Done",
  );
  const openFindings = findings.filter(
    (f) => f.status !== "Closed" && f.status !== "Fixed" && f.status !== "Deactivated",
  );
  const openPoams = poamItems.filter((p) => p.status !== "Completed" && p.status !== "Closed");
  const openIssuesCount = openFindings.length + openPoams.length;

  const actorUser = users.find((u) => u.name === actor);
  const authorRole = actorUser?.title || actorUser?.workspace_role || "Team Member";

  const userOptions = Array.from(
    new Set([actor, identity.owner, ...users.map((u) => u.name)].filter(Boolean)),
  ).map((name) => ({ value: name, label: name }));

  // ---------- Handlers ----------

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteBody.trim();
    if (!trimmed || savingNote) return;
    setSavingNote(true);
    try {
      await api.createComment({
        entity_type: routeMatch.kind,
        entity_id: identity.code || identity.id,
        program_id: routeMatch.programScoped ? effectiveProgramId || undefined : undefined,
        author_role: authorRole,
        visibility: noteVisibility,
        body: trimmed,
      });
      setNoteBody("");
      toast(noteVisibility === "Assessor" ? "Assessor-visible note saved" : "Internal note saved");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save note", "error");
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (commentId: string) => {
    try {
      await api.deleteComment(commentId);
      toast("Note removed");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to remove note", "error");
    }
  };

  const openNewTaskForm = () => {
    setTaskOwner(identity.owner || actor);
    setTaskDue(defaultDueIso(14));
    setTaskKind(
      routeMatch.kind === "evidence"
        ? "Evidence Review"
        : routeMatch.kind === "finding" || routeMatch.kind === "poam"
          ? "Remediation"
          : routeMatch.kind === "stig"
            ? "STIG"
            : "Task",
    );
    setTaskFormOpen(true);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = taskTitle.trim();
    if (!trimmed || savingTask) return;
    setSavingTask(true);
    try {
      await api.createTask({
        program_id: effectiveProgramId || "PRG-1090",
        title: trimmed,
        kind: taskKind,
        priority: taskPriority,
        owner: taskOwner || actor,
        due_date: taskDue,
        source_type: routeMatch.kind,
        source_id: identity.code || identity.id,
        notes: taskNotes.trim(),
      });
      setTaskTitle("");
      setTaskNotes("");
      setTaskFormOpen(false);
      toast("Task created");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create task", "error");
    } finally {
      setSavingTask(false);
    }
  };

  const handleToggleTaskDone = async (task: Task) => {
    const isDone = task.status === "Completed" || task.status === "Done";
    const nextStatus = isDone ? "Open" : "Completed";
    try {
      await api.updateTask(task.id, { status: nextStatus });
      toast(nextStatus === "Completed" ? "Task marked completed" : "Task reopened");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update task", "error");
    }
  };

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = issueTitle.trim();
    if (!trimmed || !issueFormKind || !effectiveProgramId || savingIssue) return;
    setSavingIssue(true);
    try {
      if (issueFormKind === "finding") {
        await api.createFinding(effectiveProgramId, {
          title: trimmed,
          severity: issueSeverity,
          control_code: identity.controlCode,
          asset:
            routeMatch.kind === "system" || routeMatch.kind === "asset"
              ? identity.code || identity.title
              : "",
          description: issueDetail.trim(),
          owner: identity.owner || actor,
        });
        toast("Finding logged");
      } else {
        await api.createPoam(effectiveProgramId, {
          title: trimmed,
          severity: issueSeverity,
          control_code: identity.controlCode,
          finding_id: routeMatch.kind === "finding" ? identity.id : undefined,
          milestones: issueDetail.trim(),
          owner: identity.owner || actor,
        });
        toast("POA&M item created");
      }
      setIssueTitle("");
      setIssueDetail("");
      setIssueFormKind(null);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save item", "error");
    } finally {
      setSavingIssue(false);
    }
  };

  const filteredTasks = taskFilter === "open" ? openTasks : tasks;

  const filteredEvents = auditEvents.filter((ev) => {
    if (activityFilter === "all") return true;
    if (activityFilter === "notes") return ev.action.startsWith("comment.");
    if (activityFilter === "tasks") return ev.action.startsWith("task.");
    return !ev.action.startsWith("comment.") && !ev.action.startsWith("task.");
  });

  const railItems: Array<{
    key: UtilityPaneKey;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
    badgeTone?: "neutral" | "warning";
  }> = [
    {
      key: "comments",
      label: "Notes",
      icon: MessageSquare,
      badge: comments.length > 0 ? comments.length : undefined,
    },
    {
      key: "issues",
      label: "Issues & POA&M",
      icon: Ticket,
      badge: openIssuesCount > 0 ? openIssuesCount : undefined,
      badgeTone: openIssuesCount > 0 ? "warning" : "neutral",
    },
    {
      key: "tasks",
      label: "Tasks",
      icon: Flag,
      badge: openTasks.length > 0 ? openTasks.length : undefined,
    },
    {
      key: "activity",
      label: "Activity history",
      icon: History,
    },
  ];

  const isOpen = activePane !== null;
  const renderedPane: UtilityPaneKey = activePane ?? lastPane;
  const indicatorIdx = Math.max(
    0,
    railItems.findIndex((item) => item.key === renderedPane),
  );

  const renderPaneContent = () => {
    if (!bundle && loadingFallback) {
      return (
        <div className="p-5 text-[13px] text-[#6e7380]">Loading {routeMatch.noun} context…</div>
      );
    }

    if (renderedPane === "comments") {
      return (
        <div className="space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#1f2128]">
                Internal notes
              </h2>
              {identity.code && (
                <span className="shrink-0 rounded-md bg-[#eef4ff] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[#0b5cff]">
                  {identity.code}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#5e6370]">
              Add any feedback or questions you want to track for this {routeMatch.noun}.{" "}
              {noteVisibility === "Internal"
                ? "Internal notes stay with your workspace team and are not shared with external assessors."
                : "Assessor-visible notes are shared with reviewers during assessment."}
            </p>
          </div>

          <form onSubmit={handleSaveNote} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="record-utility-note-input"
                className="text-[13px] font-semibold text-[#1f2128]"
              >
                Note
              </label>
              <div
                role="group"
                aria-label="Note visibility"
                className="inline-flex rounded-lg border border-[#e3e5e9] bg-[#f6f7f9] p-0.5 text-[11px]"
              >
                {(["Internal", "Assessor"] as const).map((vis) => (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setNoteVisibility(vis)}
                    className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                      noteVisibility === vis
                        ? "bg-white text-[#1f2128] shadow-xs"
                        : "text-[#6e7380] hover:text-[#1f2128]"
                    }`}
                  >
                    {vis === "Assessor" ? "Assessor visible" : "Internal"}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              id="record-utility-note-input"
              rows={4}
              maxLength={NOTE_MAX_CHARS}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  void handleSaveNote(e);
                }
              }}
              placeholder={`Add a note as ${actor}…`}
              className="w-full resize-y rounded-[8px] border border-[#cfd4dc] bg-white px-3 py-2.5 text-[13px] leading-relaxed text-[#1f2128] placeholder:text-[#8c92a0] focus:border-[#0b5cff] focus:outline-none focus:ring-2 focus:ring-[#0b5cff]/15"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="num text-[12px] text-[#5e6370]">
                {noteBody.length}/{NOTE_MAX_CHARS}
              </span>
              <span className="text-[11px] text-[#8c92a0]">⌘+Enter to save</span>
            </div>

            <div>
              <button
                type="submit"
                disabled={!noteBody.trim() || savingNote}
                className="inline-flex h-9 items-center justify-center rounded-[7px] bg-[#0b5cff] px-4 text-[13px] font-semibold text-white transition hover:bg-[#094ed6] disabled:opacity-50 cursor-pointer"
              >
                {savingNote ? "Saving…" : "Save"}
              </button>
            </div>
          </form>

          {comments.length === 0 ? (
            <div className="rounded-[10px] border border-[#e3e5e9] bg-white p-5">
              <div className="text-[14.5px] font-semibold text-[#1f2128]">No notes yet</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#5e6370]">
                Add notes to track feedback, questions, or important details for this{" "}
                {routeMatch.noun}.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                Saved notes ({comments.length})
              </div>
              {comments.map((c) => (
                <div
                  key={c.id}
                  className="group rounded-[10px] border border-[#e3e5e9] bg-[#fafbfc] p-3.5 transition hover:border-[#cfd4dc] hover:bg-white"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e8efff] text-[10.5px] font-bold text-[#0b5cff]">
                        {initialsOf(c.author)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-semibold text-[#1f2128]">
                            {c.author}
                          </span>
                          {c.visibility === "Assessor" || c.visibility === "External" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#ebf5ff] px-2 py-0.5 text-[10px] font-semibold text-[#0b5cff]">
                              <Lock className="h-2.5 w-2.5" />
                              Assessor
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-[#6e7380]">
                          {c.author_role && <span className="truncate">{c.author_role}</span>}
                          {c.author_role && <span>·</span>}
                          <span className="num shrink-0">{formatTimestamp(c.created_at)}</span>
                        </div>
                      </div>
                    </div>

                    {c.author === actor && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteNote(c.id)}
                        aria-label="Delete note"
                        title="Delete note"
                        className="rounded-md p-1 text-[#8c92a0] opacity-0 transition group-hover:opacity-100 hover:bg-[#fee2e2] hover:text-[#dc2626] focus:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-[#252830]">
                    {c.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (renderedPane === "issues") {
      const canCreateInProgram = Boolean(routeMatch.programScoped && effectiveProgramId);
      return (
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#1f2128]">
                Issues &amp; POA&amp;M
              </h2>
              {identity.code && (
                <span className="shrink-0 rounded-md bg-[#eef4ff] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[#0b5cff]">
                  {identity.code}
                </span>
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-[#5e6370]">
              {openIssuesCount === 0
                ? `There are 0 open issues associated with this ${routeMatch.noun}.`
                : `${openFindings.length} open finding${openFindings.length === 1 ? "" : "s"} and ${openPoams.length} active POA&M item${openPoams.length === 1 ? "" : "s"}.`}
            </p>
          </div>

          {canCreateInProgram && !issueFormKind && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIssueSeverity("High");
                  setIssueFormKind("finding");
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#0b5cff] bg-white px-3 text-[12px] font-semibold text-[#0b5cff] transition hover:bg-[#eef4ff] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Log finding
              </button>
              <button
                type="button"
                onClick={() => {
                  setIssueSeverity("Moderate");
                  setIssueFormKind("poam");
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#d6dae2] bg-white px-3 text-[12px] font-medium text-[#1f2128] transition hover:bg-[#f6f7f8] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-[#5e6370]" />
                Create POA&amp;M
              </button>
            </div>
          )}

          {issueFormKind && (
            <form
              onSubmit={handleCreateIssue}
              className="pa-utility-pane-enter space-y-3 rounded-[10px] border border-[#cfd4dc] bg-[#fafbfc] p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#1f2128]">
                  {issueFormKind === "finding" ? "Log finding in context" : "New POA&M item"}
                </span>
                {identity.controlCode && (
                  <span className="font-mono text-[11px] font-semibold text-[#0b5cff]">
                    {identity.controlCode}
                  </span>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">Title</label>
                <input
                  required
                  value={issueTitle}
                  onChange={(e) => setIssueTitle(e.target.value)}
                  placeholder={
                    issueFormKind === "finding"
                      ? "Describe deficiency or test failure…"
                      : "Remediation action title…"
                  }
                  className="w-full rounded-[8px] border border-[#d6dae2] bg-white px-2.5 py-1.5 text-[12.5px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                  Severity
                </label>
                <Select
                  variant="compact"
                  className="w-full"
                  value={issueSeverity}
                  onChange={setIssueSeverity}
                  options={toSelectOptions(FINDING_SEVERITIES)}
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                  {issueFormKind === "finding" ? "Technical details" : "Milestones"}
                </label>
                <textarea
                  rows={2}
                  value={issueDetail}
                  onChange={(e) => setIssueDetail(e.target.value)}
                  placeholder="Optional context…"
                  className="w-full rounded-[8px] border border-[#d6dae2] bg-white px-2.5 py-1.5 text-[12.5px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIssueFormKind(null)}
                  className="h-8 rounded-[7px] border border-[#d6dae2] bg-white px-3 text-[12px] font-medium text-[#4a4f5c] hover:bg-[#f2f3f5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!issueTitle.trim() || savingIssue}
                  className="h-8 rounded-[7px] bg-[#0b5cff] px-3.5 text-[12px] font-semibold text-white hover:bg-[#094ed6] disabled:opacity-50 cursor-pointer"
                >
                  {savingIssue
                    ? "Saving…"
                    : issueFormKind === "finding"
                      ? "Log finding"
                      : "Create POA&M"}
                </button>
              </div>
            </form>
          )}

          {findings.length === 0 && poamItems.length === 0 ? (
            <div className="rounded-[10px] border border-[#e3e5e9] bg-white p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#eef4ff] text-[#0b5cff]">
                <Ticket className="h-5 w-5" />
              </div>
              <div className="mt-3 text-[14.5px] font-semibold text-[#1f2128]">
                Coordinate remediation across teams
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#5e6370]">
                Log assessment findings or create POA&amp;M items directly from this{" "}
                {routeMatch.noun} without losing your place.
              </p>
              {canCreateInProgram && !issueFormKind && (
                <button
                  type="button"
                  onClick={() => setIssueFormKind("finding")}
                  className="mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#0b5cff] bg-white px-3 text-[12px] font-semibold text-[#0b5cff] hover:bg-[#eef4ff] cursor-pointer"
                >
                  Log finding
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {findings.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                    Findings ({findings.length})
                  </div>
                  {findings.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => navigate(`/findings/${encodeURIComponent(f.id)}`)}
                      className="group flex w-full flex-col gap-1.5 rounded-[10px] border border-[#e3e5e9] bg-white p-3 text-left transition hover:border-[#b9d0ff] hover:bg-[#fafcff] cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#1f2128] group-hover:text-[#0b5cff]">
                          {f.title}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#8c92a0] group-hover:text-[#0b5cff]" />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={f.severity} />
                        <StatusBadge label={f.status} />
                        {f.control_code && (
                          <span className="rounded bg-[#f2f3f5] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#4a4f5c]">
                            {f.control_code}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] text-[#6e7380]">
                        <span>{f.owner || "Unassigned"}</span>
                        {f.due_date && <span className="num">Due {f.due_date}</span>}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {poamItems.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                    POA&amp;M items ({poamItems.length})
                  </div>
                  {poamItems.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => navigate(`/poam/${encodeURIComponent(p.id)}`)}
                      className="group flex w-full flex-col gap-1.5 rounded-[10px] border border-[#e3e5e9] bg-white p-3 text-left transition hover:border-[#b9d0ff] hover:bg-[#fafcff] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#0b5cff]">
                          {p.code}
                        </span>
                        <StatusBadge label={p.status} />
                      </div>
                      <div className="text-[13px] font-semibold text-[#1f2128] group-hover:text-[#0b5cff]">
                        {p.title}
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] text-[#6e7380]">
                        <span>{p.owner || "Unassigned"}</span>
                        {p.due_date && <span className="num">Due {p.due_date}</span>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (renderedPane === "tasks") {
      return (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#1f2128]">Tasks</h2>
              <p className="mt-1 text-[12.5px] text-[#5e6370]">
                {openTasks.length === 0
                  ? `No open tasks associated with this ${routeMatch.noun}.`
                  : `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"} in context.`}
              </p>
            </div>
            {!taskFormOpen && (
              <button
                type="button"
                onClick={openNewTaskForm}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[7px] bg-[#0b5cff] px-3 text-[12px] font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New task
              </button>
            )}
          </div>

          {taskFormOpen && (
            <form
              onSubmit={handleCreateTask}
              className="pa-utility-pane-enter space-y-3 rounded-[10px] border border-[#cfd4dc] bg-[#fafbfc] p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#1f2128]">
                  Assign task in context
                </span>
                {identity.code && (
                  <span className="font-mono text-[11px] font-semibold text-[#0b5cff]">
                    {identity.code}
                  </span>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                  Task title
                </label>
                <input
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Verify staging configuration export…"
                  className="w-full rounded-[8px] border border-[#d6dae2] bg-white px-2.5 py-1.5 text-[12.5px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                    Assignee
                  </label>
                  <Select
                    variant="compact"
                    className="w-full"
                    value={taskOwner || actor}
                    onChange={setTaskOwner}
                    options={userOptions}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                    Priority
                  </label>
                  <Select
                    variant="compact"
                    className="w-full"
                    value={taskPriority}
                    onChange={setTaskPriority}
                    options={["Critical", "High", "Medium", "Low"].map((v) => ({
                      value: v,
                      label: v,
                    }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                    Kind
                  </label>
                  <Select
                    variant="compact"
                    className="w-full"
                    value={taskKind}
                    onChange={setTaskKind}
                    options={[
                      "Task",
                      "Remediation",
                      "Evidence Review",
                      "Evidence Revision",
                      "Assessment",
                      "ConMon Check",
                      "STIG",
                    ].map((v) => ({ value: v, label: v }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                    Due date
                  </label>
                  <DatePicker value={taskDue} onChange={setTaskDue} ariaLabel="Task due date" />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium text-[#4a4f5c]">
                  Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder="Instructions or acceptance criteria…"
                  className="w-full rounded-[8px] border border-[#d6dae2] bg-white px-2.5 py-1.5 text-[12.5px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTaskFormOpen(false)}
                  className="h-8 rounded-[7px] border border-[#d6dae2] bg-white px-3 text-[12px] font-medium text-[#4a4f5c] hover:bg-[#f2f3f5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!taskTitle.trim() || savingTask}
                  className="h-8 rounded-[7px] bg-[#0b5cff] px-3.5 text-[12px] font-semibold text-white hover:bg-[#094ed6] disabled:opacity-50 cursor-pointer"
                >
                  {savingTask ? "Saving…" : "Create task"}
                </button>
              </div>
            </form>
          )}

          {tasks.length > 0 && tasks.length !== openTasks.length && (
            <div className="inline-flex rounded-lg border border-[#e3e5e9] bg-[#f6f7f9] p-0.5 text-[11.5px]">
              <button
                type="button"
                onClick={() => setTaskFilter("open")}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                  taskFilter === "open" ? "bg-white text-[#1f2128] shadow-xs" : "text-[#6e7380]"
                }`}
              >
                Open ({openTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setTaskFilter("all")}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                  taskFilter === "all" ? "bg-white text-[#1f2128] shadow-xs" : "text-[#6e7380]"
                }`}
              >
                All ({tasks.length})
              </button>
            </div>
          )}

          {filteredTasks.length === 0 ? (
            <div className="rounded-[10px] border border-[#e3e5e9] bg-white p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#eef4ff] text-[#0b5cff]">
                <Flag className="h-4 w-4" />
              </div>
              <div className="mt-3 text-[14.5px] font-semibold text-[#1f2128]">
                {tasks.length > 0 ? "All tasks completed" : "No tasks yet"}
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#5e6370]">
                {tasks.length > 0
                  ? "Switch to All to review completed items, or assign a new follow-up task."
                  : `Assign action items, owners, and due dates directly from this ${routeMatch.noun}.`}
              </p>
              {!taskFormOpen && (
                <button
                  type="button"
                  onClick={openNewTaskForm}
                  className="mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[#0b5cff] bg-white px-3 text-[12px] font-semibold text-[#0b5cff] hover:bg-[#eef4ff] cursor-pointer"
                >
                  Create task
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTasks.map((t) => {
                const isDone = t.status === "Completed" || t.status === "Done";
                const overdue = isPastDue(t.due_date, isDone);
                const isInheritedSource =
                  t.source_type && t.source_type.toLowerCase() !== routeMatch.kind.toLowerCase();

                return (
                  <div
                    key={t.id}
                    className={`rounded-[10px] border p-3 transition ${
                      isDone
                        ? "border-[#ebedf0] bg-[#fafbfc] opacity-75"
                        : "border-[#e3e5e9] bg-white hover:border-[#cfd4dc]"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isDone}
                        aria-label={`Mark "${t.title}" ${isDone ? "open" : "completed"}`}
                        onClick={() => void handleToggleTaskDone(t)}
                        className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                          isDone
                            ? "border-[#0b5cff] bg-[#0b5cff] text-white"
                            : "border-[#b8bfcc] bg-white hover:border-[#0b5cff]"
                        }`}
                      >
                        {isDone && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/tasks/${encodeURIComponent(t.id)}`)}
                            className={`text-left text-[13px] font-semibold transition hover:text-[#0b5cff] cursor-pointer ${
                              isDone ? "line-through text-[#6e7380]" : "text-[#1f2128]"
                            }`}
                          >
                            {t.title}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge label={t.status} />
                          <StatusBadge label={t.priority} />
                          {isInheritedSource && t.source_id && (
                            <span className="rounded bg-[#f2f3f5] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#4a4f5c]">
                              via {t.source_id.toUpperCase()}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e7380]">
                          <span className="truncate">{t.owner || "Unassigned"}</span>
                          {t.due_date && (
                            <span
                              className={`num inline-flex items-center gap-1 font-medium ${
                                overdue ? "text-[#c92a2a]" : "text-[#6e7380]"
                              }`}
                            >
                              <Clock className="h-3 w-3" />
                              {overdue ? `Overdue · ${t.due_date}` : `Due ${t.due_date}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    // ---------- Pane 4: Activity History ----------
    return (
      <div className="space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#1f2128]">
              Activity history
            </h2>
            <span className="num rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11px] font-semibold text-[#4a4f5c]">
              {auditEvents.length} {auditEvents.length === 1 ? "event" : "events"}
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-[#5e6370]">
            Chronological audit trail of status transitions, field edits, notes, and task updates.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-[#e3e5e9] bg-[#f6f7f9] p-0.5 text-[11px]">
          {(
            [
              { key: "all", label: "All" },
              { key: "updates", label: "Changes" },
              { key: "notes", label: "Notes" },
              { key: "tasks", label: "Tasks" },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setActivityFilter(f.key)}
              className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                activityFilter === f.key
                  ? "bg-white text-[#1f2128] shadow-xs"
                  : "text-[#6e7380] hover:text-[#1f2128]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredEvents.length === 0 ? (
          <div className="rounded-[10px] border border-[#e3e5e9] bg-white p-5">
            <div className="text-[14px] font-semibold text-[#1f2128]">No activity recorded</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#5e6370]">
              {activityFilter === "all"
                ? `Updates, reviews, notes, and tasks for this ${routeMatch.noun} will appear here.`
                : "No events match the selected filter."}
            </p>
          </div>
        ) : (
          <ol className="relative ml-2.5 space-y-4 border-l border-[#e3e5e9] pl-4">
            {filteredEvents.map((ev) => {
              const isNote = ev.action.startsWith("comment.");
              const isTask = ev.action.startsWith("task.");
              const isApproval =
                ev.action.includes("approve") ||
                ev.action.includes("review") ||
                ev.action.includes("sign") ||
                ev.action.includes("publish");

              const dotTone = isApproval
                ? "bg-[#e6f7ef] text-[#0b9163] ring-white"
                : isNote
                  ? "bg-[#eef4ff] text-[#0b5cff] ring-white"
                  : isTask
                    ? "bg-[#fff4e5] text-[#c87600] ring-white"
                    : "bg-[#f2f3f5] text-[#4a4f5c] ring-white";

              return (
                <li key={ev.id} className="relative">
                  <span
                    className={`absolute -left-[25px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ${dotTone}`}
                  >
                    {isApproval ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : isNote ? (
                      <MessageSquare className="h-2.5 w-2.5" />
                    ) : isTask ? (
                      <Flag className="h-2.5 w-2.5" />
                    ) : (
                      <ShieldAlert className="h-2.5 w-2.5" />
                    )}
                  </span>

                  <div className="space-y-1">
                    <p className="text-[12.5px] font-medium leading-snug text-[#1f2128]">
                      {ev.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6e7380]">
                      <span className="font-semibold text-[#373b47]">{ev.actor}</span>
                      <span>·</span>
                      <span className="rounded bg-[#f2f3f5] px-1.5 py-0.2 font-mono text-[10px] text-[#4a4f5c]">
                        {ev.action}
                      </span>
                      <span>·</span>
                      <span className="num text-[#8c92a0]">{formatTimestamp(ev.created_at)}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Mobile backdrop (< md): smooth fade in & out */}
      <div
        aria-hidden="true"
        onMouseDown={() => {
          if (isOpen) setPane(null);
        }}
        className={`fixed inset-0 top-[60px] right-[48px] z-20 bg-[#1f2128]/20 backdrop-blur-[1px] transition-opacity duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:hidden ${
          isOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* Docked utility pane: animated width on >= md, GPU slide-over underneath rail on < md */}
      <aside
        aria-label="Record utility panel"
        aria-hidden={!isOpen}
        inert={!isOpen}
        data-record-utility-pane={activePane ?? "closed"}
        className={`fixed top-[60px] bottom-0 right-[48px] z-30 flex w-[min(380px,calc(100vw-48px))] flex-col bg-white shadow-xl transition-[width,transform,opacity,border-color] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:static md:z-10 md:h-full md:shrink-0 md:translate-x-0 md:overflow-hidden md:opacity-100 md:shadow-none ${
          isOpen
            ? "pointer-events-auto translate-x-0 border-l border-[#e3e5e9] opacity-100 md:w-[360px] xl:w-[384px]"
            : "pointer-events-none translate-x-full border-l border-[#e3e5e9] opacity-0 md:w-0 md:border-l-0 md:border-transparent xl:w-0"
        }`}
      >
        <div
          className={`flex h-full w-full min-h-0 shrink-0 flex-col overflow-y-auto px-5 py-5 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:w-[360px] xl:w-[384px] ${
            isOpen ? "translate-x-0 opacity-100" : "md:translate-x-3 md:opacity-0"
          }`}
        >
          <div key={renderedPane} className="pa-utility-pane-enter">
            {renderPaneContent()}
          </div>
        </div>
      </aside>

      {/* Persistent right-hand Drata icon rail */}
      <aside
        aria-label="Record utilities bar"
        data-record-utilities-rail="true"
        className="pa-utility-rail-enter z-40 flex w-[48px] shrink-0 select-none flex-col items-center border-l border-[#e3e5e9] bg-white py-2.5"
      >
        <button
          type="button"
          onClick={() => setPane(isOpen ? null : lastPane)}
          aria-label={isOpen ? "Collapse utilities panel" : "Expand utilities panel"}
          title={isOpen ? "Collapse utilities panel" : "Open record utilities"}
          className="flex h-[32px] w-[32px] items-center justify-center rounded-[8px] transition-colors duration-150 hover:bg-[#eef4ff] active:scale-95 cursor-pointer"
        >
          <ChevronsLeft
            className={`h-[17px] w-[17px] transition-[transform,color] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              isOpen ? "rotate-180 text-[#0b5cff]" : "rotate-0 text-[#4a4f5c] hover:text-[#0b5cff]"
            }`}
          />
        </button>

        <div className="my-2 w-6 border-t border-[#ebedf0]" />

        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Record tools"
          className="relative flex w-full flex-col items-center gap-[4px]"
        >
          {/* Sliding 3px left-edge blue indicator (exact 44px = 40px slot + 4px gap stride) */}
          <span
            aria-hidden="true"
            style={{
              transform: `translateY(${indicatorIdx * 44}px) scaleY(${isOpen ? 1 : 0.35})`,
              opacity: isOpen ? 1 : 0,
            }}
            className="pointer-events-none absolute left-0 top-[4px] h-[32px] w-[3px] origin-center rounded-r-full bg-[#0b5cff] transition-[transform,opacity] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          />

          {railItems.map((item) => {
            const isSelected = activePane === item.key;
            const Icon = item.icon;
            return (
              <div
                key={item.key}
                className="relative flex h-[40px] w-full items-center justify-center"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={item.label}
                  title={item.badge !== undefined ? `${item.label} (${item.badge})` : item.label}
                  onClick={() => setPane(isSelected ? null : item.key)}
                  className={`relative flex h-[36px] w-[36px] items-center justify-center rounded-[8px] transition-all duration-150 active:scale-95 cursor-pointer ${
                    isSelected
                      ? "bg-[#eef4ff] text-[#0b5cff] ring-1 ring-[#c6daff]"
                      : "text-[#4a4f5c] hover:bg-[#f2f3f5] hover:text-[#1f2128]"
                  }`}
                >
                  <Icon className="h-[17px] w-[17px]" strokeWidth={1.85} />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`num pointer-events-none absolute -right-1 -top-1 inline-flex min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-[15px] ring-2 ring-white transition-transform duration-150 ${
                        item.badgeTone === "warning"
                          ? "bg-[#fff3df] text-[#b86200]"
                          : "bg-[#e8efff] text-[#0b5cff]"
                      }`}
                    >
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
