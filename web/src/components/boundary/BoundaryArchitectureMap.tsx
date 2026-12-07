import { useMemo, useState } from "react";
import {
  ArrowRight,
  Box,
  CheckCircle2,
  Cpu,
  Globe,
  Layers,
  Network,
  ShieldCheck,
} from "lucide-react";
import type {
  CommonProviderRecord,
  Interconnection,
  InventoryAsset,
  ItcscField,
  LruSoftwareArtifact,
  PpsmEntry,
  SystemBoundaryRollup,
  SystemRecord,
} from "../../types";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { StatusBadge } from "../primitives/StatusBadge";

interface BoundaryArchitectureMapProps {
  programName: string;
  programCode: string;
  systems: SystemRecord[];
  assets: InventoryAsset[];
  softwareArtifacts: LruSoftwareArtifact[];
  systemRollups?: SystemBoundaryRollup[];
  interconnections: Interconnection[];
  ppsm: PpsmEntry[];
  providers: CommonProviderRecord[];
  itcsc?: ItcscField[];
  onScaApprove?: () => Promise<void> | void;
  onSelectSystem?: (systemId: string) => void;
}

function lruDotTone(
  asset: InventoryAsset,
  swList: LruSoftwareArtifact[],
): "ok" | "warn" | "bad" {
  const hasBadCve = swList.some((sw) =>
    (sw.packages ?? []).some(
      (p) =>
        p.cve_id.trim().length > 0 &&
        !["clean", "mitigated", "patched"].includes((p.status || "").toLowerCase()),
    ),
  );
  const statusStr = `${asset.sbom_status} ${swList.map((s) => s.sbom_status).join(" ")}`.toLowerCase();
  if (hasBadCve || statusStr.includes("remediation") || statusStr.includes("vulnerable")) {
    return "bad";
  }
  if (statusStr.includes("verified") || statusStr.includes("active")) {
    return "ok";
  }
  return "warn";
}

export function BoundaryArchitectureMap({
  programName,
  programCode,
  systems,
  assets,
  softwareArtifacts,
  systemRollups = [],
  interconnections,
  ppsm,
  providers,
  itcsc = [],
  onScaApprove,
  onSelectSystem,
}: BoundaryArchitectureMapProps) {
  const [approving, setApproving] = useState(false);

  const rootSystems = useMemo(() => {
    const roots = systems.filter((s) => !(s.parent_system_id || "").trim());
    return roots.length > 0 ? roots : systems;
  }, [systems]);

  const subsystemsByParent = useMemo(() => {
    const map = new Map<string, SystemRecord[]>();
    for (const s of systems) {
      const pid = (s.parent_system_id || "").trim();
      if (!pid) continue;
      const list = map.get(pid) ?? [];
      list.push(s);
      map.set(pid, list);
    }
    return map;
  }, [systems]);

  const assetsBySystem = useMemo(() => {
    const map = new Map<string, InventoryAsset[]>();
    for (const a of assets) {
      const sid = (a.system_id || "").trim();
      if (!sid) continue;
      const list = map.get(sid) ?? [];
      list.push(a);
      map.set(sid, list);
    }
    return map;
  }, [assets]);

  const swByAsset = useMemo(() => {
    const map = new Map<string, LruSoftwareArtifact[]>();
    for (const sw of softwareArtifacts) {
      const list = map.get(sw.asset_id) ?? [];
      list.push(sw);
      map.set(sw.asset_id, list);
    }
    return map;
  }, [softwareArtifacts]);

  const rollupById = useMemo(() => {
    const map = new Map<string, SystemBoundaryRollup>();
    for (const r of systemRollups) map.set(r.system_id, r);
    return map;
  }, [systemRollups]);

  const totalOpenCves = useMemo(
    () =>
      softwareArtifacts.reduce(
        (acc, sw) =>
          acc +
          (sw.packages ?? []).filter(
            (p) =>
              p.cve_id.trim().length > 0 &&
              !["clean", "mitigated", "patched"].includes((p.status || "").toLowerCase()),
          ).length,
        0,
      ),
    [softwareArtifacts],
  );

  const verifiedItcsc = itcsc.filter((i) => i.status.toLowerCase() === "verified").length;
  const allScaApproved =
    rootSystems.length > 0 &&
    rootSystems.every((s) => (s.boundary_status || "").toLowerCase().includes("approved"));

  const handleApprove = async () => {
    if (!onScaApprove) return;
    setApproving(true);
    try {
      await Promise.resolve(onScaApprove());
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
      {/* Header strip */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold text-foreground">
              {programCode} · {programName}
            </h3>
            <StatusBadge label={allScaApproved ? "SCA Approved" : "Boundary Review"} />
          </div>
          <p className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">
            {rootSystems.length} systems · {Math.max(0, systems.length - rootSystems.length)} subsystems · {assets.length} LRUs · {softwareArtifacts.length} firmware
            {totalOpenCves > 0 ? ` · ${totalOpenCves} CVEs` : ""}
            {itcsc.length > 0 ? ` · ${verifiedItcsc}/${itcsc.length} ITCSC` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-3 text-[11.5px] text-muted-foreground md:flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-success" />
              Verified
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-warning" />
              Draft / Update
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-danger" />
              Open CVE
            </span>
          </div>
          {onScaApprove && (
            <Button
              type="button"
              size="sm"
              className="rounded-full"
              disabled={approving}
              onClick={handleApprove}
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              {approving ? "Approving..." : "SCA Approve Boundary"}
            </Button>
          )}
        </div>
      </div>

      {/* 3-Column Boundary Diagram */}
      <div className="grid gap-4 lg:grid-cols-[240px_1fr_240px]">
        {/* Left: External Partners & PPSM */}
        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Globe className="h-3.5 w-3.5 text-muted-foreground" />
              External Partners
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {interconnections.length} ISA
            </span>
          </div>

          <div className="space-y-2">
            {interconnections.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-card p-2.5 text-[12px] text-muted-foreground">
                No external interconnections.
              </p>
            ) : (
              interconnections.slice(0, 5).map((ic) => (
                <div
                  key={ic.id}
                  className="rounded-lg border border-border bg-card p-2.5 text-[12px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-foreground">
                      {ic.code} · {ic.partner_system}
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-primary" />
                  </div>
                  <p className="truncate text-[11.5px] text-muted-foreground">
                    {ic.classification} · Owner: {ic.owner || "Unassigned"}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    <span className="text-[10.5px] text-muted-foreground">
                      {ic.agreement_type} · {ic.direction}
                    </span>
                    <StatusBadge label={ic.status} />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-border/70 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <Network className="h-3 w-3 text-muted-foreground" />
                PPSM Ports
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {ppsm.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {ppsm.length === 0 ? (
                <span className="text-[11.5px] text-muted-foreground">None registered</span>
              ) : (
                ppsm.slice(0, 6).map((p) => (
                  <span
                    key={p.id}
                    className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10.5px] text-foreground"
                    title={`${p.service_name} (${p.direction} · ${p.cal_level})`}
                  >
                    {p.protocol}/{p.port}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Center: Dashed Authorization Boundary Enclave */}
        <div className="rounded-2xl border-2 border-dashed border-border bg-muted/20 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              Boundary Scope ({rootSystems.length})
            </span>
          </div>

          {rootSystems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-[13px] text-muted-foreground">
              No top-level systems defined in this boundary yet.
            </div>
          ) : (
            <div
              className={cn(
                "grid gap-3.5",
                rootSystems.length > 1 ? "md:grid-cols-2" : "grid-cols-1",
              )}
            >
              {rootSystems.map((sys) => {
                const subs = subsystemsByParent.get(sys.id) ?? [];
                const directLrus = assetsBySystem.get(sys.id) ?? [];
                const rollup = rollupById.get(sys.id);

                return (
                  <div
                    key={sys.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-card p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:border-info-border"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectSystem?.(sys.id)}
                          className="text-left hover:text-primary"
                        >
                          <div className="flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="font-mono text-[11.5px] font-medium text-muted-foreground">
                              {sys.code}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[13.5px] font-semibold text-foreground">
                            {sys.name}
                          </p>
                        </button>
                        <StatusBadge label={sys.assessment_status || "In Progress"} />
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {rollup?.product_code && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                            <Box className="h-2.5 w-2.5" />
                            {rollup.product_code}
                          </span>
                        )}
                        {(rollup?.active_assessments ?? []).slice(0, 1).map((aTitle) => (
                          <span
                            key={aTitle}
                            className="max-w-[180px] truncate rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground"
                            title={aTitle}
                          >
                            {aTitle}
                          </span>
                        ))}
                      </div>

                      {/* Nested Subsystem boxes */}
                      <div className="mt-3 space-y-2">
                        {subs.map((sub) => {
                          const lrus = assetsBySystem.get(sub.id) ?? [];
                          return (
                            <div
                              key={sub.id}
                              className="rounded-lg border border-border/80 bg-muted/25 p-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-[12px] font-semibold text-foreground">
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {sub.code}
                                  </span>{" "}
                                  · {sub.name}
                                </span>
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {lrus.length} LRU
                                </span>
                              </div>
                              {lrus.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {lrus.map((a) => {
                                    const sws = swByAsset.get(a.id) ?? [];
                                    const tone = lruDotTone(a, sws);
                                    return (
                                      <span
                                        key={a.id}
                                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-foreground"
                                        title={`${a.code} · ${a.name} (${sws.length} SW/FW)`}
                                      >
                                        <span
                                          className={cn(
                                            "h-2 w-2 rounded-full",
                                            tone === "ok" && "bg-success",
                                            tone === "warn" && "bg-warning",
                                            tone === "bad" && "bg-danger",
                                          )}
                                        />
                                        <Cpu className="h-3 w-3 text-muted-foreground" />
                                        <span className="font-mono">{a.code}</span>
                                        {sws.length > 0 && (
                                          <span className="text-[10px] text-muted-foreground">
                                            ({sws.length})
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {directLrus.length > 0 && (
                          <div className="rounded-lg border border-dashed border-border bg-muted/15 p-2.5">
                            <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                              Direct System LRUs
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {directLrus.map((a) => {
                                const sws = swByAsset.get(a.id) ?? [];
                                const tone = lruDotTone(a, sws);
                                return (
                                  <span
                                    key={a.id}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-foreground"
                                  >
                                    <span
                                      className={cn(
                                        "h-2 w-2 rounded-full",
                                        tone === "ok" && "bg-success",
                                        tone === "warn" && "bg-warning",
                                        tone === "bad" && "bg-danger",
                                      )}
                                    />
                                    <span className="font-mono">{a.code}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {rollup && (
                      <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2 text-[11.5px] text-muted-foreground tabular-nums">
                        <span>
                          {rollup.software_count} SW/FW · {rollup.sbom_verified_count} SBOM OK
                        </span>
                        <span
                          className={cn(
                            rollup.cve_open_count > 0 && "font-medium text-danger",
                          )}
                        >
                          {rollup.cve_open_count} CVE · {rollup.open_findings_count} Fnd
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Inherited Common Control Providers */}
        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
              Inherited Providers
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {providers.length}
            </span>
          </div>

          <div className="space-y-2">
            {providers.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-card p-2.5 text-[12px] text-muted-foreground">
                No inherited common control providers configured.
              </p>
            ) : (
              providers.map((prov) => (
                <div
                  key={prov.id}
                  className="rounded-lg border border-border bg-card p-2.5 text-[12px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-foreground">
                      {prov.name}
                    </span>
                    <StatusBadge label={prov.status} />
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {prov.code} · {prov.provider_type || "Enterprise"}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                    ← {prov.inherited_controls.length} inherited controls
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
