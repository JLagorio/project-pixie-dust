import { createElement, useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { api } from "@/api/client";
import type { ChainStageKey, TraceStageItem } from "@/components/primitives/RecordLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useApp } from "@/context/AppContext";
import type { RecordDetailBundle } from "@/types";

export function useRecordBundle<T>(kind: string, id: string, scopeByProgram = true) {
  const { activeProgramId, revision, setActiveRecordBundle } = useApp();
  const [bundle, setBundle] = useState<RecordDetailBundle<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getRecordDetail<T>(kind, id, scopeByProgram ? activeProgramId || undefined : undefined)
      .then((res) => {
        if (!cancelled) {
          setBundle(res);
          setActiveRecordBundle(res as RecordDetailBundle<unknown>);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load record");
          setActiveRecordBundle(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, id, scopeByProgram, activeProgramId, revision, setActiveRecordBundle]);

  useEffect(() => {
    return () => setActiveRecordBundle(null);
  }, [setActiveRecordBundle]);

  return { bundle, loading, error };
}

export function RecordLoadShell({
  loading,
  error,
  backRoute,
  backLabel,
}: {
  loading: boolean;
  error: string | null;
  backRoute: string;
  backLabel: string;
}) {
  const { navigate } = useApp();

  if (loading) {
    return createElement(
      "div",
      { className: "space-y-4", "aria-busy": "true", "aria-label": "Loading record" },
      createElement(
        Card,
        null,
        createElement(
          CardHeader,
          { className: "space-y-3" },
          createElement(Skeleton, { className: "h-4 w-48" }),
          createElement(Skeleton, { className: "h-7 w-80 max-w-full" }),
          createElement(Skeleton, { className: "h-4 w-64 max-w-full" }),
        ),
      ),
      createElement(
        "div",
        { className: "grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]" },
        createElement(
          Card,
          null,
          createElement(
            CardContent,
            { className: "space-y-3" },
            createElement(Skeleton, { className: "h-5 w-40" }),
            createElement(Skeleton, { className: "h-24 w-full" }),
            createElement(Skeleton, { className: "h-24 w-full" }),
          ),
        ),
        createElement(
          Card,
          null,
          createElement(
            CardContent,
            { className: "space-y-3" },
            createElement(Skeleton, { className: "h-5 w-28" }),
            createElement(Skeleton, { className: "h-8 w-full" }),
            createElement(Skeleton, { className: "h-8 w-full" }),
            createElement(Skeleton, { className: "h-8 w-full" }),
          ),
        ),
      ),
    );
  }

  return createElement(
    Alert,
    { variant: "destructive", className: "flex flex-col gap-3 p-5" },
    createElement(AlertCircle, { className: "h-4 w-4" }),
    createElement(AlertTitle, null, "Record not available"),
    createElement(
      AlertDescription,
      { className: "space-y-3" },
      createElement("p", null, error || "The requested record could not be loaded."),
      createElement(
        Button,
        {
          type: "button",
          variant: "outline",
          size: "sm",
          onClick: () => navigate(backRoute),
        },
        backLabel,
      ),
    ),
  );
}

export function buildChainStages(
  bundle: RecordDetailBundle<unknown>,
  activeStage: ChainStageKey,
): TraceStageItem[] {
  const firstSys = (bundle.systems || [])[0];
  const firstReq = bundle.requirements[0];
  const firstCtl = bundle.controls[0];
  const firstEv = bundle.evidence[0];
  const firstFnd = bundle.findings[0];
  const firstPoam = bundle.poam_items[0];
  const firstRisk = bundle.risks[0];
  const includeSystem = activeStage === "system" || (bundle.systems || []).length > 0;
  return [
    ...(includeSystem
      ? [
          {
            key: "system" as const,
            label: "System",
            count: (bundle.systems || []).length,
            detail: firstSys ? `${firstSys.code} · ${firstSys.name}` : "Program scope",
          },
        ]
      : []),
    {
      key: "requirement",
      label: "Requirements",
      count: bundle.requirements.length,
      detail: firstReq ? firstReq.title : "None linked",
    },
    {
      key: "control",
      label: "Controls",
      count: bundle.controls.length,
      detail: firstCtl ? `${firstCtl.code} · ${firstCtl.title}` : "None linked",
    },
    {
      key: "evidence",
      label: "Evidence",
      count: bundle.evidence.length,
      detail: firstEv ? firstEv.title : "None uploaded",
    },
    {
      key: "finding",
      label: "Findings",
      count: bundle.findings.length,
      detail: firstFnd ? firstFnd.title : "None open",
    },
    {
      key: "poam",
      label: "POA&M",
      count: bundle.poam_items.length,
      detail: firstPoam ? firstPoam.title : "None linked",
    },
    {
      key: "risk",
      label: "Risks",
      count: bundle.risks.length,
      detail: firstRisk ? firstRisk.title : "None linked",
    },
  ];
}
