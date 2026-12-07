import { cn } from "cn";

const TONE_STYLES = {
  ok: {
    pill: "bg-success-soft text-success",
    dot: "bg-success",
  },
  bad: {
    pill: "bg-danger-soft text-danger",
    dot: "bg-danger",
  },
  warn: {
    pill: "bg-warning-soft text-warning",
    dot: "bg-warning",
  },
  info: {
    pill: "bg-info-soft text-info",
    dot: "bg-info",
  },
  neutral: {
    pill: "bg-[#f0eff2] text-[#51525a]",
    dot: "bg-[#9a9aa3]",
  },
} as const;

export type StatusTone = keyof typeof TONE_STYLES;

function resolveTone(label: string): StatusTone {
  const s = String(label || "").trim().toLowerCase();
  if (!s) return "neutral";

  if (
    /\b(not reviewed|not assessed|not applicable|not listed|no evidence|no requirement|inactive|retired|archived|sunset|deactivated|in baseline|active|fielded|planned|open|unset|local)\b/.test(
      s,
    ) ||
    s === "n/a"
  ) {
    return "neutral";
  }

  if (
    /\b(fail|failed|critical|high|cat i|blocked|needs revision|needs remediation|rejected|other than satisfied|denied|expired|missing|not implemented|red|very high|exposed|disconnected)\b/.test(
      s,
    )
  ) {
    return "bad";
  }

  if (
    /\b(delayed|stale|attention|partial|partially|moderate|medium|cat ii|in progress|in review|in remediation|in assessment|in preparation|pending|due soon|conditions|monitoring|offer|offered|yellow|mitigating|requested|temporary)\b/.test(
      s,
    )
  ) {
    return "warn";
  }

  if (
    /\b(green|pass|passed|satisfied|accepted|approved|implemented|not a finding|completed|done|qualified|connected|authorized|adopted|cleared|effective|verified|published|mitigated|ready|reviewed|fixed)\b/.test(
      s,
    )
  ) {
    return "ok";
  }

  return "neutral";
}

function StatusGlyph({ tone }: { tone: StatusTone }) {
  if (tone === "ok") {
    return (
      <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0" aria-hidden="true">
        <circle cx="6" cy="6" r="5" fill="currentColor" />
        <path
          d="M3.6 6.1L5.2 7.7L8.5 4.4"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === "warn") {
    return (
      <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0" aria-hidden="true">
        <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.35" />
        <path
          d="M6 3.5V6.2L7.7 7.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === "bad") {
    return (
      <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0" aria-hidden="true">
        <circle cx="6" cy="6" r="5" fill="currentColor" />
        <path
          d="M4.3 4.3L7.7 7.7M7.7 4.3L4.3 7.7"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0" aria-hidden="true">
      <circle
        cx="6"
        cy="6"
        r="4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray="2.2 1.8"
      />
    </svg>
  );
}

export function StatusBadge({
  label,
  variant = "pill",
  tone,
}: {
  label: string;
  variant?: "pill" | "dot";
  tone?: StatusTone;
}) {
  const rawTone = tone ?? resolveTone(label);
  const resolvedTone: StatusTone = rawTone === "info" ? "neutral" : rawTone;
  const style = TONE_STYLES[resolvedTone];

  if (variant === "dot") {
    return (
      <span className="inline-flex shrink-0 items-center gap-2 text-[13px] font-normal text-foreground whitespace-nowrap">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", style.dot)} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap",
        style.pill,
      )}
    >
      <StatusGlyph tone={resolvedTone} />
      <span>{label}</span>
    </span>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatShortDate(raw?: string | null): string {
  if (!raw) return "—";
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return raw;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return raw;
  return `${MONTHS[month]} ${day}, ${year}`;
}

export function DueDate({
  value,
  closed = false,
}: {
  value?: string | null;
  closed?: boolean;
}) {
  if (!value) return <span className="text-xs text-muted-foreground">—</span>;
  const formatted = formatShortDate(value);
  let toneClass = "text-muted-foreground";
  if (!closed) {
    const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const diffDays = Math.round((target - today) / 86_400_000);
      if (diffDays < 0) toneClass = "font-medium text-danger";
      else if (diffDays <= 14) toneClass = "font-medium text-warning";
    }
  }
  return <span className={cn("num whitespace-nowrap text-[12.5px]", toneClass)}>{formatted}</span>;
}
