import { useEffect, useState } from "react";
import { Archive, Layers, Plus, Shield, Trash2, Users } from "lucide-react";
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
import { formatProfileMeta, toSelectOptions } from "../lib/vocabulary";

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
  const [sysKind, setSysKind] = useState("Subsystem");
  const [sysBusy, setSysBusy] = useState(false);

  const [roles, setRoles] = useState<ProgramRole[]>([]);
  const [roleUser, setRoleUser] = useState(users[0]?.name || actor);
  const [roleName, setRoleName] = useState("ISSO");
  const [roleBusy, setRoleBusy] = useState(false);

  const [archiveConfirm, setArchiveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  useEffect(() => {
    void Promise.all([
      api.getProgram(activeProgramId),
      api.listReferenceProfiles().catch(() => [] as RefProfile[]),
      api.getControlsSummary(activeProgramId).catch(() => null),
      api.listSystems(activeProgramId).catch(() => [] as SystemRecord[]),
      api.listProgramRoles(activeProgramId).catch(() => [] as ProgramRole[]),
    ]).then(([p, profs, summary, syss, rls]) => {
      setProg(p);
      setProfiles(profs);
      setCtlSummary(summary);
      setSelectedLayers((summary?.baseline_layers || []).map((l) => l.profile_id));
      setLayerDiff(null);
      setSystems(syss);
      setRoles(rls);
    });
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

  if (!prog) {
    return <div className="py-12 text-sm text-slate-500">Loading program settings…</div>;
  }

  return (
    <div className="space-y-5">
      <h1>Program settings</h1>

      <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Program code</div>
            <EditableText
              value={prog.code}
              mono
              ariaLabel="Program code"
              onSave={(next) => patchProg({ code: next }, "Program code updated")}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Program name</div>
            <EditableText
              value={prog.name}
              ariaLabel="Program name"
              displayClassName="font-semibold text-slate-900"
              onSave={(next) => patchProg({ name: next }, "Program name updated")}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Host platform</div>
            <EditableText
              value={prog.host}
              ariaLabel="Host platform"
              onSave={(next) => patchProg({ host: next }, "Host platform updated")}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Phase</div>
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
            <div className="mb-1 text-xs font-medium text-slate-500">RMF step</div>
            <EditableSelect
              ariaLabel="RMF step"
              value={prog.rmf_step}
              onSave={(next) => patchProg({ rmf_step: next }, "RMF step updated")}
              options={["Prepare", "Categorize", "Select", "Implement", "Assess", "Authorize", "Monitor"].map(
                (v) => ({ value: v, label: v }),
              )}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Program owner</div>
            <EditableSelect
              ariaLabel="Program owner"
              value={prog.owner}
              onSave={(next) => patchProg({ owner: next }, "Program owner updated")}
              options={toSelectOptions(
                Array.from(new Set([...(prog.owner ? [prog.owner] : []), ...users.map((u) => u.name)])),
              )}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Program status</div>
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
            <div className="mb-1 text-xs font-medium text-slate-500">Confidentiality</div>
            <EditableSelect
              ariaLabel="Confidentiality"
              value={prog.confidentiality}
              onSave={(next) => patchProg({ confidentiality: next }, "Confidentiality updated")}
              renderValue={(sel) => <StatusBadge label={sel?.label || prog.confidentiality} />}
              options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Integrity</div>
            <EditableSelect
              ariaLabel="Integrity"
              value={prog.integrity}
              onSave={(next) => patchProg({ integrity: next }, "Integrity updated")}
              renderValue={(sel) => <StatusBadge label={sel?.label || prog.integrity} />}
              options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Availability</div>
            <EditableSelect
              ariaLabel="Availability"
              value={prog.availability}
              onSave={(next) => patchProg({ availability: next }, "Availability updated")}
              renderValue={(sel) => <StatusBadge label={sel?.label || prog.availability} />}
              options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
            />
          </div>
        </div>

        <div>
          <div className="mb-1 text-xs font-medium text-slate-500">Description</div>
          <EditableProse
            value={prog.description}
            ariaLabel="Program description"
            rows={3}
            onSave={(next) => patchProg({ description: next }, "Description updated")}
          />
        </div>
      </div>

      {/* Baseline & Overlays Configuration */}
      <div className="space-y-4 rounded-xl border border-[#e3e5e9] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1f2128]">
              <Shield className="h-4 w-4 text-[#0b5cff]" />
              Baseline &amp; overlays
            </h2>
            <p className="mt-0.5 text-xs text-[#6e7380]">
              {ctlSummary?.in_baseline ?? 0} controls in baseline
            </p>
          </div>
          <button
            type="button"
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
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-xs font-medium text-white hover:bg-[#0a4fdb] disabled:opacity-60 cursor-pointer"
          >
            {applyingLayers ? "Applying…" : "Apply baseline"}
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {profiles.map((p) => {
            const checked = selectedLayers.includes(p.id);
            const meta = formatProfileMeta(p);
            return (
              <label
                key={p.id}
                className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs transition cursor-pointer ${
                  checked
                    ? "border-[#0b5cff] bg-[#eef4ff]/60"
                    : "border-[#e3e5e9] bg-[#fafbfc] hover:border-[#bcc2cf]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setSelectedLayers((prev) =>
                      prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                    )
                  }
                  className="mt-0.5 h-3.5 w-3.5 accent-[#0b5cff]"
                />
                <div className="min-w-0">
                  <div className="font-medium text-[#1f2128]">{meta.shortName}</div>
                  <div className="mt-0.5 num text-[11px] text-[#6e7380]">
                    {p.control_count} controls
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {layerDiff && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#e3e5e9] bg-[#f8f9fb] px-3.5 py-2 text-xs text-[#4a4f5c]">
            <span className="num font-medium text-[#0b7a53]">+{layerDiff.added.length} to add</span>
            <span className="num">· {layerDiff.unchanged_count} unchanged</span>
            <span className="num">· {layerDiff.total_target} total</span>
          </div>
        )}
      </div>

      {/* Systems & Subsystems in Boundary */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Layers className="h-4 w-4 text-[#0b5cff]" />
              Systems &amp; Subsystems in Authorization Boundary ({systems.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Subsystems appear in Requirement allocations and Control @component implementation matrices.
            </p>
          </div>
        </div>

        {systems.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {systems.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => navigate(`/systems/${encodeURIComponent(s.id)}`)}
                  className="flex min-w-0 items-center gap-2 text-left hover:text-[#0b5cff] cursor-pointer"
                >
                  <span className="rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono font-semibold text-[#0b5cff]">
                    {s.code}
                  </span>
                  <span className="font-semibold text-slate-900 truncate">{s.name}</span>
                  <span className="text-slate-500">· {s.kind}</span>
                </button>
                <div className="flex items-center gap-2">
                  <StatusBadge label={s.status} />
                  <button
                    type="button"
                    aria-label={`Delete system ${s.code}`}
                    onClick={async () => {
                      await api.deleteSystem(s.id);
                      toast(`Removed ${s.code}`);
                      bump();
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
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
          className="grid gap-2 sm:grid-cols-4 border-t border-slate-100 pt-3"
        >
          <input
            value={sysCode}
            onChange={(e) => setSysCode(e.target.value)}
            placeholder="Code (e.g. SUB-01)"
            className="h-9 rounded-lg border border-slate-300 px-3 font-mono text-xs"
          />
          <input
            required
            value={sysName}
            onChange={(e) => setSysName(e.target.value)}
            placeholder="System / subsystem name…"
            className="h-9 rounded-lg border border-slate-300 px-3 text-xs sm:col-span-2"
          />
          <div className="flex gap-2">
            <Select
              value={sysKind}
              onChange={setSysKind}
              options={["Subsystem", "Enclave", "LRU / Hardware", "Cross-Domain Guard", "Software"].map(
                (v) => ({ value: v, label: v }),
              )}
            />
            <button
              type="submit"
              disabled={sysBusy}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#0b5cff] px-3 text-xs font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </form>
      </div>

      {/* RMF Team & Role Assignments */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Users className="h-4 w-4 text-[#0b5cff]" />
            RMF Team &amp; Role Assignments ({roles.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Assign AO, ISSM, ISSO, SCA, SSE, and PM authorities for gate sign-offs and SSP governance.
          </p>
        </div>

        {roles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {roles.map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs"
              >
                <span className="font-mono font-bold text-[#0b5cff]">{r.rmf_role}</span>
                <span className="font-medium text-slate-900">{r.user_name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${r.user_name} from ${r.rmf_role}`}
                  onClick={async () => {
                    await api.removeProgramRole(r.id);
                    toast(`Removed ${r.rmf_role} assignment`);
                    bump();
                  }}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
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
          className="grid gap-2 sm:grid-cols-3 border-t border-slate-100 pt-3"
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
            options={["ISSO", "ISSM", "AO", "SCA", "SSE", "PM"].map((v) => ({
              value: v,
              label: v,
            }))}
          />
          <button
            type="submit"
            disabled={roleBusy}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-[#0b5cff] px-3 text-xs font-semibold text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Assign RMF role
          </button>
        </form>
      </div>

      {/* Archive / Delete */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50/40 p-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Archive or remove program</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Archiving hides the program from active registers without deleting historical records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setArchiveConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Archive className="h-3.5 w-3.5" />
            {prog.archived ? "Unarchive" : "Archive"}
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-700 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete program
          </button>
        </div>
      </div>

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
