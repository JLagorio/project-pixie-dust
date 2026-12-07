import React from "react";
import { Check } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "cn";

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function DonutSummaryCard({
  title,
  centerValue,
  centerLabel,
  segments,
  activeKey,
  onSelect,
  headerRight,
}: {
  title: string;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
  activeKey?: string | null;
  onSelect?: (key: string) => void;
  headerRight?: React.ReactNode;
}) {
  const total = segments.reduce((acc, s) => acc + s.value, 0);

  return (
    <Card className="flex flex-col justify-between gap-3 rounded-xl border-border bg-card p-4 text-card-foreground shadow-none">
      <CardHeader className="flex flex-row items-baseline justify-between gap-2 p-0">
        <CardTitle className="text-[13px] font-semibold text-foreground">{title}</CardTitle>
        <div className="flex items-baseline gap-1.5">
          <span className="num text-xl font-semibold leading-none tracking-[-0.02em] text-foreground">
            {centerValue}
          </span>
          {centerLabel && (
            <span className="text-xs font-medium text-muted-foreground">{centerLabel}</span>
          )}
          {headerRight}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3 p-0">
        <div
          className="flex h-2 w-full gap-px overflow-hidden rounded-full bg-muted"
          aria-hidden="true"
        >
          {total > 0 &&
            segments
              .filter((s) => s.value > 0)
              .map((seg) => {
                const dimmed = Boolean(activeKey && activeKey !== seg.key);
                return (
                  <div
                    key={seg.key}
                    style={{
                      width: `${(seg.value / total) * 100}%`,
                      backgroundColor: seg.color,
                      opacity: dimmed ? 0.35 : 1,
                    }}
                    className={cn("h-full transition-all", onSelect && "cursor-pointer")}
                    onClick={() => onSelect?.(seg.key)}
                  />
                );
              })}
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          {segments.map((seg) => {
            const isActive = activeKey === seg.key;
            const clickable = Boolean(onSelect);
            return (
              <button
                key={seg.key}
                type="button"
                disabled={!clickable}
                onClick={() => onSelect?.(seg.key)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-xs transition",
                  isActive
                    ? "bg-muted font-semibold text-foreground ring-1 ring-foreground/15"
                    : clickable
                      ? "text-muted-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                      : "text-muted-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{seg.label}</span>
                </span>
                <span className="num shrink-0 font-semibold text-foreground">{seg.value}</span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export interface InsetMetricItem {
  label: string;
  fraction: string;
  pct?: number;
  barColor?: string;
  detail?: string;
  onClick?: () => void;
}

export function ProgressSummaryCard({
  title,
  headline,
  subtitle,
  segments,
  footerLeft,
  footerRight,
  headerRight,
  insetMetrics,
}: {
  title: string;
  headline: string;
  subtitle: string;
  segments: Array<{ pct: number; color: string }>;
  footerLeft: string;
  footerRight: string;
  headerRight?: React.ReactNode;
  insetMetrics?: InsetMetricItem[];
}) {
  const primarySeg = segments[0];
  const primaryPct = Math.min(100, Math.max(0, primarySeg?.pct ?? 0));
  const primaryColor = primarySeg?.color || "var(--success)";

  return (
    <Card className="flex flex-col justify-between gap-3 rounded-xl border-border bg-card p-4 text-card-foreground shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
        <CardTitle className="text-[13px] font-semibold text-foreground">{title}</CardTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {footerRight && <span className="num">{footerRight}</span>}
          {headerRight}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3 p-0">
        <div className="flex items-baseline justify-between gap-3">
          <span className="num text-[26px] font-semibold leading-none tracking-[-0.02em] text-foreground">
            {headline}
          </span>
          {subtitle && (
            <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
          )}
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          {primaryPct > 0 && (
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${primaryPct}%`, backgroundColor: primaryColor }}
            />
          )}
        </div>

        {insetMetrics && insetMetrics.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 border-t border-border/70 pt-2.5 sm:grid-cols-3">
            {insetMetrics.map((m) => {
              const Wrapper = m.onClick ? "button" : "div";
              return (
                <Wrapper
                  key={m.label}
                  {...(m.onClick ? { type: "button" as const, onClick: m.onClick } : {})}
                  className={cn(
                    "min-w-0 text-left",
                    m.onClick && "rounded-md px-1 -mx-1 py-0.5 transition hover:bg-muted/60 cursor-pointer",
                  )}
                >
                  <div className="truncate text-[11px] font-medium text-muted-foreground">
                    {m.label}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="num text-[13px] font-semibold text-foreground">
                      {m.fraction}
                    </span>
                    {m.pct !== undefined && (
                      <span className="num text-[11px] text-muted-foreground">{m.pct}%</span>
                    )}
                  </div>
                  {m.pct === undefined && m.detail && (
                    <div className="truncate text-[11px] text-muted-foreground">{m.detail}</div>
                  )}
                </Wrapper>
              );
            })}
          </div>
        ) : footerLeft ? (
          <div className="text-[11.5px] text-muted-foreground">
            <span className="num">{footerLeft}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function MiniProgressRing({
  pct,
  label,
}: {
  pct: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const size = 16;
  const stroke = 2.2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  const color =
    clamped >= 75
      ? "var(--success)"
      : clamped >= 40
        ? "var(--warning)"
        : clamped > 0
          ? "var(--danger)"
          : "var(--muted-foreground)";

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {clamped >= 100 ? (
        <span
          className="inline-grid h-4 w-4 shrink-0 place-items-center rounded-full bg-success text-success-foreground"
          aria-hidden="true"
        >
          <Check className="h-2.5 w-2.5 stroke-[3]" />
        </span>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 shrink-0"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--border)"
            strokeWidth={stroke}
            strokeDasharray={clamped === 0 ? "2.5 2.5" : undefined}
          />
          {clamped > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={color}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${c - dash}`}
              strokeLinecap="round"
            />
          )}
        </svg>
      )}
      <span className="num text-[12.5px] font-medium text-foreground">
        {label ?? `${clamped}%`}
      </span>
    </span>
  );
}

export function OwnerCell({ name }: { name?: string | null }) {
  const clean = (name || "").trim();
  if (!clean) {
    return <span className="text-[12.5px] text-muted-foreground">Unassigned</span>;
  }
  const initials = clean
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-foreground">
      <Avatar size="sm" className="h-5 w-5">
        <AvatarFallback className="bg-muted text-[9.5px] font-semibold text-muted-foreground">
          {initials}
        </AvatarFallback>
      </Avatar>
      <span className="truncate">{clean}</span>
    </span>
  );
}

export function riskScoreNumber(likelihood?: string, impact?: string): number {
  const map = (v?: string) => {
    switch ((v || "").trim().toLowerCase()) {
      case "very low":
        return 1;
      case "low":
        return 2;
      case "moderate":
      case "medium":
        return 3;
      case "high":
        return 4;
      case "very high":
      case "critical":
        return 5;
      default:
        return 3;
    }
  };
  return map(likelihood) * map(impact);
}

export function ScoreCircle({ score, label }: { score: number; label?: string }) {
  const style =
    score >= 20
      ? "bg-danger-soft text-danger"
      : score >= 12
        ? "bg-warning-soft text-warning"
        : "bg-muted text-foreground";
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span
        className={cn(
          "num inline-flex h-5 min-w-6 items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-semibold",
          style,
        )}
        title={`Risk score ${score} / 25`}
      >
        {score}
      </span>
      {label && <span className="text-[12.5px] text-muted-foreground">{label}</span>}
    </span>
  );
}
