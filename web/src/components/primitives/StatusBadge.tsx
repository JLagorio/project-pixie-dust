const TONE_STYLES = {
  ok: {
    pill: "bg-[#eaf7f0] text-[#0b7a53]",
    dot: "bg-[#109868]",
  },
  bad: {
    pill: "bg-[#fef0ee] text-[#c43230]",
    dot: "bg-[#d93f3d]",
  },
  warn: {
    pill: "bg-[#fef5e4] text-[#a86200]",
    dot: "bg-[#d98200]",
  },
  neutral: {
    pill: "bg-[#f1f2f5] text-[#4a4f5c]",
    dot: "bg-[#8c92a0]",
  },
} as const;

type Tone = keyof typeof TONE_STYLES;

function resolveTone(label: string): Tone {
  const s = String(label || "").toLowerCase();
  if (
    /satisfied|accepted|approved|implemented|not a finding|completed|done|qualified|connected|authorized|adopted|cleared|effective|verified|published|mitigated|\bactive\b|\bpassed\b|\bready\b|\breviewed\b|in baseline/.test(
      s,
    ) &&
    !/partially|other than|not assessed|not implemented|inactive|disconnected/.test(s)
  ) {
    return "ok";
  }
  if (/critical|high|cat i\b|blocked|needs revision|rejected|other than satisfied|denied|expired|exposed|disconnected/.test(s)) {
    return "bad";
  }
  if (s === "open") {
    return "bad";
  }
  if (
    /partial|moderate|medium|cat ii\b|in progress|in review|in remediation|in assessment|in preparation|pending|due soon|conditions|monitoring|offer/.test(
      s,
    )
  ) {
    return "warn";
  }
  return "neutral";
}

export function StatusBadge({
  label,
  variant = "pill",
}: {
  label: string;
  variant?: "pill" | "dot";
}) {
  const tone = resolveTone(label);
  const style = TONE_STYLES[tone];

  if (variant === "dot") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-[#353a46] whitespace-nowrap">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${style.pill}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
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
  if (!value) return <span className="text-xs text-[#8c92a0]">—</span>;
  const formatted = formatShortDate(value);
  let toneClass = "text-[#4a4f5c]";
  if (!closed) {
    const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const diffDays = Math.round((target - today) / 86_400_000);
      if (diffDays < 0) toneClass = "font-medium text-[#c43230]";
      else if (diffDays <= 14) toneClass = "font-medium text-[#a86200]";
    }
  }
  return <span className={`num whitespace-nowrap text-[12.5px] ${toneClass}`}>{formatted}</span>;
}
