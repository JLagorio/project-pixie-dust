import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronsLeft,
  Clock,
  Flag,
  Globe,
  History,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  ShieldAlert,
  Ticket,
  Trash2,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { registerEscapeHandler } from "../../lib/escape-stack";
import { matchActiveRecordRoute, type RecordRouteKind } from "../../lib/routes";
import {
  COMMENT_VISIBILITIES,
  FINDING_SEVERITIES,
  TASK_PRIORITIES,
  toSelectOptions,
} from "../../lib/vocabulary";
import type { AuditEvent, Comment, Finding, PoamItem, RecordDetailBundle, Task } from "../../types";
import { DatePicker } from "../primitives/DatePicker";
import { Select } from "../primitives/Select";
import { StatusBadge } from "../primitives/StatusBadge";

export type UtilityPaneKey = "comments" | "tasks" | "issues" | "related" | "activity";

const VALID_PANES: readonly UtilityPaneKey[] = [
  "comments",
  "tasks",
  "issues",
  "related",
  "activity",
];

type CommentVisibility = (typeof COMMENT_VISIBILITIES)[number];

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
      .join("") || "PD"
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
    route,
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

  const routeMatch = useMemo(
    () => matchActiveRecordRoute(route, activeProgramId),
    [route, activeProgramId],
  );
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

  // Backward-compatible redirect: if a link points to ?tab=history or ?tab=activity on a record page,
  // open the Activity pane in the right utilities bar instead.
  const urlTab = searchParams.get("tab");
  useEffect(() => {
    if (!routeMatch || (urlTab !== "history" && urlTab !== "activity")) return;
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
  const [noteVisibility, setNoteVisibility] = useState<CommentVisibility>("Internal");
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

  // ---------- Pane 4: Related records filter ----------
  const [relatedGroupFilter, setRelatedGroupFilter] = useState<string>("all");

  // ---------- Pane 5: Activity History filter ----------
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
    setRelatedGroupFilter("all");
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
      toast(
        noteVisibility === "Assessor"
          ? "Assessor-visible note saved"
          : noteVisibility === "External"
            ? "External note saved"
            : "Internal note saved",
      );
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

  const relatedGroups = (() => {
    const groups: Array<{
      key: string;
      label: string;
      items: Array<{
        id: string;
        code?: string;
        title: string;
        status?: string;
        route: string;
      }>;
    }> = [];
    const kind = routeMatch.kind;

    const adoptions = bundle?.program_extras?.adoptions ?? [];
    if (adoptions.length > 0) {
      groups.push({
        key: "adoptions",
        label: "Adopted reuse",
        items: adoptions.map((a) => ({
          id: a.id,
          code: a.source_code,
          title: a.source_name,
          status: a.delta_status,
          route:
            a.source_kind === "component"
              ? `/components/${encodeURIComponent(a.source_id)}`
              : `/products/${encodeURIComponent(a.source_id)}`,
        })),
      });
    }
    if ((bundle?.systems?.length ?? 0) > 0) {
      const rootOnly = (bundle?.systems ?? []).filter(
        (s) => !(s.parent_system_id || "").trim(),
      );
      const list =
        kind === "system"
          ? (bundle?.systems ?? [])
          : rootOnly.length > 0
            ? rootOnly
            : (bundle?.systems ?? []);
      if (list.length > 0) {
        groups.push({
          key: "systems",
          label: kind === "system" ? "Subsystems" : "Systems",
          items: list.map((s) => ({
            id: s.id,
            code: s.code,
            title: s.name,
            status: s.assessment_status || s.status,
            route: `/systems/${encodeURIComponent(s.id)}`,
          })),
        });
      }
    }
    if (kind !== "assessment" && (bundle?.assessments?.length ?? 0) > 0) {
      groups.push({
        key: "assessments",
        label: "Assessments",
        items: (bundle?.assessments ?? []).map((a) => ({
          id: a.id,
          code: a.kind,
          title: a.title,
          status: a.status,
          route: `/assessments/${encodeURIComponent(a.id)}`,
        })),
      });
    }
    if (kind !== "control" && (bundle?.controls?.length ?? 0) > 0) {
      groups.push({
        key: "controls",
        label: "Controls",
        items: (bundle?.controls ?? []).map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title,
          status: c.implementation_status,
          route: `/controls/${encodeURIComponent(c.code)}`,
        })),
      });
    }
    if (kind !== "requirement" && (bundle?.requirements?.length ?? 0) > 0) {
      groups.push({
        key: "requirements",
        label: "Requirements",
        items: (bundle?.requirements ?? []).map((r) => ({
          id: r.id,
          code: r.code,
          title: r.title,
          status: r.status,
          route: `/requirements/${encodeURIComponent(r.id)}`,
        })),
      });
    }
    if (kind !== "evidence" && (bundle?.evidence?.length ?? 0) > 0) {
      groups.push({
        key: "evidence",
        label: "Evidence",
        items: (bundle?.evidence ?? []).map((e) => ({
          id: e.id,
          code: e.code,
          title: e.title,
          status: e.status,
          route: `/evidence/${encodeURIComponent(e.id)}`,
        })),
      });
    }
    if (kind !== "risk" && (bundle?.risks?.length ?? 0) > 0) {
      groups.push({
        key: "risks",
        label: "Risks",
        items: (bundle?.risks ?? []).map((r) => ({
          id: r.id,
          code: r.severity,
          title: r.title,
          status: r.status,
          route: `/risks/${encodeURIComponent(r.id)}`,
        })),
      });
    }
    if (kind !== "asset" && (bundle?.inventory_assets?.length ?? 0) > 0) {
      groups.push({
        key: "assets",
        label: "Assets",
        items: (bundle?.inventory_assets ?? []).map((a) => ({
          id: a.id,
          code: a.code,
          title: a.name,
          status: a.status,
          route: `/inventory/${encodeURIComponent(a.id)}`,
        })),
      });
    }
    if (kind !== "stig" && (bundle?.stig_rules?.length ?? 0) > 0) {
      groups.push({
        key: "stig",
        label: "STIG checks",
        items: (bundle?.stig_rules ?? []).map((s) => ({
          id: s.id,
          code: s.vuln_id,
          title: s.title,
          status: s.status,
          route: `/stig/${encodeURIComponent(s.id)}`,
        })),
      });
    }
    return groups;
  })();

  const relatedCount = relatedGroups.reduce((acc, g) => acc + g.items.length, 0);

  const railItems: Array<{
    key: UtilityPaneKey;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
    badgeTone?: "neutral" | "warning";
  }> = [
    {
      key: "comments",
      label: "Comments & notes",
      icon: MessageSquare,
      badge: comments.length > 0 ? comments.length : undefined,
    },
    {
      key: "tasks",
      label: "Tasks",
      icon: Flag,
      badge: openTasks.length > 0 ? openTasks.length : undefined,
    },
    {
      key: "issues",
      label: "Issues & POA&M",
      icon: Ticket,
      badge: openIssuesCount > 0 ? openIssuesCount : undefined,
      badgeTone: openIssuesCount > 0 ? "warning" : "neutral",
    },
    {
      key: "related",
      label: "Related",
      icon: Link2,
      badge: relatedCount > 0 ? relatedCount : undefined,
    },
    {
      key: "activity",
      label: "Activity",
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
        <div className="p-5 text-[13px] text-muted-foreground">
          Loading {routeMatch.noun} context…
        </div>
      );
    }

    if (renderedPane === "comments") {
      return (
        <div className="space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
                Comments &amp; notes
              </h2>
              {identity.code && (
                <Badge
                  variant="secondary"
                  className="shrink-0 rounded-full border border-info-border/80 bg-primary-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary"
                >
                  {identity.code}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {noteVisibility === "Internal"
                ? "Workspace team only."
                : noteVisibility === "Assessor"
                  ? "Shared with assessors."
                  : "Visible to external stakeholders."}
            </p>
          </div>

          <form onSubmit={handleSaveNote} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor="record-utility-note-input"
                className="text-[13px] font-semibold text-foreground"
              >
                Note
              </Label>
              <Tabs
                value={noteVisibility}
                onValueChange={(v) => setNoteVisibility(v as CommentVisibility)}
              >
                <TabsList className="h-7 rounded-lg bg-muted p-0.5">
                  {COMMENT_VISIBILITIES.map((vis) => (
                    <TabsTrigger
                      key={vis}
                      value={vis}
                      className="h-6 rounded-md px-2 text-[11px] font-medium"
                    >
                      {vis}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>

            <Textarea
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
              className="resize-y rounded-lg border-input bg-background px-3 py-2.5 text-[13px] leading-relaxed text-foreground md:text-[13px]"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="num text-xs text-muted-foreground">
                {noteBody.length}/{NOTE_MAX_CHARS}
              </span>
              <span className="text-[11px] text-muted-foreground">⌘+Enter to save</span>
            </div>

            <div>
              <Button
                type="submit"
                size="sm"
                disabled={!noteBody.trim() || savingNote}
                className="h-8 px-4 text-[13px] font-medium"
              >
                {savingNote ? "Saving…" : "Save"}
              </Button>
            </div>
          </form>

          {comments.length === 0 ? (
            <div className="rounded-[10px] border border-border bg-card p-5">
              <div className="text-[14.5px] font-semibold text-foreground">No notes yet</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                Add notes to track feedback, questions, or important details for this{" "}
                {routeMatch.noun}.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Saved notes ({comments.length})
              </div>
              {comments.map((c) => (
                <div
                  key={c.id}
                  className="group rounded-lg border border-border bg-card p-3.5 transition hover:border-input"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar size="sm" className="h-6 w-6">
                        <AvatarFallback className="bg-primary-soft text-[10.5px] font-bold text-primary">
                          {initialsOf(c.author)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-semibold text-foreground">
                            {c.author}
                          </span>
                          {c.visibility === "Assessor" && (
                            <Badge
                              variant="secondary"
                              className="inline-flex items-center gap-1 bg-info-soft px-2 py-0.5 text-[10px] font-semibold text-info"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              Assessor
                            </Badge>
                          )}
                          {c.visibility === "External" && (
                            <Badge
                              variant="secondary"
                              className="inline-flex items-center gap-1 bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning"
                            >
                              <Globe className="h-2.5 w-2.5" />
                              External
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          {c.author_role && <span className="truncate">{c.author_role}</span>}
                          {c.author_role && <span>·</span>}
                          <span className="num shrink-0">{formatTimestamp(c.created_at)}</span>
                        </div>
                      </div>
                    </div>

                    {c.author === actor && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => void handleDeleteNote(c.id)}
                        aria-label="Delete note"
                        title="Delete note"
                        className="rounded-md text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-danger-soft hover:text-danger focus:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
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
              <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
                Issues &amp; POA&amp;M
              </h2>
              {identity.code && (
                <Badge
                  variant="secondary"
                  className="shrink-0 rounded-full border border-info-border/80 bg-primary-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary"
                >
                  {identity.code}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {openIssuesCount === 0
                ? "No open issues."
                : `${openFindings.length} open finding${openFindings.length === 1 ? "" : "s"} · ${openPoams.length} active POA&M`}
            </p>
          </div>

          {canCreateInProgram && !issueFormKind && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIssueSeverity("High");
                  setIssueFormKind("finding");
                }}
                className="h-8 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5 text-primary" />
                Log finding
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIssueSeverity("Moderate");
                  setIssueFormKind("poam");
                }}
                className="h-8 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                Create POA&amp;M
              </Button>
            </div>
          )}

          {issueFormKind && (
            <form
              onSubmit={handleCreateIssue}
              className="pa-utility-pane-enter space-y-3 rounded-lg border border-border bg-card p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-foreground">
                  {issueFormKind === "finding" ? "Log finding in context" : "New POA&M item"}
                </span>
                {identity.controlCode && (
                  <span className="font-mono text-[11px] font-semibold text-primary">
                    {identity.controlCode}
                  </span>
                )}
              </div>

              <div>
                <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                  Title
                </Label>
                <Input
                  required
                  value={issueTitle}
                  onChange={(e) => setIssueTitle(e.target.value)}
                  placeholder={
                    issueFormKind === "finding"
                      ? "Describe deficiency or test failure…"
                      : "Remediation action title…"
                  }
                  className="h-8 rounded-lg border-input bg-background px-2.5 text-[12.5px] md:text-[12.5px]"
                />
              </div>

              <div>
                <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                  Severity
                </Label>
                <Select
                  variant="compact"
                  className="w-full"
                  value={issueSeverity}
                  onChange={setIssueSeverity}
                  options={toSelectOptions(FINDING_SEVERITIES)}
                />
              </div>

              <div>
                <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                  {issueFormKind === "finding" ? "Technical details" : "Milestones"}
                </Label>
                <Textarea
                  rows={2}
                  value={issueDetail}
                  onChange={(e) => setIssueDetail(e.target.value)}
                  placeholder="Optional context…"
                  className="rounded-lg border-input bg-background px-2.5 py-1.5 text-[12.5px] md:text-[12.5px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIssueFormKind(null)}
                  className="h-8 rounded-lg text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!issueTitle.trim() || savingIssue}
                  className="h-8 rounded-lg text-xs font-semibold"
                >
                  {savingIssue
                    ? "Saving…"
                    : issueFormKind === "finding"
                      ? "Log finding"
                      : "Create POA&M"}
                </Button>
              </div>
            </form>
          )}

          {findings.length === 0 && poamItems.length === 0 ? (
            <div className="rounded-[10px] border border-border bg-card p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Ticket className="h-5 w-5" />
              </div>
              <div className="mt-3 text-[14.5px] font-semibold text-foreground">
                Coordinate remediation across teams
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                Log assessment findings or create POA&amp;M items directly from this{" "}
                {routeMatch.noun} without losing your place.
              </p>
              {canCreateInProgram && !issueFormKind && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIssueFormKind("finding")}
                  className="mt-3.5 h-8 rounded-lg border-primary text-xs font-semibold text-primary hover:bg-primary-soft hover:text-primary"
                >
                  Log finding
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {findings.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    Findings ({findings.length})
                  </div>
                  {findings.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => navigate(`/findings/${encodeURIComponent(f.id)}`)}
                      className="group flex w-full flex-col gap-1.5 rounded-[10px] border border-border bg-card p-3 text-left transition hover:border-info-border hover:bg-primary-soft/30 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[13px] font-semibold text-foreground group-hover:text-primary">
                          {f.title}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={f.severity} />
                        <StatusBadge label={f.status} />
                        {f.control_code && (
                          <Badge
                            variant="secondary"
                            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground"
                          >
                            {f.control_code}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
                        <span>{f.owner || "Unassigned"}</span>
                        {f.due_date && <span className="num">Due {f.due_date}</span>}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {poamItems.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    POA&amp;M items ({poamItems.length})
                  </div>
                  {poamItems.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => navigate(`/poam/${encodeURIComponent(p.id)}`)}
                      className="group flex w-full flex-col gap-1.5 rounded-[10px] border border-border bg-card p-3 text-left transition hover:border-info-border hover:bg-primary-soft/30 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-primary">
                          {p.code}
                        </span>
                        <StatusBadge label={p.status} />
                      </div>
                      <div className="text-[13px] font-semibold text-foreground group-hover:text-primary">
                        {p.title}
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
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
              <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">Tasks</h2>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                {openTasks.length === 0
                  ? `No open tasks associated with this ${routeMatch.noun}.`
                  : `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"} in context.`}
              </p>
            </div>
            {!taskFormOpen && (
              <Button
                type="button"
                size="sm"
                onClick={openNewTaskForm}
                className="h-8 shrink-0 rounded-lg text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                New task
              </Button>
            )}
          </div>

          {taskFormOpen && (
            <form
              onSubmit={handleCreateTask}
              className="pa-utility-pane-enter space-y-3 rounded-lg border border-border bg-card p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-foreground">
                  Assign task in context
                </span>
                {identity.code && (
                  <span className="font-mono text-[11px] font-semibold text-primary">
                    {identity.code}
                  </span>
                )}
              </div>

              <div>
                <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                  Task title
                </Label>
                <Input
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Verify staging configuration export…"
                  className="h-8 rounded-lg border-input bg-background px-2.5 text-[12.5px] md:text-[12.5px]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                    Assignee
                  </Label>
                  <Select
                    variant="compact"
                    className="w-full"
                    value={taskOwner || actor}
                    onChange={setTaskOwner}
                    options={userOptions}
                  />
                </div>
                <div>
                  <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                    Priority
                  </Label>
                  <Select
                    variant="compact"
                    className="w-full"
                    value={taskPriority}
                    onChange={setTaskPriority}
                    options={toSelectOptions(TASK_PRIORITIES)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                    Kind
                  </Label>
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
                  <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                    Due date
                  </Label>
                  <DatePicker value={taskDue} onChange={setTaskDue} ariaLabel="Task due date" />
                </div>
              </div>

              <div>
                <Label className="mb-1 block text-[11.5px] font-medium text-muted-foreground">
                  Notes (optional)
                </Label>
                <Textarea
                  rows={2}
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder="Instructions or acceptance criteria…"
                  className="rounded-lg border-input bg-background px-2.5 py-1.5 text-[12.5px] md:text-[12.5px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTaskFormOpen(false)}
                  className="h-8 rounded-lg text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!taskTitle.trim() || savingTask}
                  className="h-8 rounded-lg text-xs font-semibold"
                >
                  {savingTask ? "Saving…" : "Create task"}
                </Button>
              </div>
            </form>
          )}

          {tasks.length > 0 && tasks.length !== openTasks.length && (
            <Tabs value={taskFilter} onValueChange={(v) => setTaskFilter(v as "open" | "all")}>
              <TabsList className="h-8 rounded-lg bg-muted p-0.5">
                <TabsTrigger value="open" className="h-7 rounded-md px-2.5 text-[11.5px]">
                  Open ({openTasks.length})
                </TabsTrigger>
                <TabsTrigger value="all" className="h-7 rounded-md px-2.5 text-[11.5px]">
                  All ({tasks.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}

          {filteredTasks.length === 0 ? (
            <div className="rounded-[10px] border border-border bg-card p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Flag className="h-4 w-4" />
              </div>
              <div className="mt-3 text-[14.5px] font-semibold text-foreground">
                {tasks.length > 0 ? "All tasks completed" : "No tasks yet"}
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                {tasks.length > 0
                  ? "Switch to All to review completed items, or assign a new follow-up task."
                  : `Assign action items, owners, and due dates directly from this ${routeMatch.noun}.`}
              </p>
              {!taskFormOpen && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openNewTaskForm}
                  className="mt-3.5 h-8 rounded-lg border-primary text-xs font-semibold text-primary hover:bg-primary-soft hover:text-primary"
                >
                  Create task
                </Button>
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
                    className={cn(
                      "rounded-lg border p-3 transition",
                      isDone
                        ? "border-border bg-card opacity-75"
                        : "border-border bg-card hover:border-input",
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <Checkbox
                        checked={isDone}
                        aria-label={`Mark "${t.title}" ${isDone ? "open" : "completed"}`}
                        onCheckedChange={() => void handleToggleTaskDone(t)}
                        className="mt-0.5"
                      />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/tasks/${encodeURIComponent(t.id)}`)}
                            className={cn(
                              "text-left text-[13px] font-semibold transition hover:text-primary cursor-pointer",
                              isDone ? "line-through text-muted-foreground" : "text-foreground",
                            )}
                          >
                            {t.title}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge label={t.status} />
                          <StatusBadge label={t.priority} />
                          {isInheritedSource && t.source_id && (
                            <Badge
                              variant="secondary"
                              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground"
                            >
                              via {t.source_id.toUpperCase()}
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                          <span className="truncate">{t.owner || "Unassigned"}</span>
                          {t.due_date && (
                            <span
                              className={cn(
                                "num inline-flex items-center gap-1 font-medium",
                                overdue ? "text-danger" : "text-muted-foreground",
                              )}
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

    if (renderedPane === "related") {
      const visibleGroups =
        relatedGroupFilter === "all"
          ? relatedGroups
          : relatedGroups.filter((g) => g.key === relatedGroupFilter);
      const programWorkspaces =
        routeMatch.kind === "program"
          ? [
              { label: "SCTM workbook", route: "/sctm" },
              { label: "Security plan (SSP)", route: "/ssp" },
              { label: "Authorization", route: "/authorization" },
              { label: "Lifecycle gates", route: "/lifecycle" },
              { label: "Reuse & inheritance", route: "/reuse" },
            ]
          : [];

      return (
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
                Related
              </h2>
              {identity.code && (
                <Badge
                  variant="secondary"
                  className="shrink-0 rounded-full border border-info-border/80 bg-primary-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary"
                >
                  {identity.code}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {relatedCount === 0
                ? `Linked systems, assessments, and assurance items for this ${routeMatch.noun}.`
                : `${relatedCount} linked item${relatedCount === 1 ? "" : "s"} across ${relatedGroups.length} ${relatedGroups.length === 1 ? "category" : "categories"}.`}
            </p>
          </div>

          {programWorkspaces.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Program workspaces
              </div>
              <div className="flex flex-wrap gap-1.5">
                {programWorkspaces.map((ws) => (
                  <button
                    key={ws.route}
                    type="button"
                    onClick={() => navigate(ws.route)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium text-foreground transition hover:border-info-border hover:bg-primary-soft/50 hover:text-primary"
                  >
                    <span>{ws.label}</span>
                    <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {relatedGroups.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setRelatedGroupFilter("all")}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                  relatedGroupFilter === "all"
                    ? "border-info-border bg-primary-soft font-semibold text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                All ({relatedCount})
              </button>
              {relatedGroups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setRelatedGroupFilter(g.key)}
                  className={cn(
                    "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                    relatedGroupFilter === g.key
                      ? "border-info-border bg-primary-soft font-semibold text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {g.label} ({g.items.length})
                </button>
              ))}
            </div>
          )}

          {visibleGroups.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-5">
              <div className="text-sm font-semibold text-foreground">No related records yet</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                Linked subsystems, requirements, evidence, assessments, and risks for this{" "}
                {routeMatch.noun} will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleGroups.map((group) => (
                <div key={group.key} className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    <span>{group.label}</span>
                    <span className="num">{group.items.length}</span>
                  </div>
                  <div className="space-y-1.5">
                    {group.items.slice(0, 12).map((item) => (
                      <button
                        key={`${group.key}-${item.id}`}
                        type="button"
                        onClick={() => navigate(item.route)}
                        className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition hover:border-info-border hover:bg-primary-soft/30"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5">
                            {item.code && (
                              <span className="shrink-0 rounded-full border border-info-border/70 bg-primary-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-primary">
                                {item.code}
                              </span>
                            )}
                            <span className="truncate text-[12.5px] font-semibold text-foreground group-hover:text-primary">
                              {item.title}
                            </span>
                          </div>
                          {item.status && (
                            <div>
                              <StatusBadge label={item.status} />
                            </div>
                          )}
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
                      </button>
                    ))}
                    {group.items.length > 12 && (
                      <div className="px-1 text-[11px] text-muted-foreground">
                        Showing top 12 of {group.items.length} items.
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // ---------- Pane 5: Activity History ----------
    return (
      <div className="space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">
              Activity history
            </h2>
            <Badge
              variant="secondary"
              className="num bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
            >
              {auditEvents.length} {auditEvents.length === 1 ? "event" : "events"}
            </Badge>
          </div>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            Chronological audit trail of status transitions, field edits, notes, and task updates.
          </p>
        </div>

        <Tabs
          value={activityFilter}
          onValueChange={(v) => setActivityFilter(v as "all" | "updates" | "notes" | "tasks")}
        >
          <TabsList className="h-8 rounded-lg bg-muted p-0.5">
            {(
              [
                { key: "all", label: "All" },
                { key: "updates", label: "Changes" },
                { key: "notes", label: "Notes" },
                { key: "tasks", label: "Tasks" },
              ] as const
            ).map((f) => (
              <TabsTrigger
                key={f.key}
                value={f.key}
                className="h-7 rounded-md px-2.5 text-[11px] font-medium"
              >
                {f.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {filteredEvents.length === 0 ? (
          <div className="rounded-[10px] border border-border bg-card p-5">
            <div className="text-sm font-semibold text-foreground">No activity recorded</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              {activityFilter === "all"
                ? `Updates, reviews, notes, and tasks for this ${routeMatch.noun} will appear here.`
                : "No events match the selected filter."}
            </p>
          </div>
        ) : (
          <ol className="relative ml-2.5 space-y-4 border-l border-border pl-4">
            {filteredEvents.map((ev) => {
              const isNote = ev.action.startsWith("comment.");
              const isTask = ev.action.startsWith("task.");
              const isApproval =
                ev.action.includes("approve") ||
                ev.action.includes("review") ||
                ev.action.includes("sign") ||
                ev.action.includes("publish");

              const dotTone = isApproval
                ? "bg-success-soft text-success ring-background"
                : isNote
                  ? "bg-primary-soft text-primary ring-background"
                  : isTask
                    ? "bg-warning-soft text-warning ring-background"
                    : "bg-muted text-muted-foreground ring-background";

              return (
                <li key={ev.id} className="relative">
                  <span
                    className={cn(
                      "absolute -left-[25px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-4",
                      dotTone,
                    )}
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
                    <p className="text-[12.5px] font-medium leading-snug text-foreground">
                      {ev.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">{ev.actor}</span>
                      <span>·</span>
                      <span className="rounded bg-muted px-1.5 py-0.2 font-mono text-[10px] text-muted-foreground">
                        {ev.action}
                      </span>
                      <span>·</span>
                      <span className="num text-muted-foreground">
                        {formatTimestamp(ev.created_at)}
                      </span>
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
        className={cn(
          "fixed inset-0 top-[60px] right-[48px] z-20 bg-foreground/20 backdrop-blur-[1px] transition-opacity duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:hidden",
          isOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      {/* Docked utility pane: animated width on >= md, GPU slide-over underneath rail on < md */}
      <aside
        aria-label="Record utility panel"
        aria-hidden={!isOpen}
        inert={!isOpen}
        data-record-utility-pane={activePane ?? "closed"}
        className={cn(
          "fixed top-[60px] bottom-0 right-[48px] z-30 flex w-[min(380px,calc(100vw-48px))] flex-col bg-background shadow-xl transition-[width,transform,opacity,border-color] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:static md:z-10 md:h-full md:shrink-0 md:translate-x-0 md:overflow-hidden md:opacity-100 md:shadow-none",
          isOpen
            ? "pointer-events-auto translate-x-0 border-l border-border opacity-100 md:w-[360px] xl:w-[384px]"
            : "pointer-events-none translate-x-full border-l border-border opacity-0 md:w-0 md:border-l-0 md:border-transparent xl:w-0",
        )}
      >
        <ScrollArea
          className={cn(
            "h-full w-full min-h-0 shrink-0 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:w-[360px] xl:w-[384px]",
            isOpen ? "translate-x-0 opacity-100" : "md:translate-x-3 md:opacity-0",
          )}
        >
          <div key={renderedPane} className="pa-utility-pane-enter px-5 py-5">
            {renderPaneContent()}
          </div>
        </ScrollArea>
      </aside>

      {/* Persistent right-hand utility icon rail */}
      <aside
        aria-label="Record utilities bar"
        data-record-utilities-rail="true"
        className="pa-utility-rail-enter z-40 flex w-[48px] shrink-0 select-none flex-col items-center border-l border-border bg-background py-2.5"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setPane(isOpen ? null : lastPane)}
          aria-label={isOpen ? "Collapse utilities panel" : "Expand utilities panel"}
          title={isOpen ? "Collapse utilities panel" : "Open record utilities"}
          className="h-8 w-8 rounded-lg hover:bg-primary-soft active:scale-95"
        >
          <ChevronsLeft
            className={cn(
              "h-[17px] w-[17px] transition-[transform,color] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              isOpen ? "rotate-180 text-primary" : "rotate-0 text-muted-foreground hover:text-primary",
            )}
          />
        </Button>

        <div className="my-2 w-6 border-t border-border" />

        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Record tools"
          className="relative flex w-full flex-col items-center gap-[4px]"
        >
          {/* Sliding 3px left-edge primary indicator (exact 44px = 40px slot + 4px gap stride) */}
          <span
            aria-hidden="true"
            style={{
              transform: `translateY(${indicatorIdx * 44}px) scaleY(${isOpen ? 1 : 0.35})`,
              opacity: isOpen ? 1 : 0,
            }}
            className="pointer-events-none absolute top-[4px] left-0 h-[32px] w-[3px] origin-center rounded-r-full bg-primary transition-[transform,opacity] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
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
                  className={cn(
                    "relative flex h-[36px] w-[36px] items-center justify-center rounded-lg transition-all duration-150 active:scale-95 cursor-pointer",
                    isSelected
                      ? "bg-primary-soft text-primary ring-1 ring-info-border"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon className="h-[17px] w-[17px]" strokeWidth={1.85} />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={cn(
                        "num pointer-events-none absolute -top-1 -right-1 inline-flex min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-[15px] ring-2 ring-background transition-transform duration-150",
                        item.badgeTone === "warning"
                          ? "bg-warning-soft text-warning"
                          : "bg-primary-soft text-primary",
                      )}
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
