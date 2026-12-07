import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ArrowUp, ChevronRight, Sparkles } from "lucide-react";
import { useApp } from "../../context/AppContext";
import type { AuditEvent } from "../../types";

export interface BreadcrumbItem {
  label: string;
  route?: string;
}

export function RecordTrail({ items, current }: { items: BreadcrumbItem[]; current: string }) {
  const { navigate } = useApp();
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-[#6e7380]"
    >
      {items.map((item, i) => (
        <React.Fragment key={`${item.label}-${i}`}>
          {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9a9fab]" />}
          {item.route ? (
            <button
              type="button"
              onClick={() => navigate(item.route!)}
              className="rounded px-1 py-0.5 text-[#5e6370] transition hover:bg-[#f2f3f5] hover:text-[#1f2128] cursor-pointer whitespace-nowrap"
            >
              {item.label}
            </button>
          ) : (
            <span className="whitespace-nowrap text-[#5e6370]">{item.label}</span>
          )}
        </React.Fragment>
      ))}
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9a9fab]" />
      <span className="truncate font-semibold text-[#1f2128]">{current}</span>
    </nav>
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
      <section className={hasTabs ? "space-y-2.5" : "space-y-2.5 border-b border-[#e6e9ef] pb-4"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <RecordTrail items={trail} current={currentTrailLabel} />
          {stepper && <div className="shrink-0">{stepper}</div>}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 pb-1">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {controlCode && (
                <span className="shrink-0 rounded-md bg-[#eef4ff] px-2 py-0.5 font-mono text-[13px] font-semibold text-[#0b5cff]">
                  {controlCode}
                </span>
              )}
              <h1 className="min-w-0 text-[22px] font-semibold tracking-[-0.02em] text-[#1f2128]">
                {title}
              </h1>
              {badges && <div className="flex flex-wrap items-center gap-1.5">{badges}</div>}
            </div>
            {subtitle && <div className="text-[13px] text-[#5e6370]">{subtitle}</div>}
            {facts && facts.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[12.5px] text-[#5e6370]">
                {facts.map((f, idx) => (
                  <React.Fragment key={f.label}>
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-[#cfd4dc]">
                        ·
                      </span>
                    )}
                    <div className="inline-flex items-center gap-1.5">
                      <span>{f.label}:</span>
                      <span className="font-semibold text-[#1f2128]">{f.value}</span>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
        </div>

        {hasTabs && tabs && onTabChange && (
          <div
            role="tablist"
            aria-label={`${title} sections`}
            className="flex items-center gap-6 overflow-x-auto border-b border-[#e2e5ec] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {tabs.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => onTabChange(t.key)}
                  className={`relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap py-2.5 text-[13.5px] transition-colors cursor-pointer ${
                    active
                      ? "font-semibold text-[#18181d] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-t-full after:bg-[#0b5cff]"
                      : "font-medium text-[#5e6370] hover:text-[#18181d]"
                  }`}
                >
                  <span>{t.label}</span>
                  {t.count !== undefined && (
                    <span
                      className={`num inline-flex h-[18px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-medium leading-none ring-1 ring-inset ${
                        active
                          ? "bg-[#eef4ff] text-[#0b5cff] ring-[#cfe0ff]"
                          : "bg-[#f3f4f6] text-[#555b69] ring-[#e2e5ec]"
                      }`}
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {pinned &&
        createPortal(
          <div
            data-pinned-record-header="true"
            style={{ top: barBox.top, left: barBox.left, width: barBox.width }}
            className="fixed z-30 border-b border-[#e3e5e9] bg-white/95 backdrop-blur-md shadow-[0_4px_16px_-8px_rgba(24,24,29,0.14)]"
          >
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-7">
              <div className="flex min-w-0 items-center gap-2.5">
                {controlCode && (
                  <span className="shrink-0 rounded-md bg-[#e8efff] px-2 py-0.5 font-mono text-[12px] font-semibold text-[#0b5cff]">
                    {controlCode}
                  </span>
                )}
                <span className="max-w-[260px] truncate text-[14px] font-bold text-[#1f2128] sm:max-w-[380px]">
                  {title}
                </span>
                {badges && (
                  <div className="hidden xl:flex shrink-0 items-center gap-1">{badges}</div>
                )}
              </div>

              {hasTabs && tabs && onTabChange && (
                <div className="hidden md:flex items-center gap-1">
                  {tabs.map((t) => {
                    const active = activeTab === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => onTabChange(t.key)}
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-medium transition cursor-pointer ${
                          active
                            ? "bg-[#eef4ff] text-[#0b5cff] font-semibold"
                            : "text-[#5e6370] hover:bg-[#f4f5f7] hover:text-[#1f2128]"
                        }`}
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
                {actions && <div className="hidden sm:flex items-center gap-1.5">{actions}</div>}
                <button
                  type="button"
                  title="Back to top"
                  aria-label="Scroll to top"
                  onClick={() => {
                    const mainEl = document.getElementById("main");
                    if (mainEl) mainEl.scrollTo({ top: 0, behavior: "smooth" });
                    else window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#d6dae2] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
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
  const hasSystem = stages[0]?.key === "system";
  return (
    <div data-trace-band="true" className="rounded-xl border border-[#d5d9e2] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
          Traceability chain
        </span>
        <span className="text-[11.5px] text-[#6e7380]">
          {hasSystem ? "System → " : ""}Requirement → Control → Evidence → Finding → POA&amp;M →
          Risk
        </span>
      </div>
      <div
        className={`grid grid-cols-2 gap-2.5 @[600px]:grid-cols-3 ${
          stages.length > 6 ? "@[960px]:grid-cols-7" : "@[880px]:grid-cols-6"
        }`}
      >
        {stages.map((stage) => {
          const isCurrent = stage.key === activeStage;
          const isReached = stage.count > 0;
          return (
            <div
              key={stage.key}
              className={`flex flex-col justify-between rounded-[10px] border p-3 text-left ${
                isCurrent
                  ? "border-[#0b5cff]/50 bg-[#f4f7ff]"
                  : isReached
                    ? "border-[#e3e5e9] bg-white"
                    : "border-dashed border-[#dfe2e8] bg-[#fafbfc] opacity-80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[11px] font-semibold uppercase tracking-[0.03em] ${
                    isCurrent ? "text-[#0b5cff]" : isReached ? "text-[#4a4f5c]" : "text-[#8c92a0]"
                  }`}
                >
                  {stage.label}
                </span>
                <span
                  className={`num rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${
                    isCurrent
                      ? "bg-[#e8efff] text-[#0b5cff]"
                      : stage.count > 0
                        ? "bg-[#f2f3f5] text-[#1f2128]"
                        : "bg-[#f4f5f7] text-[#8c92a0]"
                  }`}
                >
                  {stage.count}
                </span>
              </div>
              <div
                className={`mt-2 truncate text-[12.5px] font-medium ${
                  isReached || isCurrent ? "text-[#1f2128]" : "text-[#8c92a0]"
                }`}
              >
                {stage.detail}
              </div>
            </div>
          );
        })}
      </div>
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
      ? "border-[#f3d8a7] bg-[#fffaf0] text-[#784800]"
      : tone === "success"
        ? "border-[#b7ebd5] bg-[#f3fbf7] text-[#085c3d]"
        : "border-[#d6e2ff] bg-[#f4f7ff] text-[#0c3f9e]";

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-4 py-3 ${styles}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold">{title}</div>
          <div className="text-[12.5px] opacity-90">{description}</div>
        </div>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-[12.5px] font-medium text-[#1f2128] ring-1 ring-black/10 transition hover:bg-[#f8f9fa] cursor-pointer"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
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
    <div className="rounded-xl border border-[#d5d9e2] bg-white p-5">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
        {title}
      </h2>
      <dl className="mt-3 divide-y divide-[#f0f1f4]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
            <dt className="shrink-0 text-[#6e7380]">{r.label}</dt>
            <dd className="min-w-0 text-right font-medium text-[#1f2128] break-words">
              {r.value || "—"}
            </dd>
          </div>
        ))}
      </dl>
      {children && <div className="mt-4 border-t border-[#ebedf0] pt-4">{children}</div>}
    </div>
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
    <div className="rounded-xl border border-[#d5d9e2] bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-[#1f2128]">{title}</h2>
        <span className="num text-[12px] text-[#6e7380]">{events.length} events</span>
      </div>
      {events.length === 0 ? (
        <p className="mt-3 text-[13px] text-[#6e7380]">No audit activity recorded yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[#f0f1f4]">
          {events.slice(0, 12).map((ev) => (
            <li key={ev.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <span className="font-medium text-[13px] text-[#1f2128]">{ev.summary}</span>
                <span className="ml-2 text-[12px] text-[#6e7380]">
                  by {ev.actor} · {ev.action}
                </span>
              </div>
              <span className="num shrink-0 text-[11.5px] text-[#8c92a0]">
                {ev.created_at.slice(0, 16).replace("T", " ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
