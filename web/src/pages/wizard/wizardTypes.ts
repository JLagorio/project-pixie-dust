import { RMF_ROLES } from "@/lib/vocabulary";
import type { CommonProviderRecord, EnclaveRecord } from "@/types";

export type StartMode = "product" | "itcsc" | "blank" | "import" | "copy";
export type CiaLevel = "Low" | "Moderate" | "High";

export interface WizardElement {
  k: string;
  code: string;
  name: string;
  kind: string;
  parent_code: string;
  from: "product" | "added" | "library" | "copy" | "import";
  library_pin: string;
  library_pin_version: number;
  component_id?: string;
  claimed_controls: string[];
  state: "kept" | "modified" | "removed";
  modified_kinds: string[];
  why: string;
}

export interface WizardSystem {
  id: string;
  name: string;
  code: string;
  kind: string;
  owner: string;
  cia: [CiaLevel, CiaLevel, CiaLevel];
  info: string[];
  rationale: string;
  aiDrafted: boolean;
  open: boolean;
  prefix: string;
  elements: WizardElement[];
}

export interface TailoringDecision {
  code: string;
  act: "add" | "remove";
  why: string;
}

export interface WizardHostOption {
  id: string;
  name: string;
  summary: string;
  inheritedCount?: number;
}

export interface ImportedFileMeta {
  name: string;
  sizeLabel: string;
  summary: string;
  parsedControls: string[];
  isDemoItcsc?: boolean;
}

export const STEPS = [
  {
    key: "start",
    label: "Start",
    title: "How do you want to start?",
    lead: "Choose where the program's systems, baseline and team come from. Every later step stays editable.",
  },
  {
    key: "details",
    label: "Program",
    title: "Program",
    lead: "Name the program and say what it is for.",
  },
  {
    key: "systems",
    label: "Systems",
    title: "Systems and categorization",
    lead: "Categorize before you select: the levels set here suggest the control baseline in the next step.",
  },
  {
    key: "baseline",
    label: "Baseline",
    title: "Control baseline",
    lead: "Start from the baseline the categorization suggests, then stack overlays and tailor it for this program.",
  },
  {
    key: "team",
    label: "Team",
    title: "Team",
    lead: "Name who holds each RMF role. The app holds the roles to their acts.",
  },
  {
    key: "review",
    label: "Review",
    title: "Review and create",
    lead: "Check each step, then create everything in one save.",
  },
] as const;

export const LEVELS: CiaLevel[] = ["Low", "Moderate", "High"];
export const DIMS = ["Confidentiality", "Integrity", "Availability"] as const;

export const INFO_TYPES: Array<{ id: string; label: string; cia: [number, number, number] }> = [
  { id: "fire", label: "Fire control and targeting data", cia: [2, 2, 1] },
  { id: "keys", label: "Cryptographic key material", cia: [2, 2, 1] },
  { id: "guidance", label: "Guidance and navigation data", cia: [1, 2, 1] },
  { id: "commands", label: "Datalink and launch commands", cia: [2, 2, 2] },
  { id: "mission", label: "Mission data loads", cia: [1, 2, 1] },
  { id: "ops", label: "Operations and scheduling data", cia: [1, 1, 1] },
  { id: "telemetry", label: "Flight test telemetry", cia: [1, 1, 0] },
  { id: "audit", label: "Security audit records", cia: [1, 2, 0] },
  { id: "maint", label: "Maintenance and fault records", cia: [0, 1, 0] },
  { id: "supply", label: "Supply chain and provenance records", cia: [0, 1, 0] },
];

export const STARTER_HOST_SYSTEMS: WizardHostOption[] = [
  {
    id: "F-16 Block 70",
    name: "F-16 Block 70",
    inheritedCount: 31,
    summary:
      "F-16 Block 70 offers 44 controls of the suggested baseline: 31 inherited by default and 13 hybrid, each changeable later. (ATO through Oct 2028)",
  },
  {
    id: "C-130J",
    name: "C-130J",
    inheritedCount: 26,
    summary:
      "C-130J offers 38 controls of the suggested baseline: 26 inherited by default and 12 hybrid, each changeable later. (ATO through Jun 2028)",
  },
  {
    id: "AWS GovCloud (IL5)",
    name: "AWS GovCloud (IL5)",
    inheritedCount: 52,
    summary:
      "AWS GovCloud (IL5) offers 68 controls of the suggested baseline: 52 inherited by default and 16 hybrid, each changeable later. (DoD IL5 PA active)",
  },
];

export function buildHostOptions(
  enclaves: EnclaveRecord[],
  providers: CommonProviderRecord[],
): WizardHostOption[] {
  const seen = new Set<string>();
  const out: WizardHostOption[] = [
    {
      id: "",
      name: "None",
      summary: "No host system: every control of the baseline is the program's own.",
    },
  ];
  const pushOpt = (opt: WizardHostOption) => {
    const key = opt.id.toLowerCase();
    if (!opt.id || seen.has(key)) return;
    seen.add(key);
    out.push(opt);
  };

  for (const p of providers) {
    pushOpt({
      id: p.name,
      name: p.name,
      inheritedCount: p.inherited_controls.length,
      summary: `${p.name} offers ${p.inherited_controls.length} inherited controls (${p.provider_type} · ${p.status}${p.ato_expires ? ` · ATO expires ${p.ato_expires}` : ""}).`,
    });
  }
  for (const e of enclaves) {
    pushOpt({
      id: e.name,
      name: e.name,
      summary: `${e.name} enclave (${e.classification} · ${e.impact_level} · ${e.host_env} · ${e.status}).`,
    });
  }
  for (const starter of STARTER_HOST_SYSTEMS) {
    pushOpt(starter);
  }
  return out;
}

const byRmfMatch = (prefix: string, fallback: string) =>
  RMF_ROLES.find((r) => r.toLowerCase().includes(prefix.toLowerCase())) || fallback;

export const WIZARD_ROLES = [
  {
    key: "ao" as const,
    label: byRmfMatch("Authorizing Official", "Authorizing Official (AO)"),
    hint: "Only the AO signs authorization decisions.",
    required: true,
  },
  {
    key: "issm" as const,
    label: byRmfMatch("ISSM", "ISSM"),
    hint: "Information system security manager. Submits the authorization package.",
    required: true,
  },
  {
    key: "isso" as const,
    label: byRmfMatch("ISSO", "ISSO"),
    hint: "Information system security officer. Runs the system's security day to day.",
    required: true,
  },
  {
    key: "owner" as const,
    label: byRmfMatch("System Owner", "System Owner (SO)"),
    hint: "Answers for the authorization boundary system.",
    required: true,
  },
  {
    key: "lead" as const,
    label: byRmfMatch("Lead Assessor", "Lead Assessor (SCA)"),
    hint: "Only the lead assessor publishes assessment results.",
    required: true,
  },
  {
    key: "assessors" as const,
    label: byRmfMatch("Assessor (SCA)", "Assessor (SCA)"),
    hint: "Usually named with the assessment plan.",
    required: false,
  },
];

export const NIST_FAMILIES: Array<[string, string]> = [
  ["AC", "Access Control"],
  ["AT", "Awareness and Training"],
  ["AU", "Audit and Accountability"],
  ["CA", "Assessment, Authorization, and Monitoring"],
  ["CM", "Configuration Management"],
  ["CP", "Contingency Planning"],
  ["IA", "Identification and Authentication"],
  ["IR", "Incident Response"],
  ["MA", "Maintenance"],
  ["MP", "Media Protection"],
  ["PE", "Physical and Environmental Protection"],
  ["PL", "Planning"],
  ["PM", "Program Management"],
  ["PS", "Personnel Security"],
  ["PT", "PII Processing and Transparency"],
  ["RA", "Risk Assessment"],
  ["SA", "System and Services Acquisition"],
  ["SC", "System and Communications Protection"],
  ["SI", "System and Information Integrity"],
  ["SR", "Supply Chain Risk Management"],
];

export const DEMO_ITCSC = {
  file: "CustomerD_X800-EL_ITCSC.pdf",
  size: "1.2 MB",
  form: "AF ITCSC v2.0",
  read: 37,
  of: 41,
  name: "X800 Missile · Eject Launch · Customer D",
  acronym: "X800-EL-CUSD",
  mission:
    "Field X800 Missile's Eject Launch configuration on Customer D's launcher: the missile, its launcher interface and the ground equipment that loads and tests it, under Customer D's authorization to operate.",
  cia: ["High", "High", "Moderate"] as [CiaLevel, CiaLevel, CiaLevel],
  info: ["fire", "keys", "guidance", "mission"],
  rationale:
    "From the ITCSC's section 10: fire control and targeting data and cryptographic key material set confidentiality and integrity High. Availability is Moderate: the launcher holds a ready spare.",
  team: {
    ao: "R. Calloway",
    issm: "Joel Barrantes",
    isso: "Nadia Fournier",
    owner: "Sarah Chen",
    lead: "D. Okafor",
  },
  interfaces: [
    ["Launcher umbilical", "Ethernet", "Fire control commands in, missile status out"],
    ["Mission data loads", "Removable media", "Mission data in"],
    ["Weapon datalink", "RF", "In-flight updates in, status out"],
    ["Depot test set", "Maintenance port", "Test commands in, fault logs out"],
  ],
  signed: [
    ["Sarah Chen", "Program manager", "Nov 6, 2026"],
    ["R. Calloway", "Authorizing official", "Nov 12, 2026"],
  ],
};

let seqCounter = 0;
export const uid = (p: string) => `${p}-${++seqCounter}`;

export function levelIdx(l: CiaLevel): number {
  return l === "High" ? 2 : l === "Moderate" ? 1 : 0;
}

export function suggestBaseline(cia: [CiaLevel, CiaLevel, CiaLevel]): {
  key: "LOW" | "MODERATE" | "HIGH";
  profileId: string;
  label: string;
  why: string;
} {
  const top = Math.max(levelIdx(cia[0]), levelIdx(cia[1]), levelIdx(cia[2]));
  const dims = DIMS.filter((_, i) => levelIdx(cia[i]) === top);
  const dimText =
    dims.length === 1
      ? `${dims[0]} is ${LEVELS[top]}`
      : dims.length === 2
        ? `${dims[0]} and ${dims[1]} are ${LEVELS[top]}`
        : `Confidentiality, Integrity and Availability are ${LEVELS[top]}`;
  if (top === 2) return { key: "HIGH", profileId: "nist-high", label: "High", why: dimText };
  if (top === 1) return { key: "MODERATE", profileId: "nist-moderate", label: "Moderate", why: dimText };
  return { key: "LOW", profileId: "nist-low", label: "Low", why: dimText };
}

export function orderElements(els: WizardElement[]): Array<{ el: WizardElement; depth: number }> {
  const codes = new Set(els.map((e) => e.code));
  const kids = new Map<string, WizardElement[]>();
  for (const e of els) {
    const p = e.parent_code && codes.has(e.parent_code) ? e.parent_code : "";
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p)!.push(e);
  }
  const out: Array<{ el: WizardElement; depth: number }> = [];
  const walk = (p: string, d: number) => {
    for (const child of kids.get(p) || []) {
      out.push({ el: child, depth: d });
      walk(child.code, d + 1);
    }
  };
  walk("", 0);
  return out;
}

export function formatDateLong(iso: string): string {
  if (!iso) return "No date";
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function daysBetween(a: string, b: string): number | null {
  if (!a || !b) return null;
  const da = new Date(`${a}T12:00:00`).getTime();
  const db = new Date(`${b}T12:00:00`).getTime();
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.round((db - da) / 86400000);
}

export function normalizeCiaLevel(raw?: string | null): CiaLevel | null {
  const s = (raw || "").trim().toLowerCase();
  if (s.includes("high")) return "High";
  if (s.includes("moderate") || s.includes("medium")) return "Moderate";
  if (s.includes("low")) return "Low";
  return null;
}

export interface ParsedSspResult {
  systemName?: string;
  systemAcronym?: string;
  mission?: string;
  cia?: [CiaLevel, CiaLevel, CiaLevel];
  controlCodes: string[];
  summary: string;
}

export function parseUploadedSspOrItcsc(filename: string, rawText: string): ParsedSspResult {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json")) {
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const ssp = (parsed["system-security-plan"] as Record<string, unknown> | undefined) || parsed;
      const meta = ssp["metadata"] as Record<string, unknown> | undefined;
      const chars = ssp["system-characteristics"] as Record<string, unknown> | undefined;
      const ctrlImpl = ssp["control-implementation"] as Record<string, unknown> | undefined;

      const sysName =
        (chars?.["system-name"] as string | undefined) ||
        (meta?.["title"] as string | undefined) ||
        (parsed["name"] as string | undefined);
      const sysAcronym =
        (chars?.["system-name-short"] as string | undefined) ||
        (parsed["code"] as string | undefined);
      const mission =
        (chars?.["description"] as string | undefined) ||
        (parsed["description"] as string | undefined);

      const impact = chars?.["security-impact-level"] as Record<string, string> | undefined;
      const c = normalizeCiaLevel(impact?.["security-objective-confidentiality"]);
      const i = normalizeCiaLevel(impact?.["security-objective-integrity"]);
      const a = normalizeCiaLevel(impact?.["security-objective-availability"]);
      const sens = normalizeCiaLevel(chars?.["security-sensitivity-level"] as string | undefined);
      const cia: [CiaLevel, CiaLevel, CiaLevel] | undefined =
        c && i && a ? [c, i, a] : sens ? [sens, sens, sens] : undefined;

      const implReqs = Array.isArray(ctrlImpl?.["implemented-requirements"])
        ? (ctrlImpl?.["implemented-requirements"] as Array<Record<string, unknown>>)
        : [];
      const codes = new Set<string>();
      for (const req of implReqs) {
        const cid = typeof req["control-id"] === "string" ? req["control-id"].toUpperCase() : "";
        if (cid) codes.add(cid);
      }
      if (codes.size === 0 && Array.isArray(parsed["controls"])) {
        for (const item of parsed["controls"] as unknown[]) {
          if (typeof item === "string") codes.add(item.toUpperCase());
        }
      }
      const list = Array.from(codes);
      return {
        systemName: sysName,
        systemAcronym: sysAcronym,
        mission,
        cia,
        controlCodes: list,
        summary: `OSCAL JSON${cia ? ` · ${cia.join(" / ")}` : ""}${list.length ? ` · ${list.length} controls matched` : ""}`,
      };
    } catch {
      // Fall through to text extraction if malformed JSON
    }
  }

  const matches = rawText.match(/\b[A-Z]{2}-\d+(?:\(\d+\))?\b/g) || [];
  const unique = Array.from(new Set(matches));
  return {
    controlCodes: unique,
    summary: unique.length
      ? `Parsed ${unique.length} control identifier(s) from ${filename}`
      : `Loaded ${filename} into wizard draft`,
  };
}
