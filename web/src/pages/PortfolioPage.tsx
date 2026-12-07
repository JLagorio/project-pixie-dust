import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Plus } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { ProgramSummaryRow } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { MiniProgressRing, OwnerCell } from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";

export function PortfolioPage() {
  const { navigate, setActiveProgramId, revision, searchParams, setSearchParams } = useApp();
  const [rows, setRows] = useState<ProgramSummaryRow[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const portfolioFilter = searchParams.get("filter") === "attention" ? "attention" : "all";

  const displayedRows = useMemo(() => {
    if (portfolioFilter !== "attention") return rows;
    return rows.filter((r) => {
      const pct = r.posture.total > 0 ? Math.round((r.posture.satisfied / r.posture.total) * 100) : 0;
      return r.open_findings > 0 || r.open_poam > 0 || pct < 75;
    });
  }, [rows, portfolioFilter]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .listPrograms(showArchived)
      .then((res) => {
        if (!cancelled) setRows(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load programs portfolio");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showArchived, revision]);

  const columns: ColumnDef<ProgramSummaryRow>[] = [
    {
      key: "name",
      header: "Program",
      sortValue: (r) => r.program.name,
      csvValue: (r) => r.program.name,
      className: "max-w-[225px]",
      render: (r) => <span className="font-medium text-foreground">{r.program.name}</span>,
    },
    {
      key: "host",
      header: "Host",
      sortValue: (r) => r.program.host,
      className: "max-w-[155px]",
      render: (r) => <span className="text-xs text-muted-foreground">{r.program.host}</span>,
    },
    {
      key: "phase",
      header: "Phase / RMF",
      nowrap: true,
      sortValue: (r) => r.program.acq_phase,
      render: (r) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {r.program.acq_phase} · {r.program.rmf_step}
        </span>
      ),
    },
    {
      key: "impact",
      header: "Categorization",
      nowrap: true,
      defaultHidden: true,
      sortValue: (r) => r.program.confidentiality,
      render: (r) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {r.program.confidentiality} / {r.program.integrity} / {r.program.availability}
        </span>
      ),
    },
    {
      key: "posture",
      header: "Control readiness",
      nowrap: true,
      sortValue: (r) => (r.posture.total > 0 ? r.posture.satisfied / r.posture.total : 0),
      csvValue: (r) => `${r.posture.satisfied}/${r.posture.total}`,
      render: (r) => {
        const pct = r.posture.total > 0 ? Math.round((r.posture.satisfied / r.posture.total) * 100) : 0;
        return (
          <MiniProgressRing
            pct={pct}
            label={`${pct}% (${r.posture.satisfied}/${r.posture.total})`}
          />
        );
      },
    },
    {
      key: "open",
      header: "Issues",
      align: "right",
      nowrap: true,
      sortValue: (r) => r.open_findings + r.open_poam,
      render: (r) => (
        <span className="num whitespace-nowrap text-xs text-muted-foreground">
          {r.open_findings} · {r.open_poam}
        </span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.program.owner,
      render: (r) => <OwnerCell name={r.program.owner} />,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (r) => (r.program.archived ? "Archived" : r.program.status),
      render: (r) => (
        <StatusBadge label={r.program.archived ? "Archived" : r.program.status} />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Portfolio</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            {[
              { id: "all", label: "All", count: rows.length },
              {
                id: "attention",
                label: "Needs attention",
                count: rows.filter((r) => {
                  const pct =
                    r.posture.total > 0
                      ? Math.round((r.posture.satisfied / r.posture.total) * 100)
                      : 0;
                  return r.open_findings > 0 || r.open_poam > 0 || pct < 75;
                }).length,
              },
            ].map((chip) => {
              const active = portfolioFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    setSearchParams((prev) => {
                      if (chip.id === "all") prev.delete("filter");
                      else prev.set("filter", chip.id);
                    })
                  }
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium transition cursor-pointer",
                    active
                      ? "border-foreground/25 bg-muted font-semibold text-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  <span>{chip.label}</span>
                  <span className="num text-[12px] opacity-80">{chip.count}</span>
                </button>
              );
            })}
          </div>
          <div className="flex h-8 items-center gap-2 rounded-md border border-border bg-card px-3">
            <Switch
              id="show-archived"
              size="sm"
              checked={showArchived}
              onCheckedChange={setShowArchived}
            />
            <Label htmlFor="show-archived" className="cursor-pointer text-xs font-medium text-foreground">
              Show archived
            </Label>
          </div>
          <Button size="sm" onClick={() => navigate("/programs/new")}>
            <Plus className="h-3.5 w-3.5" />
            New program
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load portfolio</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading && rows.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <DataTable
          rows={displayedRows}
          loading={loading}
          rowKey={(r) => r.program.id}
          columns={columns}
          storageKey="workspace-portfolio"
          searchPlaceholder="Search programs…"
          searchText={(r) => `${r.program.code} ${r.program.name} ${r.program.host} ${r.program.owner}`}
          exportName="portfolio-programs"
          filters={[
            {
              key: "phase",
              label: "Phase",
              options: ["MSA", "TMRR", "EMD", "Production & Deployment", "O&S"].map((v) => ({
                value: v,
                label: v,
              })),
              match: (r, v) => r.program.acq_phase === v,
            },
            {
              key: "impact",
              label: "Confidentiality",
              options: ["High", "Moderate", "Low"].map((v) => ({ value: v, label: v })),
              match: (r, v) => r.program.confidentiality === v,
            },
          ]}
          onRowClick={(r) => {
            setActiveProgramId(r.program.id, r.program.code);
            navigate("/overview", { programCode: r.program.code });
          }}
        />
      )}
    </div>
  );
}
