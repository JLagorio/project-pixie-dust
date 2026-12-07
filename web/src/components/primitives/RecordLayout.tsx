import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ArrowUp, ChevronRight } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem as UiBreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "cn";
import { useApp } from "../../context/AppContext";
import type { AuditEvent } from "../../types";
import { LineTabs } from "./LineTabs";

export interface BreadcrumbItem {
  label: string;
  route?: string;
}

export function RecordTrail({ items, current }: { items: BreadcrumbItem[]; current: string }) {
  const { navigate } = useApp();
  return (
    <Breadcrumb>
      <BreadcrumbList className="gap-1 text-[12.5px] font-medium text-muted-foreground sm:gap-1.5">
        {items.map((item, i) => (
          <React.Fragment key={`${item.label}-${i}`}>
            {i > 0 && <BreadcrumbSeparator />}
            <UiBreadcrumbItem>
              {item.route ? (
                <BreadcrumbLink asChild>
                  <button
                    type="button"
                    onClick={() => navigate(item.route!)}
                    className="rounded px-1 py-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer whitespace-nowrap"
                  >
                    {item.label}
                  </button>
                </BreadcrumbLink>
              ) : (
                <span className="whitespace-nowrap text-muted-foreground">{item.label}</span>
              )}
            </UiBreadcrumbItem>
          </React.Fragment>
        ))}
        <BreadcrumbSeparator />
        <UiBreadcrumbItem>
          <BreadcrumbPage className="truncate font-semibold text-foreground">
            {current}
          </BreadcrumbPage>
        </UiBreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export interface RecordHeaderTab {
  key: string;
  label: string;
  count?: number | string;
}

export interface RecordHeaderFact {
  label: string;
  value: React.ReactNode;
}

export function RecordPageHeader({
  trail,
  currentTrailLabel,
  title,
  controlCode,
  badges,
  subtitle,
  actions,
  facts,
  stepper,
  tabs,
  activeTab,
  onTabChange,
}: {
  trail: BreadcrumbItem[];
  currentTrailLabel: string;
  title: string;
  controlCode?: string;
  badges?: React.ReactNode;
  subtitle?: string;
  actions?: React.ReactNode;
  facts?: RecordHeaderFact[];
  stepper?: React.ReactNode;
  tabs?: RecordHeaderTab[];
  activeTab?: string;
  onTabChange?: (key: string) => void;
}) {
  const [pinned, setPinned] = useState(false);
  const [barBox, setBarBox] = useState<{ top: number; left: number; width: number }>({
    top: 60,
    left: 0,
    width: 1000,
  });

  useEffect(() => {
    const mainEl = document.getElementById("main");
    const update = () => {
      if (mainEl) {
        const rect = mainEl.getBoundingClientRect();
        setBarBox({ top: rect.top, left: rect.left, width: rect.width });
        setPinned(mainEl.scrollTop > 120);
      } else {
        setBarBox({ top: 60, left: 0, width: window.innerWidth });
        setPinned(window.scrollY > 120);
      }
    };
    update();
    mainEl?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const ro = mainEl && typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (mainEl && ro) ro.observe(mainEl);
    return () => {
      ro?.disconnect();
      mainEl?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const hasTabs = Boolean(tabs && tabs.length > 0 && onTabChange);

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <RecordTrail items={trail} current={currentTrailLabel} />
            {stepper && <div className="shrink-0">{stepper}</div>}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                {controlCode && (
                  <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                    {controlCode}
                  </span>
                )}
                <h1 className="min-w-0 text-[26px] leading-[34px] font-semibold tracking-[-0.02em] text-foreground">
                  {title}
                </h1>
                {badges && <div className="flex flex-wrap items-center gap-1.5">{badges}</div>}
              </div>
              {subtitle && <div className="text-[13.5px] text-muted-foreground">{subtitle}</div>}
            </div>
            {actions && (
              <div className="flex min-h-[36px] shrink-0 flex-wrap items-center gap-2">
                {actions}
              </div>
            )}
          </div>

          {facts && facts.length > 0 && (
            <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-1">
              {facts.map((f) => (
                <div key={f.label} className="grid min-w-0 gap-0.5">
                  <dt className="text-[12px] font-medium text-muted-foreground">{f.label}</dt>
                  <dd className="min-w-0 whitespace-nowrap text-[13.5px] font-medium text-foreground">
                    {f.value || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {hasTabs && tabs && onTabChange && (
          <LineTabs
            ariaLabel={`${title} sections`}
            tabs={tabs.map((t) => ({ id: t.key, label: t.label, count: t.count }))}
            active={activeTab ?? tabs[0].key}
            onChange={onTabChange}
          />
        )}
      </div>

      {pinned &&
        createPortal(
          <div
            data-pinned-record-header="true"
            style={{ top: barBox.top, left: barBox.left, width: barBox.width }}
            className="fixed z-30 border-b border-border bg-background/95 backdrop-blur-md shadow-sm"
          >
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-7">
              <div className="flex min-w-0 items-center gap-2.5">
                {controlCode && (
                  <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                    {controlCode}
                  </span>
                )}
                <span className="max-w-[260px] truncate text-sm font-semibold text-foreground sm:max-w-[380px]">
                  {title}
                </span>
                {badges && (
                  <div className="hidden shrink-0 items-center gap-1 xl:flex">{badges}</div>
                )}
              </div>

              {hasTabs && tabs && onTabChange && (
                <div className="hidden items-center gap-1 md:flex">
                  {tabs.map((t) => {
                    const active = activeTab === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => onTabChange(t.key)}
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition cursor-pointer",
                          active
                            ? "bg-primary-soft font-semibold text-primary"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground",
                        )}
                      >
                        <span>{t.label}</span>
                        {t.count !== undefined && (
                          <span className="num text-[11px] opacity-75">{t.count}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex shrink-0 items-center gap-1.5">
                {actions && <div className="hidden items-center gap-1.5 sm:flex">{actions}</div>}
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  title="Back to top"
                  aria-label="Scroll to top"
                  onClick={() => {
                    const mainEl = document.getElementById("main");
                    if (mainEl) mainEl.scrollTo({ top: 0, behavior: "smooth" });
                    else window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="shrink-0 border-border text-muted-foreground hover:text-foreground"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export type ChainStageKey =
  "system" | "requirement" | "control" | "evidence" | "finding" | "poam" | "risk";

export interface TraceStageItem {
  key: ChainStageKey;
  label: string;
  count: number;
  detail: string;
}

export function TraceBand({
  stages,
  activeStage,
}: {
  stages: TraceStageItem[];
  activeStage: ChainStageKey;
}) {
  return (
    <div
      data-trace-band="true"
      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2"
    >
      {stages.map((stage, idx) => {
        const isCurrent = stage.key === activeStage;
        const isReached = stage.count > 0;
        return (
          <React.Fragment key={stage.key}>
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />}
            <span
              title={stage.detail}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[4px] px-2 py-0.5 text-[12px]",
                isCurrent
                  ? "bg-primary-soft font-semibold text-primary"
                  : isReached
                    ? "bg-[#f1f0f3] font-medium text-foreground"
                    : "text-muted-foreground",
              )}
            >
              <span>{stage.label}</span>
              <span
                className={cn(
                  "num text-[11.5px]",
                  isCurrent ? "text-primary" : "text-muted-foreground",
                )}
              >
                {stage.count}
              </span>
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
}

export function NextStepBanner({
  tone = "info",
  title,
  description,
  actionLabel,
  onAction,
}: {
  tone?: "info" | "warning" | "success";
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles =
    tone === "warning"
      ? "border-warning-border bg-warning-soft text-warning"
      : tone === "success"
        ? "border-success-border bg-success-soft text-success"
        : "border-info-border bg-info-soft text-info";
  const dotClass =
    tone === "warning" ? "bg-warning" : tone === "success" ? "bg-success" : "bg-info";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3",
        styles,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", dotClass)} aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold">{title}</div>
          <div className="text-[12.5px] opacity-90">{description}</div>
        </div>
      </div>
      {actionLabel && onAction && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAction}
          className="h-8 shrink-0 bg-background text-[12.5px] font-medium text-foreground"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

export function AsideLayout({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="grid items-start gap-6 @[820px]:grid-cols-[minmax(0,1fr)_316px] @[1020px]:grid-cols-[minmax(0,1fr)_328px]">
      <div className="min-w-0 space-y-6">{main}</div>
      <aside className="min-w-0 space-y-4 @[820px]:sticky @[820px]:top-4">{aside}</aside>
    </div>
  );
}

export interface DetailRow {
  label: string;
  value: React.ReactNode;
}

export function DetailsCard({
  title,
  rows,
  children,
}: {
  title: string;
  rows: DetailRow[];
  children?: React.ReactNode;
}) {
  return (
    <section className="space-y-3 pt-1">
      <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
      <dl className="space-y-2.5">
        {rows.map((r) => (
          <div
            key={r.label}
            className="grid grid-cols-[116px_minmax(0,1fr)] items-start gap-3 text-[13px]"
          >
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="min-w-0 break-words font-medium text-foreground">{r.value || "—"}</dd>
          </div>
        ))}
      </dl>
      {children && <div className="mt-4 border-t border-border pt-4">{children}</div>}
    </section>
  );
}

export function AuditTimelineCard({
  events,
  title = "Audit trail",
}: {
  events: AuditEvent[];
  title?: string;
}) {
  return (
    <Card className="gap-0 rounded-lg border-border bg-card p-5 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between p-0">
        <CardTitle className="text-sm font-semibold text-foreground">{title}</CardTitle>
        <span className="num text-xs text-muted-foreground">{events.length} events</span>
      </CardHeader>
      <CardContent className="p-0">
        {events.length === 0 ? (
          <p className="mt-3 text-[13px] text-muted-foreground">No audit activity recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border/70">
            {events.slice(0, 12).map((ev) => (
              <li key={ev.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <span className="text-[13px] font-medium text-foreground">{ev.summary}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    by {ev.actor} · {ev.action}
                  </span>
                </div>
                <span className="num shrink-0 text-[11.5px] text-muted-foreground">
                  {ev.created_at.slice(0, 16).replace("T", " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
