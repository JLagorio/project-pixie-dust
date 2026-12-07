import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, ClipboardList, Link2, Plus, Trash2, Upload } from "lucide-react";
import { parseDelimited } from "@project-pixie-dust/spreadsheet-core";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { REQUIREMENT_STATUSES, toSelectOptions } from "../lib/vocabulary";

export function RequirementsPage() {
  const { activeProgramId, activeProgram, actor, users, toast, bump, revision, navigate } = useApp();
  const [tab, setTab] = useState<"register" | "tree" | "ssrd" | "trace">("register");
  const [reqs, setReqs] = useState<Requirement[]>([]);
  const [evList, setEvList] = useState<Evidence[]>([]);
  const [programControls, setProgramControls] = useState<Control[]>([]);
  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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
  const [createControlSearch, setCreateControlSearch] = useState("");
  const [owner, setOwner] = useState(actor);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.listRequirements(activeProgramId),
      api.listEvidence(activeProgramId),
      api.listControls(activeProgramId),
      api.listSystems(activeProgramId),
    ])
      .then(([r, e, ctls, syss]) => {
        if (cancelled) return;
        setReqs(r);
        setEvList(e);
        setProgramControls(ctls);
        setSystems(syss);
        if (syss.length > 0 && allocatedTo === "System Enclave") {
          setAllocatedTo(`${syss[0].code} · ${syss[0].name}`);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load requirements");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProgramId, revision]);

  const filteredCreateControls = useMemo(() => {
    const q = createControlSearch.trim().toLowerCase();
    if (!q) return programControls;
    return programControls.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.family.toLowerCase().includes(q),
    );
  }, [programControls, createControlSearch]);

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
      setCreateControlSearch("");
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
      render: (r) => <span className="font-medium text-foreground">{r.title}</span>,
    },
    {
      key: "allocated",
      header: "Allocated to",
      nowrap: true,
      sortValue: (r) => r.allocated_to,
      render: (r) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">{r.allocated_to}</span>
      ),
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
              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground hover:bg-muted/80 cursor-pointer"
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
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground opacity-0 transition group-hover/row:opacity-100 focus-visible:opacity-100 hover:bg-muted hover:text-foreground cursor-pointer"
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
          <Button type="button" variant="outline" size="sm" onClick={() => setBulkOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            Import SSRD
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setOwner(actor);
              setCreateControlSearch("");
              setOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Create requirement
          </Button>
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

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load requirements</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "register" ? (
        <DataTable
          loading={loading}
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
      ) : loading && reqs.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : reqs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ClipboardList className="h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 text-sm font-semibold text-foreground">No requirements yet</h2>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Create a security requirement or import an SSRD specification to map controls and
              verification evidence.
            </p>
          </CardContent>
        </Card>
      ) : tab === "tree" ? (
        <div className="space-y-4">
          {allocationTree.map(([subsystem, items]) => (
            <Card key={subsystem} className="overflow-hidden py-0">
              <div className="flex items-center justify-between border-b border-border bg-[#fafafb] px-4 py-2.5 text-xs font-semibold text-foreground">
                <span>{subsystem}</span>
                <Badge variant="secondary" className="num text-[11px]">
                  {items.length} requirements
                </Badge>
              </div>
              <div className="divide-y divide-border">
                {items.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => navigate(`/requirements/${encodeURIComponent(r.id)}`)}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-[#f7f7f9] cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono font-medium text-muted-foreground mr-2">{r.code}</span>
                      <span className="font-medium text-foreground">{r.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {r.control_codes.join(", ") || "Unmapped"}
                      </span>
                      <StatusBadge label={r.status} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : tab === "ssrd" ? (
        <Card className="overflow-hidden py-0">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="bg-[#fafafb] hover:bg-[#fafafb]">
                <TableHead className="px-4 py-2.5 text-[11.5px] font-semibold text-muted-foreground">
                  SSRD Req
                </TableHead>
                <TableHead className="px-4 py-2.5 text-[11.5px] font-semibold text-muted-foreground">
                  Allocated Subsystem
                </TableHead>
                <TableHead className="px-4 py-2.5 text-[11.5px] font-semibold text-muted-foreground">
                  NIST Controls
                </TableHead>
                <TableHead className="px-4 py-2.5 text-[11.5px] font-semibold text-muted-foreground">
                  Verification Evidence
                </TableHead>
                <TableHead className="px-4 py-2.5 text-[11.5px] font-semibold text-muted-foreground">
                  Status
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reqs.map((r) => {
                const linkedEv = evList.filter(
                  (ev) =>
                    ev.requirement_code === r.code || r.control_codes.includes(ev.control_code),
                );
                return (
                  <TableRow
                    key={r.id}
                    onClick={() => navigate(`/requirements/${encodeURIComponent(r.id)}`)}
                    className="cursor-pointer"
                  >
                    <TableCell className="px-4 py-2.5 whitespace-normal">
                      <div className="font-mono text-xs font-medium text-muted-foreground">{r.code}</div>
                      <div className="font-medium text-foreground">{r.title}</div>
                    </TableCell>
                    <TableCell className="px-4 py-2.5 text-muted-foreground">
                      {r.allocated_to}
                    </TableCell>
                    <TableCell className="px-4 py-2.5 font-mono text-foreground whitespace-normal">
                      {r.control_codes.join(", ") || "—"}
                    </TableCell>
                    <TableCell className="px-4 py-2.5 whitespace-normal">
                      {linkedEv.length > 0 ? (
                        <span className="text-success font-medium">
                          {linkedEv.map((e) => e.code).join(", ")} ({linkedEv.length})
                        </span>
                      ) : (
                        <span className="text-warning">Gap · Needs evidence</span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-2.5">
                      <StatusBadge label={r.status} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <div className="space-y-3">
          {reqs.map((r) => {
            const linkedEv = evList.filter(
              (ev) => ev.requirement_code === r.code || r.control_codes.includes(ev.control_code),
            );
            return (
              <Card key={r.id} className="min-w-0 py-4">
                <CardContent className="space-y-2 px-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-foreground">
                      <span className="font-mono text-muted-foreground">{r.code}</span> · {r.title}
                    </div>
                    <StatusBadge label={r.status} />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Allocated to: {r.allocated_to}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="shrink-0 whitespace-nowrap font-medium text-muted-foreground">
                      Controls:
                    </span>
                    {r.control_codes.map((c) => (
                      <AppLink
                        key={c}
                        to={`/controls/${encodeURIComponent(c)}`}
                        className="shrink-0 whitespace-nowrap rounded-md bg-muted px-2 py-0.5 font-mono font-medium text-foreground hover:bg-muted/80"
                      >
                        {c}
                      </AppLink>
                    ))}
                    <span className="shrink-0 whitespace-nowrap font-medium text-muted-foreground ml-2">
                      Evidence ({linkedEv.length}):
                    </span>
                    {linkedEv.length === 0 ? (
                      <span className="text-warning">No linked artifact yet</span>
                    ) : (
                      linkedEv.map((ev) => (
                        <AppLink
                          key={ev.id}
                          to={`/evidence/${encodeURIComponent(ev.id)}`}
                          className="shrink-0 whitespace-nowrap rounded-lg bg-muted px-2.5 py-0.5 text-muted-foreground hover:text-foreground"
                        >
                          {ev.code} ({ev.status})
                        </AppLink>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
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
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-req-form" size="sm">
              Create requirement
            </Button>
          </>
        }
      >
        <form id="create-req-form" onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="req-code" className="text-xs">
                Code (optional)
              </Label>
              <Input
                id="req-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="REQ-248"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="req-title" className="text-xs">
                Title
              </Label>
              <Input
                id="req-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Boot Image Cryptographic Verification"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="req-statement" className="text-xs">
              Statement
            </Label>
            <Textarea
              id="req-statement"
              rows={3}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              placeholder="The subsystem shall verify signed firmware manifests prior to boot."
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Allocated to</Label>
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
            <div className="space-y-1.5">
              <Label htmlFor="req-controls-csv" className="text-xs">
                Mapped controls (comma separated or pick below)
              </Label>
              <Input
                id="req-controls-csv"
                type="text"
                value={controlsCsv}
                onChange={(e) => setControlsCsv(e.target.value)}
                placeholder="AC-2, IA-2, SI-2"
              />
            </div>
          </div>
          {programControls.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border p-2.5">
              <Input
                value={createControlSearch}
                onChange={(e) => setCreateControlSearch(e.target.value)}
                placeholder={`Filter ${programControls.length} baseline controls by code or title…`}
                className="h-8 text-xs"
              />
              <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                {filteredCreateControls.length === 0 ? (
                  <span className="px-1 py-2 text-xs text-muted-foreground">
                    No matching controls
                  </span>
                ) : (
                  filteredCreateControls.map((c) => {
                    const current = controlsCsv
                      .split(/[\s,;]+/)
                      .map((x) => x.trim().toUpperCase())
                      .filter(Boolean);
                    const picked = current.includes(c.code.toUpperCase());
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.title}
                        onClick={() => {
                          const next = picked
                            ? current.filter((x) => x !== c.code.toUpperCase())
                            : [...current, c.code.toUpperCase()];
                          setControlsCsv(next.join(", "));
                        }}
                        className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold cursor-pointer ${
                          picked
                            ? "bg-foreground text-background"
                            : "bg-muted text-foreground hover:bg-accent"
                        }`}
                      >
                        {c.code}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs">Owner</Label>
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
            <Button type="button" variant="outline" size="sm" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleBulkImport}>
              Import rows
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-lg bg-muted p-2.5 font-mono text-[11px] text-muted-foreground">
            Code, Title, Allocated To, Controls, Statement
          </div>
          <Textarea
            rows={7}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`REQ-401, Hardware Zeroize, SUB-01 Mission Computing, "SC-12, MP-6", Enclave shall zeroize keys on tamper.`}
            className="font-mono text-xs"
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLinkTargetReq(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={linkBusy}
              onClick={async () => {
                if (!linkTargetReq) return;
                setLinkBusy(true);
                try {
                  await api.updateRequirement(linkTargetReq.id, {
                    control_codes: Array.from(linkSelection),
                  });
                  toast(`Linked ${linkSelection.size} control(s) to ${linkTargetReq.code}`);
                  setLinkTargetReq(null);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                } finally {
                  setLinkBusy(false);
                }
              }}
            >
              {linkBusy ? "Saving…" : `Save (${linkSelection.size} linked)`}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
            placeholder="Filter controls by code or title (e.g. AC-2, audit, encryption)…"
            className="h-9 text-xs"
          />
          <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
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
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#f7f7f9] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          setLinkSelection((prev) => {
                            const next = new Set(prev);
                            const up = c.code.toUpperCase();
                            if (next.has(up)) next.delete(up);
                            else next.add(up);
                            return next;
                          })
                        }
                      />
                      <span className="font-mono font-medium text-muted-foreground">{c.code}</span>
                      <span className="truncate text-foreground">{c.title}</span>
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
