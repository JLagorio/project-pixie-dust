import React, { useEffect, useMemo, useState } from "react";
import { Link2, Plus, Trash2, Upload } from "lucide-react";
import { parseDelimited } from "@ledger/spreadsheet-core";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Control, Evidence, Requirement, SystemRecord } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { AppLink } from "../components/primitives/AppLink";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { OwnerCell } from "../components/primitives/Visualizations";
import { REQUIREMENT_STATUSES, toSelectOptions } from "../lib/vocabulary";

export function RequirementsPage() {
  const { activeProgramId, activeProgram, actor, users, toast, bump, revision, navigate } = useApp();
  const [tab, setTab] = useState<"register" | "tree" | "ssrd" | "trace">("register");
  const [reqs, setReqs] = useState<Requirement[]>([]);
  const [evList, setEvList] = useState<Evidence[]>([]);
  const [programControls, setProgramControls] = useState<Control[]>([]);
  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Requirement | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [linkTargetReq, setLinkTargetReq] = useState<Requirement | null>(null);
  const [linkSearch, setLinkSearch] = useState("");
  const [linkSelection, setLinkSelection] = useState<Set<string>>(new Set());
  const [linkBusy, setLinkBusy] = useState(false);

  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [statement, setStatement] = useState("");
  const [allocatedTo, setAllocatedTo] = useState("System Enclave");
  const [controlsCsv, setControlsCsv] = useState("AC-2");
  const [owner, setOwner] = useState(actor);

  useEffect(() => {
    void Promise.all([
      api.listRequirements(activeProgramId),
      api.listEvidence(activeProgramId),
      api.listControls(activeProgramId).catch(() => [] as Control[]),
      api.listSystems(activeProgramId).catch(() => [] as SystemRecord[]),
    ]).then(([r, e, ctls, syss]) => {
      setReqs(r);
      setEvList(e);
      setProgramControls(ctls);
      setSystems(syss);
      if (syss.length > 0 && allocatedTo === "System Enclave") {
        setAllocatedTo(`${syss[0].code} · ${syss[0].name}`);
      }
    });
  }, [activeProgramId, revision]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const codes = controlsCsv
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await api.createRequirement(activeProgramId, {
        code: code.trim(),
        title: title.trim(),
        statement: statement.trim(),
        allocated_to: allocatedTo.trim(),
        control_codes: codes,
        owner,
      });
      setOpen(false);
      setCode("");
      setTitle("");
      setStatement("");
      toast("Requirement created");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const columns: ColumnDef<Requirement>[] = [
    {
      key: "title",
      header: "Requirement",
      sortValue: (r) => r.title,
      csvValue: (r) => r.title,
      render: (r) => <span className="font-medium text-slate-900">{r.title}</span>,
    },
    {
      key: "allocated",
      header: "Allocated to",
      nowrap: true,
      sortValue: (r) => r.allocated_to,
      render: (r) => <span className="whitespace-nowrap text-xs text-slate-600">{r.allocated_to}</span>,
    },
    {
      key: "controls",
      header: "Maps controls",
      sortValue: (r) => r.control_codes.join(", "),
      render: (r) => (
        <div
          className="flex flex-wrap items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {r.control_codes.map((cc) => (
            <button
              key={cc}
              type="button"
              onClick={() => navigate(`/controls/${encodeURIComponent(cc)}`)}
              className="rounded bg-[#f2f4f7] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#353a46] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
            >
              {cc}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setLinkTargetReq(r);
              setLinkSearch("");
              setLinkSelection(new Set(r.control_codes.map((c) => c.toUpperCase())));
            }}
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[#6e7380] opacity-0 transition group-hover/row:opacity-100 focus-visible:opacity-100 hover:bg-[#eef4ff] hover:text-[#0b5cff] cursor-pointer"
          >
            + Link
          </button>
        </div>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.owner,
      render: (r) => <OwnerCell name={r.owner} />,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      hideable: false,
      render: (r) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${r.code}`}
          items={[
            {
              label: "Link controls",
              icon: <Link2 className="h-3.5 w-3.5" />,
              onClick: () => {
                setLinkTargetReq(r);
                setLinkSearch("");
                setLinkSelection(new Set(r.control_codes.map((c) => c.toUpperCase())));
              },
            },
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeleteTarget(r),
            },
          ]}
        />
      ),
    },
  ];

  const allocationTree = useMemo(() => {
    const map = new Map<string, Requirement[]>();
    for (const r of reqs) {
      const k = r.allocated_to || "Unallocated";
      const arr = map.get(k) || [];
      arr.push(r);
      map.set(k, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [reqs]);

  const handleBulkImport = async () => {
    const raw = bulkText.trim();
    if (!raw) return;
    try {
      let rows: Array<{
        code?: string;
        title: string;
        statement?: string;
        allocated_to?: string;
        control_codes?: string[];
        status?: string;
      }> = [];
      if (raw.startsWith("[")) {
        rows = JSON.parse(raw);
      } else {
        const sep = raw.includes("\t") ? "\t" : ",";
        const matrix = parseDelimited(raw, sep);
        const startIdx =
          matrix[0]?.[0]?.toLowerCase().includes("code") ||
          matrix[0]?.[0]?.toLowerCase().includes("title")
            ? 1
            : 0;
        rows = matrix
          .slice(startIdx)
          .filter((r) => r.some((x) => x.trim()))
          .map((r) => ({
            code: r[0]?.trim() || undefined,
            title: r[1]?.trim() || r[0]?.trim() || "Imported Requirement",
            allocated_to: r[2]?.trim() || "SUB-01 Mission Computing",
            control_codes: (r[3] || "")
              .split(/[\s,;]+/)
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean),
            statement: r[4]?.trim() || "",
          }));
      }
      const res = await api.bulkCreateRequirements(activeProgramId, rows);
      setBulkOpen(false);
      setBulkText("");
      toast(`Imported ${res.imported} SSRD requirements`);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to parse bulk import", "error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Requirements</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-[#5e6370]" />
            Import SSRD
          </button>
          <button
            type="button"
            onClick={() => {
              setOwner(actor);
              setOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Create requirement
          </button>
        </div>
      </div>

      <LineTabs
        ariaLabel="Requirements views"
        tabs={[
          { id: "register", label: "Register", count: reqs.length },
          { id: "tree", label: "Allocation tree", count: allocationTree.length },
          { id: "ssrd", label: "SSRD matrix" },
          { id: "trace", label: "Traceability" },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "register" ? (
        <DataTable
          rows={reqs}
          rowKey={(r) => r.id}
          columns={columns}
          storageKey={`requirements-${activeProgramId}`}
          searchPlaceholder="Search requirements…"
          searchText={(r) =>
            `${r.code} ${r.title} ${r.statement} ${r.allocated_to} ${r.control_codes.join(" ")}`
          }
          exportName={`${activeProgram?.program.code || "program"}-requirements`}
          filters={[
            {
              key: "status",
              label: "Status",
              options: toSelectOptions(REQUIREMENT_STATUSES),
              match: (r, v) => r.status === v,
            },
          ]}
          onRowClick={(r) => navigate(`/requirements/${encodeURIComponent(r.id)}`)}
          onPreview={(r) => setPreviewTarget({ kind: "requirement", id: r.id })}
          previewLabel={(r) => `Preview ${r.title}`}
        />
      ) : tab === "tree" ? (
        <div className="space-y-4">
          {allocationTree.map(([subsystem, items]) => (
            <div key={subsystem} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-900">
                <span>{subsystem}</span>
                <span className="num rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  {items.length} requirements
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {items.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => navigate(`/requirements/${encodeURIComponent(r.id)}`)}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono font-semibold text-[#0b5cff] mr-2">{r.code}</span>
                      <span className="font-medium text-slate-900">{r.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        {r.control_codes.join(", ") || "Unmapped"}
                      </span>
                      <StatusBadge label={r.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : tab === "ssrd" ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left text-[11.5px] font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">SSRD Req</th>
                <th className="px-4 py-2.5">Allocated Subsystem</th>
                <th className="px-4 py-2.5">NIST Controls</th>
                <th className="px-4 py-2.5">Verification Evidence</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reqs.map((r) => {
                const linkedEv = evList.filter(
                  (ev) => ev.requirement_code === r.code || r.control_codes.includes(ev.control_code),
                );
                return (
                  <tr
                    key={r.id}
                    onClick={() => navigate(`/requirements/${encodeURIComponent(r.id)}`)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-[#0b5cff]">{r.code}</div>
                      <div className="font-medium text-slate-900">{r.title}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{r.allocated_to}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {r.control_codes.join(", ") || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {linkedEv.length > 0 ? (
                        <span className="text-emerald-700 font-medium">
                          {linkedEv.map((e) => e.code).join(", ")} ({linkedEv.length})
                        </span>
                      ) : (
                        <span className="text-amber-700">Gap · Needs evidence</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge label={r.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {reqs.map((r) => {
            const linkedEv = evList.filter(
              (ev) => ev.requirement_code === r.code || r.control_codes.includes(ev.control_code),
            );
            return (
              <div key={r.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    <span className="text-blue-700">{r.code}</span> · {r.title}
                  </div>
                  <StatusBadge label={r.status} />
                </div>
                <div className="text-xs text-slate-500">Allocated to: {r.allocated_to}</div>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="shrink-0 whitespace-nowrap font-medium text-slate-600">Controls:</span>
                  {r.control_codes.map((c) => (
                    <AppLink
                      key={c}
                      to={`/controls/${encodeURIComponent(c)}`}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-[#e8efff] px-2.5 py-0.5 font-mono font-semibold text-[#0b5cff] hover:bg-[#dce6ff]"
                    >
                      {c}
                    </AppLink>
                  ))}
                  <span className="shrink-0 whitespace-nowrap font-medium text-slate-600 ml-2">Evidence ({linkedEv.length}):</span>
                  {linkedEv.length === 0 ? (
                    <span className="text-amber-700">No linked artifact yet</span>
                  ) : (
                    linkedEv.map((ev) => (
                      <AppLink
                        key={ev.id}
                        to={`/evidence/${encodeURIComponent(ev.id)}`}
                        className="shrink-0 whitespace-nowrap rounded-lg bg-[#f2f3f5] px-2.5 py-0.5 text-[#4a4f5c] hover:bg-[#e5e7eb] hover:text-[#1f2128]"
                      >
                        {ev.code} ({ev.status})
                      </AppLink>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Create requirement"
        footer={
          <>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-req-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Create requirement
            </button>
          </>
        }
      >
        <form id="create-req-form" onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code (optional)</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="REQ-248"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Boot Image Cryptographic Verification"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Statement</label>
            <textarea
              rows={3}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              placeholder="The subsystem shall verify signed firmware manifests prior to boot."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Allocated to</label>
              <Select
                value={allocatedTo}
                onChange={setAllocatedTo}
                options={[
                  { value: "System Enclave", label: "System Enclave" },
                  ...systems.map((s) => ({
                    value: `${s.code} · ${s.name}`,
                    label: `${s.code} · ${s.name}`,
                  })),
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Mapped controls (comma separated or pick below)
              </label>
              <input
                type="text"
                value={controlsCsv}
                onChange={(e) => setControlsCsv(e.target.value)}
                placeholder="AC-2, IA-2, SI-2"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
              {programControls.length > 0 && (
                <div className="mt-1.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto rounded-lg border border-slate-200 p-1.5">
                  {programControls.slice(0, 30).map((c) => {
                    const current = controlsCsv
                      .split(/[\s,;]+/)
                      .map((x) => x.trim().toUpperCase())
                      .filter(Boolean);
                    const picked = current.includes(c.code.toUpperCase());
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          const next = picked
                            ? current.filter((x) => x !== c.code.toUpperCase())
                            : [...current, c.code.toUpperCase()];
                          setControlsCsv(next.join(", "));
                        }}
                        className={`rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-semibold cursor-pointer ${
                          picked
                            ? "bg-[#0b5cff] text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {c.code}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Owner</label>
            <Select
              value={owner}
              onChange={setOwner}
              options={users.map((u) => ({ value: u.name, label: u.name }))}
            />
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? `${reqs.findIndex((x) => x.id === previewTarget.id) + 1} of ${reqs.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const idx = reqs.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: "requirement", id: reqs[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const idx = reqs.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < reqs.length - 1
            ? () => setPreviewTarget({ kind: "requirement", id: reqs[idx + 1].id })
            : undefined;
        })()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.code}?` : "Delete requirement?"}
        message="This removes the requirement and unlinks it from control traceability."
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await api.deleteRequirement(deleteTarget.id);
            toast(`Deleted ${deleteTarget.code}`);
            setDeleteTarget(null);
            bump();
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete requirement", "error");
          }
        }}
      />

      <Dialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Import Customer SSRD Requirements"
        subtitle="Paste CSV, TSV (Excel copy-paste), or JSON array."
        footer={
          <>
            <button type="button" onClick={() => setBulkOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={handleBulkImport} className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer">
              Import rows
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-lg bg-slate-50 p-2.5 font-mono text-[11px] text-slate-600">
            Code, Title, Allocated To, Controls, Statement
          </div>
          <textarea
            rows={7}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`REQ-401, Hardware Zeroize, SUB-01 Mission Computing, "SC-12, MP-6", Enclave shall zeroize keys on tamper.`}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>
      </Dialog>

      <Dialog
        open={Boolean(linkTargetReq)}
        onClose={() => setLinkTargetReq(null)}
        title={linkTargetReq ? `Link security controls · ${linkTargetReq.code}` : "Link controls"}
        subtitle={linkTargetReq?.title}
        footer={
          <>
            <button
              type="button"
              onClick={() => setLinkTargetReq(null)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={linkBusy}
              onClick={async () => {
                if (!linkTargetReq) return;
                setLinkBusy(true);
                try {
                  await api.updateRequirement(linkTargetReq.id, {
                    control_codes: Array.from(linkSelection),
                  });
                  toast(
                    `Linked ${linkSelection.size} control(s) to ${linkTargetReq.code}`,
                  );
                  setLinkTargetReq(null);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                } finally {
                  setLinkBusy(false);
                }
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60 cursor-pointer"
            >
              {linkBusy ? "Saving…" : `Save (${linkSelection.size} linked)`}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <input
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
            placeholder="Filter controls by code or title (e.g. AC-2, audit, encryption)…"
            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#0b5cff] focus:outline-none"
          />
          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {programControls
              .filter((c) => {
                const q = linkSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  c.code.toLowerCase().includes(q) ||
                  c.title.toLowerCase().includes(q) ||
                  c.family.toLowerCase().includes(q)
                );
              })
              .map((c) => {
                const checked = linkSelection.has(c.code.toUpperCase());
                return (
                  <label
                    key={c.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setLinkSelection((prev) => {
                            const next = new Set(prev);
                            const up = c.code.toUpperCase();
                            if (next.has(up)) next.delete(up);
                            else next.add(up);
                            return next;
                          })
                        }
                        className="h-3.5 w-3.5 accent-[#0b5cff]"
                      />
                      <span className="font-mono font-semibold text-[#0b5cff]">{c.code}</span>
                      <span className="truncate text-slate-800">{c.title}</span>
                    </div>
                    <StatusBadge label={c.implementation_status} />
                  </label>
                );
              })}
          </div>
        </div>
      </Dialog>
    </div>
  );
}
