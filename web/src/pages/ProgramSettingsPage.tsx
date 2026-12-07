import { useEffect, useState } from "react";
import { AlertCircle, Archive, Layers, Plus, Shield, Trash2, Users } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type {
  ApplyLayersResp,
  ControlsSummary,
  Program,
  ProgramRole,
  RefProfile,
  SystemRecord,
} from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { EditableProse, EditableSelect, EditableText } from "../components/primitives/Editable";
import { Select } from "../components/primitives/Select";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { RMF_ROLES, SYSTEM_KINDS, formatProfileMeta, toSelectOptions } from "../lib/vocabulary";

export function ProgramSettingsPage() {
  const { activeProgramId, setActiveProgramId, users, actor, navigate, bump, toast, revision } =
    useApp();
  const [prog, setProg] = useState<Program | null>(null);
  const [profiles, setProfiles] = useState<RefProfile[]>([]);
  const [ctlSummary, setCtlSummary] = useState<ControlsSummary | null>(null);
  const [selectedLayers, setSelectedLayers] = useState<string[]>([]);
  const [layerDiff, setLayerDiff] = useState<ApplyLayersResp | null>(null);
  const [applyingLayers, setApplyingLayers] = useState(false);

  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [sysCode, setSysCode] = useState("");
  const [sysName, setSysName] = useState("");
  const [sysKind, setSysKind] = useState<string>(SYSTEM_KINDS[0]);
  const [sysBusy, setSysBusy] = useState(false);
  const [sysToDelete, setSysToDelete] = useState<SystemRecord | null>(null);
  const [sysDeleting, setSysDeleting] = useState(false);

  const [roles, setRoles] = useState<ProgramRole[]>([]);
  const [roleUser, setRoleUser] = useState(users[0]?.name || actor);
  const [roleName, setRoleName] = useState<string>("ISSO");
  const [roleBusy, setRoleBusy] = useState(false);

  const [archiveConfirm, setArchiveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!roleUser && users.length > 0) {
      setRoleUser(users[0].name);
    }
  }, [users, roleUser]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.getProgram(activeProgramId),
      api.listReferenceProfiles(),
      api.getControlsSummary(activeProgramId),
      api.listSystems(activeProgramId),
      api.listProgramRoles(activeProgramId),
    ])
      .then(([p, profs, summary, syss, rls]) => {
        if (cancelled) return;
        setProg(p);
        setProfiles(profs);
        setCtlSummary(summary);
        setSelectedLayers((summary?.baseline_layers || []).map((l) => l.profile_id));
        setLayerDiff(null);
        setSystems(syss);
        setRoles(rls);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load program settings");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  useEffect(() => {
    if (selectedLayers.length === 0 || !activeProgramId) {
      setLayerDiff(null);
      return;
    }
    let cancelled = false;
    void api
      .applyBaselineLayers(activeProgramId, { profile_ids: selectedLayers, dry_run: true })
      .then((res) => {
        if (!cancelled) setLayerDiff(res);
      })
      .catch(() => {
        if (!cancelled) setLayerDiff(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, selectedLayers]);

  const patchProg = async (patch: Partial<Program>, label = "Program setting saved") => {
    if (!prog) return;
    try {
      const updated = await api.updateProgram(prog.id, patch);
      setProg(updated);
      if (patch.code) {
        setActiveProgramId(updated.id, updated.code);
        navigate("/settings", { programCode: updated.code, replace: true });
      }
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  if (loading && !prog) {
    return (
      <div className="space-y-5">
        <h1>Program settings</h1>
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="space-y-3 pt-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (loadError && !prog) {
    return (
      <div className="space-y-4">
        <h1>Program settings</h1>
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load program settings</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!prog) {
    return null;
  }

  return (
    <div className="space-y-5">
      <h1>Program settings</h1>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Partial load warning</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {/* Card 1: Program metadata & FIPS-199 categorization */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Program profile &amp; categorization</CardTitle>
          <CardDescription>
            Core program attributes, acquisition phase, RMF step, and FIPS-199 impact levels.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Program code</div>
              <EditableText
                value={prog.code}
                mono
                ariaLabel="Program code"
                onSave={(next) => patchProg({ code: next }, "Program code updated")}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Program name</div>
              <EditableText
                value={prog.name}
                ariaLabel="Program name"
                displayClassName="font-semibold text-foreground"
                onSave={(next) => patchProg({ name: next }, "Program name updated")}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Host platform</div>
              <EditableText
                value={prog.host}
                ariaLabel="Host platform"
                onSave={(next) => patchProg({ host: next }, "Host platform updated")}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Phase</div>
              <EditableSelect
                ariaLabel="Acquisition phase"
                value={prog.acq_phase}
                onSave={(next) => patchProg({ acq_phase: next }, "Acquisition phase updated")}
                options={["MSA", "TMRR", "EMD", "Production & Deployment", "O&S"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">RMF step</div>
              <EditableSelect
                ariaLabel="RMF step"
                value={prog.rmf_step}
                onSave={(next) => patchProg({ rmf_step: next }, "RMF step updated")}
                options={[
                  "Prepare",
                  "Categorize",
                  "Select",
                  "Implement",
                  "Assess",
                  "Authorize",
                  "Monitor",
                ].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Program owner</div>
              <EditableSelect
                ariaLabel="Program owner"
                value={prog.owner}
                onSave={(next) => patchProg({ owner: next }, "Program owner updated")}
                options={toSelectOptions(
                  Array.from(
                    new Set([...(prog.owner ? [prog.owner] : []), ...users.map((u) => u.name)]),
                  ),
                )}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Program status</div>
              <EditableSelect
                ariaLabel="Program status"
                value={prog.status}
                onSave={(next) => patchProg({ status: next }, "Program status updated")}
                renderValue={(sel) => <StatusBadge label={sel?.label || prog.status} />}
                options={toSelectOptions(["Active", "In Assessment", "Authorized", "Hold", "Archived"])}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Confidentiality</div>
              <EditableSelect
                ariaLabel="Confidentiality"
                value={prog.confidentiality}
                onSave={(next) => patchProg({ confidentiality: next }, "Confidentiality updated")}
                renderValue={(sel) => (
                  <StatusBadge label={sel?.label || prog.confidentiality} tone="info" />
                )}
                options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Integrity</div>
              <EditableSelect
                ariaLabel="Integrity"
                value={prog.integrity}
                onSave={(next) => patchProg({ integrity: next }, "Integrity updated")}
                renderValue={(sel) => (
                  <StatusBadge label={sel?.label || prog.integrity} tone="info" />
                )}
                options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Availability</div>
              <EditableSelect
                ariaLabel="Availability"
                value={prog.availability}
                onSave={(next) => patchProg({ availability: next }, "Availability updated")}
                renderValue={(sel) => (
                  <StatusBadge label={sel?.label || prog.availability} tone="info" />
                )}
                options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">Description</div>
            <EditableProse
              value={prog.description}
              ariaLabel="Program description"
              rows={3}
              onSave={(next) => patchProg({ description: next }, "Description updated")}
            />
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Baseline & Overlays Configuration */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-primary" />
                Baseline &amp; overlays
              </CardTitle>
              <CardDescription className="mt-1">
                {ctlSummary?.in_baseline ?? 0} controls in baseline
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={applyingLayers || selectedLayers.length === 0}
              onClick={async () => {
                setApplyingLayers(true);
                try {
                  const res = await api.applyBaselineLayers(prog.id, {
                    profile_ids: selectedLayers,
                    dry_run: false,
                  });
                  toast(
                    `Applied baseline (+${res.added.length} added, ${res.total_target} total)`,
                  );
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                } finally {
                  setApplyingLayers(false);
                }
              }}
            >
              {applyingLayers ? "Applying…" : "Apply baseline"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {profiles.map((p) => {
              const checked = selectedLayers.includes(p.id);
              const meta = formatProfileMeta(p);
              return (
                <label
                  key={p.id}
                  className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs transition cursor-pointer ${
                    checked
                      ? "border-primary bg-info-soft/60"
                      : "border-border bg-muted/40 hover:border-primary/40"
                  }`}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() =>
                      setSelectedLayers((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                      )
                    }
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{meta.shortName}</div>
                    <div className="mt-0.5 num text-[11px] text-muted-foreground">
                      {p.control_count} controls
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          {layerDiff && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
              <span className="num font-medium text-success">
                +{layerDiff.added.length} to add
              </span>
              <span className="num">· {layerDiff.unchanged_count} unchanged</span>
              <span className="num">· {layerDiff.total_target} total</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Card 3: Systems & Subsystems in Boundary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4 text-primary" />
            Systems &amp; Subsystems in Authorization Boundary ({systems.length})
          </CardTitle>
          <CardDescription>
            Subsystems appear in Requirement allocations and Control component implementation
            matrices.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {systems.length > 0 && (
            <div className="divide-y divide-border rounded-xl border border-border">
              {systems.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/systems/${encodeURIComponent(s.id)}`)}
                    className="flex min-w-0 items-center gap-2 text-left hover:text-primary cursor-pointer"
                  >
                    <span className="rounded bg-info-soft px-1.5 py-0.5 font-mono font-semibold text-primary">
                      {s.code}
                    </span>
                    <span className="font-semibold text-foreground truncate">{s.name}</span>
                    <span className="text-muted-foreground">· {s.kind}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <StatusBadge label={s.status} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete system ${s.code}`}
                      onClick={() => setSysToDelete(s)}
                      className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!sysName.trim()) return;
              setSysBusy(true);
              try {
                const created = await api.createSystem(prog.id, {
                  code: sysCode.trim().toUpperCase() || undefined,
                  name: sysName.trim(),
                  kind: sysKind,
                  owner: actor,
                });
                toast(`Added ${created.code} · ${created.name}`);
                setSysCode("");
                setSysName("");
                bump();
              } catch (err) {
                toast((err as Error).message, "error");
              } finally {
                setSysBusy(false);
              }
            }}
            className="grid gap-2 sm:grid-cols-4 border-t border-border pt-3"
          >
            <Input
              value={sysCode}
              onChange={(e) => setSysCode(e.target.value)}
              placeholder="Code (e.g. SUB-01)"
              className="h-9 font-mono text-xs"
            />
            <Input
              required
              value={sysName}
              onChange={(e) => setSysName(e.target.value)}
              placeholder="System / subsystem name…"
              className="h-9 text-xs sm:col-span-2"
            />
            <div className="flex gap-2">
              <Select
                value={sysKind}
                onChange={setSysKind}
                options={toSelectOptions(SYSTEM_KINDS)}
              />
              <Button type="submit" disabled={sysBusy} className="shrink-0">
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Card 4: RMF Team & Role Assignments */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            RMF Team &amp; Role Assignments ({roles.length})
          </CardTitle>
          <CardDescription>
            Assign AO, ISSM, ISSO, SCA, SSE, and PM authorities for gate sign-offs and SSP
            governance.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {roles.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {roles.map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-1 text-xs"
                >
                  <span className="font-mono font-bold text-primary">{r.rmf_role}</span>
                  <span className="font-medium text-foreground">{r.user_name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${r.user_name} from ${r.rmf_role}`}
                    onClick={async () => {
                      try {
                        await api.removeProgramRole(r.id);
                        toast(`Removed ${r.rmf_role} assignment`);
                        bump();
                      } catch (err) {
                        toast((err as Error).message, "error");
                      }
                    }}
                    className="text-muted-foreground hover:text-danger cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!roleUser) return;
              setRoleBusy(true);
              try {
                await api.assignProgramRole(prog.id, { user_name: roleUser, rmf_role: roleName });
                toast(`Assigned ${roleUser} as ${roleName}`);
                bump();
              } catch (err) {
                toast((err as Error).message, "error");
              } finally {
                setRoleBusy(false);
              }
            }}
            className="grid gap-2 sm:grid-cols-3 border-t border-border pt-3"
          >
            <Select
              value={roleUser}
              onChange={setRoleUser}
              options={users.map((u) => ({
                value: u.name,
                label: `${u.name} (${u.dod_8140_role || u.workspace_role})`,
              }))}
            />
            <Select
              value={roleName}
              onChange={setRoleName}
              options={toSelectOptions(RMF_ROLES)}
            />
            <Button type="submit" disabled={roleBusy}>
              <Plus className="h-3.5 w-3.5" />
              Assign RMF role
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Archive / Delete */}
      <Card className="border-danger/30 bg-danger-soft/40 py-5">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 px-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Archive or remove program</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Archiving hides the program from active registers without deleting historical records.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setArchiveConfirm(true)}>
              <Archive className="h-3.5 w-3.5" />
              {prog.archived ? "Unarchive" : "Archive"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setDeleteConfirm(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete program
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!sysToDelete}
        title={sysToDelete ? `Remove ${sysToDelete.code}?` : "Remove subsystem?"}
        message={
          sysToDelete
            ? `This removes subsystem "${sysToDelete.name}" from the authorization boundary.`
            : ""
        }
        confirmLabel="Remove subsystem"
        tone="danger"
        busy={sysDeleting}
        onCancel={() => setSysToDelete(null)}
        onConfirm={async () => {
          if (!sysToDelete) return;
          setSysDeleting(true);
          try {
            await api.deleteSystem(sysToDelete.id);
            toast(`Removed ${sysToDelete.code}`);
            setSysToDelete(null);
            bump();
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to remove subsystem", "error");
          } finally {
            setSysDeleting(false);
          }
        }}
      />

      <ConfirmDialog
        open={archiveConfirm}
        title={prog.archived ? `Restore ${prog.code}?` : `Archive ${prog.code}?`}
        message={
          prog.archived
            ? "Restoring makes this program active in your workspace and navigation."
            : "Archiving hides this program from active registers without deleting historical records."
        }
        confirmLabel={prog.archived ? "Restore program" : "Archive program"}
        tone="warning"
        onCancel={() => setArchiveConfirm(false)}
        onConfirm={async () => {
          const nextArchived = !prog.archived;
          try {
            await api.updateProgram(prog.id, { archived: nextArchived });
            setArchiveConfirm(false);
            toast(nextArchived ? "Program archived" : "Program restored");
            bump();
            if (nextArchived) {
              navigate("/portfolio", { replace: true });
            }
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to update archive status", "error");
          }
        }}
      />

      <ConfirmDialog
        open={deleteConfirm}
        title={`Delete ${prog.code}?`}
        message={`This permanently deletes ${prog.name} and all cascading child records.`}
        confirmLabel="Delete permanently"
        tone="danger"
        onCancel={() => setDeleteConfirm(false)}
        onConfirm={async () => {
          try {
            await api.deleteProgram(prog.id);
            setDeleteConfirm(false);
            toast(`Deleted ${prog.code}`);
            bump();
            navigate("/portfolio", { replace: true });
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete program", "error");
          }
        }}
      />
    </div>
  );
}
