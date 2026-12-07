import React from "react";
import { Check } from "lucide-react";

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
  const size = 96;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  let offset = 0;
  const arcs = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const frac = total > 0 ? s.value / total : 0;
      const len = frac * c;
      const gap = segments.filter((x) => x.value > 0).length > 1 ? 2.5 : 0;
      const dashLen = Math.max(0, len - gap);
      const start = offset;
      offset += len;
      return { ...s, dashLen, start };
    });

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#d5d9e2] bg-white p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-[#1f2128]">{title}</h2>
        {headerRight}
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#eaedf2"
              strokeWidth={stroke}
            />
            {arcs.map((a) => {
              const dimmed = Boolean(activeKey && activeKey !== a.key);
              return (
                <circle
                  key={a.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${a.dashLen} ${c - a.dashLen}`}
                  strokeDashoffset={-a.start}
                  opacity={dimmed ? 0.3 : 1}
                  className={onSelect ? "cursor-pointer transition-opacity" : "transition-opacity"}
                  onClick={() => onSelect?.(a.key)}
                />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="num text-[20px] font-bold leading-tight tracking-[-0.02em] text-[#1f2128]">
              {centerValue}
            </span>
            <span className="text-[11px] font-medium text-[#6e7380]">{centerLabel}</span>
          </div>
        </div>

        <div className="min-w-[160px] flex-1 space-y-1">
          {segments.map((seg) => {
            const isActive = activeKey === seg.key;
            const clickable = Boolean(onSelect);
            return (
              <button
                key={seg.key}
                type="button"
                disabled={!clickable}
                onClick={() => onSelect?.(seg.key)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1 text-left text-[12.5px] transition ${
                  isActive
                    ? "bg-[#eef4ff] font-semibold text-[#0b5cff]"
                    : clickable
                      ? "text-[#353a46] hover:bg-[#f5f7fa] cursor-pointer"
                      : "text-[#353a46]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{seg.label}</span>
                </span>
                <span className="num shrink-0 font-semibold text-[#1f2128]">{seg.value}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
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
  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#d5d9e2] bg-white p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-[#1f2128]">{title}</h2>
        {headerRight}
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center">
        <div className="min-w-0 space-y-2.5">
          <div>
            <div className="num text-[24px] font-bold leading-tight tracking-[-0.02em] text-[#1f2128]">
              {headline}
            </div>
            <div className="mt-0.5 text-[12px] text-[#5e6370]">{subtitle}</div>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#eaedf2]">
            {segments.map((seg, i) =>
              seg.pct > 0 ? (
                <div
                  key={i}
                  className="h-full transition-all"
                  style={{ width: `${Math.min(100, seg.pct)}%`, backgroundColor: seg.color }}
                />
              ) : null,
            )}
          </div>
          <div className="flex items-center justify-between text-[11.5px] text-[#5e6370]">
            <span className="num">{footerLeft}</span>
            <span className="num">{footerRight}</span>
          </div>
        </div>

        {insetMetrics && insetMetrics.length > 0 && (
          <div className="space-y-2">
            {insetMetrics.map((m) => {
              const Wrapper = m.onClick ? "button" : "div";
              return (
                <Wrapper
                  key={m.label}
                  {...(m.onClick ? { type: "button" as const, onClick: m.onClick } : {})}
                  className={`block w-full rounded-lg bg-[#f5f7fa] px-3 py-2 text-left ${
                    m.onClick ? "transition hover:bg-[#edf1f7] cursor-pointer" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-medium text-[#1f2128]">{m.label}</span>
                    <span className="num shrink-0 text-[11.5px] font-medium text-[#5e6370]">
                      {m.fraction}
                    </span>
                  </div>
                  {m.pct !== undefined ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e2e6ed]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(0, m.pct))}%`,
                            backgroundColor: m.barColor || "#109868",
                          }}
                        />
                      </div>
                      <span className="num w-8 text-right text-[11px] font-medium text-[#4a4f5c]">
                        {m.pct}%
                      </span>
                    </div>
                  ) : m.detail ? (
                    <div className="mt-0.5 truncate text-[11px] text-[#5e6370]">{m.detail}</div>
                  ) : null}
                </Wrapper>
              );
            })}
          </div>
        )}
      </div>
    </div>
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
  const color = clamped >= 75 ? "#109868" : clamped >= 40 ? "#d98200" : "#0b5cff";

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {clamped >= 100 ? (
        <span
          className="inline-grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#109868] text-white"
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
            stroke="#dde2ea"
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
      <span className="num text-[12.5px] font-medium text-[#1f2128]">
        {label ?? `${clamped}%`}
      </span>
    </span>
  );
}

export function OwnerCell({ name }: { name?: string | null }) {
  const clean = (name || "").trim();
  if (!clean) {
    return <span className="text-[12.5px] text-[#8c92a0]">Unassigned</span>;
  }
  const initials = clean
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-[#353a46]">
      <span
        className="inline-grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#edf0f5] text-[9.5px] font-semibold text-[#4a4f5c]"
        aria-hidden="true"
      >
        {initials}
      </span>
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
    score >= 16
      ? "bg-[#d93f3d] text-white"
      : score >= 10
        ? "bg-[#e57a00] text-white"
        : score >= 6
          ? "bg-[#f5b700] text-[#1f2128]"
          : "bg-[#109868] text-white";
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span
        className={`num inline-grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[11.5px] font-bold ${style}`}
        title={`Risk score ${score} / 25`}
      >
        {score}
      </span>
      {label && <span className="text-[12.5px] text-[#4a4f5c]">{label}</span>}
    </span>
  );
}
