/**
 * Single canonical vocabulary for status, severity, responsibility, kind, and role enums
 * across all Registers, Preview Drawers, Show Pages, and the SCTM Workbook.
 */

export const CONTROL_IMPL_STATUSES = [
  "Implemented",
  "Partially implemented",
  "Planned",
  "Alternative implementation",
  "Not implemented",
  "Not applicable",
] as const;

export const CONTROL_ASMT_STATUSES = [
  "Satisfied",
  "Partially satisfied",
  "Other than satisfied",
  "Not assessed",
  "No evidence",
  "No requirement",
] as const;

export const CONTROL_ASSESSOR_DETERMINATIONS = [
  "Satisfied",
  "Partially satisfied",
  "Other than satisfied",
] as const;

export const CONTROL_BASELINE_STATUSES = [
  "In baseline",
  "Tailored in",
  "Tailored out",
] as const;

export const CONTROL_RESPONSIBILITIES = [
  "System-specific",
  "Hybrid",
  "Inherited",
] as const;

export const REQUIREMENT_STATUSES = [
  "Approved",
  "Verified",
  "In review",
  "In progress",
  "Draft",
  "Needs revision",
] as const;

export const EVIDENCE_STATUSES = [
  "Accepted",
  "Pending review",
  "Needs revision",
  "Expired",
] as const;

export const EVIDENCE_KINDS = [
  "Test report",
  "Configuration export",
  "Scan result",
  "Design document",
  "STIG checklist",
  "Policy / SOP",
  "Audit log",
  "Screenshot",
  "Document",
] as const;

export const FINDING_STATUSES = [
  "Open",
  "In remediation",
  "Fixed",
  "Accepted",
  "Deactivated",
  "Closed",
] as const;

export const FINDING_SEVERITIES = ["Critical", "High", "Moderate", "Low"] as const;

export const FINDING_KINDS = [
  "Operational issue",
  "Assessment finding",
  "Vulnerability",
  "STIG finding",
] as const;

export const STIG_STATUSES = [
  "Open",
  "Not a Finding",
  "Not Reviewed",
  "Not Applicable",
] as const;

export const STIG_SEVERITIES = ["CAT I", "CAT II", "CAT III"] as const;

export const POAM_STATUSES = [
  "Open",
  "In progress",
  "Planned",
  "Delayed",
  "Completed",
  "Risk accepted",
] as const;

export const RISK_STATUSES = [
  "Open",
  "Mitigating",
  "Pending AO",
  "Accepted",
  "Transferred",
  "Closed",
] as const;

export const RISK_AO_DECISIONS = [
  "Pending review",
  "Accepted",
  "Accepted with conditions",
  "Mitigate required",
  "Rejected",
] as const;

export const RISK_RESPONSES = ["Mitigate", "Accept", "Transfer"] as const;

export const RISK_LEVEL_5 = ["Very Low", "Low", "Moderate", "High", "Very High"] as const;

export const ASSESSMENT_STATUSES = [
  "Draft",
  "Plan in review",
  "Approved",
  "In progress",
  "Active",
  "Results draft",
  "Published",
  "Completed",
] as const;

export const DOC_STATUSES = ["Draft", "In review", "Approved", "Effective", "Archived"] as const;

export const ASSET_STATUSES = ["Active", "In baseline", "Maintenance", "Planned", "Retired"] as const;

export const SBOM_STATUSES = ["Verified", "Pending", "Stale", "Missing", "N/A"] as const;

export const PRODUCT_STATUSES = ["Active", "In Assessment", "Authorized", "Fielded", "Sunset"] as const;

export const RMF_ROLES = [
  "Authorizing Official (AO)",
  "Lead Assessor (SCA)",
  "Assessor (SCA)",
  "ISSM",
  "ISSO",
  "System Owner (SO)",
  "Security Engineer (ISSE)",
  "Program Manager",
] as const;

export const PPSM_CAL_LEVELS = ["Green", "Yellow", "Red", "Temporary", "Not listed"] as const;

export const toSelectOptions = (items: readonly string[]) =>
  items.map((v) => ({ value: v, label: v }));

/** Compute 5x5 NIST SP 800-30 risk severity from Likelihood and Impact. */
export function computeRiskSeverity(
  likelihood: string,
  impact: string,
): "Low" | "Moderate" | "High" | "Critical" {
  const score = (val: string) => {
    switch (val.trim().toLowerCase()) {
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
  const prod = score(likelihood) * score(impact);
  if (prod >= 20) return "Critical";
  if (prod >= 12) return "High";
  if (prod >= 6) return "Moderate";
  return "Low";
}

/** Natural catalog sort key for NIST SP 800-53 codes: AC-2 < AC-2(2) < AC-2(10) < AC-10. */
export function naturalControlSortKey(code: string): string {
  const up = code.trim().toUpperCase();
  const parenIdx = up.indexOf("(");
  const base = parenIdx >= 0 ? up.slice(0, parenIdx) : up;
  const enhRaw = parenIdx >= 0 ? up.slice(parenIdx + 1).replace(/\)$/g, "") : "0";
  const enhNum = Number.parseInt(enhRaw, 10);
  const enh = Number.isFinite(enhNum) ? enhNum : 9999;

  const dashIdx = base.indexOf("-");
  const fam = dashIdx >= 0 ? base.slice(0, dashIdx) : base;
  const numPart = dashIdx >= 0 ? base.slice(dashIdx + 1) : "0";
  const numMatch = numPart.match(/^(\d+)(.*)$/);
  const num = numMatch ? Number.parseInt(numMatch[1], 10) : 9999;
  const suffix = numMatch ? numMatch[2] : numPart;

  return `${fam.padEnd(4, "0")}-${String(num).padStart(4, "0")}-${suffix.padEnd(3, "0")}-${String(enh).padStart(4, "0")}`;
}

export function compareControlCodes(a: string, b: string): number {
  return naturalControlSortKey(a).localeCompare(naturalControlSortKey(b));
}

const PROFILE_DISPLAY: Record<
  string,
  { shortName: string; hint: string; group: "baseline" | "overlay"; order: number }
> = {
  "nist-low": {
    shortName: "NIST 800-53 Low",
    hint: "Low-impact baseline",
    group: "baseline",
    order: 1,
  },
  "nist-moderate": {
    shortName: "NIST 800-53 Moderate",
    hint: "Moderate-impact baseline",
    group: "baseline",
    order: 2,
  },
  "nist-high": {
    shortName: "NIST 800-53 High",
    hint: "High-impact baseline",
    group: "baseline",
    order: 3,
  },
  "nist-privacy": {
    shortName: "NIST Privacy",
    hint: "PII processing & privacy controls",
    group: "overlay",
    order: 10,
  },
  "cnssi-1253-classified": {
    shortName: "CNSSI 1253 Classified",
    hint: "DoD classified marking & FIPS/Type-1 crypto",
    group: "overlay",
    order: 11,
  },
  "overlay-space": {
    shortName: "Space & Avionics",
    hint: "Command auth, RF link crypto, measured boot",
    group: "overlay",
    order: 12,
  },
  "overlay-cds": {
    shortName: "Cross-Domain Solution (CDS)",
    hint: "Guard flow mediation & hardware separation",
    group: "overlay",
    order: 13,
  },
  "overlay-ai": {
    shortName: "AI / Autonomy Safety",
    hint: "Data provenance, model integrity & runtime telemetry",
    group: "overlay",
    order: 14,
  },
};

export function formatProfileMeta(profile: {
  id: string;
  name: string;
  description?: string;
}): { shortName: string; hint: string; group: "baseline" | "overlay"; order: number } {
  const known = PROFILE_DISPLAY[profile.id];
  if (known) return known;
  const cleanedDesc = (profile.description || "")
    .replace(/^Electronic\s*\(OSCAL\)\s*Version\s*of\s*/i, "")
    .trim();
  const isBase = /^nist-(low|moderate|high)$/i.test(profile.id);
  return {
    shortName: profile.name.replace(/^NIST SP 800-53 Rev 5\s+/i, "NIST 800-53 "),
    hint: cleanedDesc === profile.name ? "" : cleanedDesc,
    group: isBase ? "baseline" : "overlay",
    order: isBase ? 5 : 20,
  };
}
