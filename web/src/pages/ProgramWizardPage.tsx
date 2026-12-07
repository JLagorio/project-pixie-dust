import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  FileText,
  FileUp,
  Info,
  Layers,
  Mail,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { Dialog } from "../components/primitives/Dialog";
import { Select } from "../components/primitives/Select";
import type { ComponentRecord, ProductCatalogEntry, RefProfile } from "../types";

type StartMode = "product" | "itcsc" | "blank" | "import" | "copy";
type CiaLevel = "Low" | "Moderate" | "High";

interface WizardElement {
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

interface WizardSystem {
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

interface TailoringDecision {
  code: string;
  act: "add" | "remove";
  why: string;
}

const STEPS = [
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

const LEVELS: CiaLevel[] = ["Low", "Moderate", "High"];
const DIMS = ["Confidentiality", "Integrity", "Availability"] as const;

const INFO_TYPES: Array<{ id: string; label: string; cia: [number, number, number] }> = [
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

const HOST_SYSTEMS = [
  { id: "", name: "None", offered: 0, inherited: 0, hybrid: 0, auth: "" },
  {
    id: "F-16 Block 70",
    name: "F-16 Block 70",
    offered: 44,
    inherited: 31,
    hybrid: 13,
    auth: "ATO through Oct 2028",
  },
  {
    id: "C-130J",
    name: "C-130J",
    offered: 38,
    inherited: 26,
    hybrid: 12,
    auth: "ATO through Jun 2028",
  },
  {
    id: "AWS GovCloud (IL5)",
    name: "AWS GovCloud (IL5)",
    offered: 68,
    inherited: 52,
    hybrid: 16,
    auth: "DoD IL5 PA active",
  },
];

const RMF_ROLES = [
  {
    key: "ao" as const,
    label: "Authorizing official",
    hint: "Only the AO signs authorization decisions.",
    required: true,
  },
  {
    key: "issm" as const,
    label: "ISSM",
    hint: "Information system security manager. Submits the authorization package.",
    required: true,
  },
  {
    key: "isso" as const,
    label: "ISSO",
    hint: "Information system security officer. Runs the system's security day to day.",
    required: true,
  },
  {
    key: "owner" as const,
    label: "System owner",
    hint: "Answers for the authorization boundary system.",
    required: true,
  },
  {
    key: "lead" as const,
    label: "Lead assessor (SCA)",
    hint: "Only the lead assessor publishes assessment results.",
    required: true,
  },
  {
    key: "assessors" as const,
    label: "Assessors",
    hint: "Usually named with the assessment plan.",
    required: false,
  },
];

const NIST_FAMILIES: Array<[string, string]> = [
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

const DEMO_ITCSC = {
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
const uid = (p: string) => `${p}-${++seqCounter}`;

function levelIdx(l: CiaLevel): number {
  return l === "High" ? 2 : l === "Moderate" ? 1 : 0;
}

function suggestBaseline(cia: [CiaLevel, CiaLevel, CiaLevel]): {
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

function orderElements(els: WizardElement[]): Array<{ el: WizardElement; depth: number }> {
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

function formatDateLong(iso: string): string {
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

function daysBetween(a: string, b: string): number | null {
  if (!a || !b) return null;
  const da = new Date(`${a}T12:00:00`).getTime();
  const db = new Date(`${b}T12:00:00`).getTime();
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.round((db - da) / 86400000);
}

export function ProgramWizardPage() {
  const { programs, users, actor, navigate, refresh, setActiveProgramId, toast } = useApp();

  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [tried, setTried] = useState<Record<number, boolean>>({});

  // Data from backend
  const [catalog, setCatalog] = useState<ProductCatalogEntry[]>([]);
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [profiles, setProfiles] = useState<RefProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Step 0: Start
  const [startMode, setStartMode] = useState<StartMode>("product");
  const [selectedProdId, setSelectedProdId] = useState<string>("");
  const [selectedConfig, setSelectedConfig] = useState<string>("B");
  const [importFile, setImportFile] = useState<string>("");
  const [copyFromId, setCopyFromId] = useState<string>("PRG-1090");

  // Step 1: Program details
  const [name, setName] = useState("Customer D · X800 Eject Launch Integration");
  const [code, setCode] = useState("");
  const [mission, setMission] = useState(
    "Integrate X800 Missile's Eject Launch configuration with Customer D's launcher, and field it under Customer D's authorization to operate.",
  );
  const [bl, setBl] = useState<"AD" | "MS">("AD");
  const [sponsor, setSponsor] = useState("Tom Okafor");
  const [startOn, setStartOn] = useState("2026-12-01");
  const [targetOn, setTargetOn] = useState("2027-09-30");

  // Step 2: Systems & categorization
  const [host, setHost] = useState("F-16 Block 70");
  const [systems, setSystems] = useState<WizardSystem[]>([]);
  const [openMenuEl, setOpenMenuEl] = useState<string | null>(null);

  // Step 3: Baseline
  const [overrideBase, setOverrideBase] = useState<string>("");
  const [combinePrivacy, setCombinePrivacy] = useState(false);
  const [chooseBaseOpen, setChooseBaseOpen] = useState(false);
  const [selectedOverlays, setSelectedOverlays] = useState<string[]>([]);
  const [overlayMenuOpen, setOverlayMenuOpen] = useState(false);
  const [tailoring, setTailoring] = useState<TailoringDecision[]>([
    {
      code: "PE-17",
      act: "remove",
      why: "No alternate work site: the variant is integrated and maintained only at Customer D's depot.",
    },
    {
      code: "SR-4",
      act: "add",
      why: "Customer D asks for provenance records for the ejector's components.",
    },
  ]);
  const [baselineView, setBaselineView] = useState<"grid" | "list">("grid");

  // Step 4: Team
  const [roles, setRoles] = useState({
    ao: "R. Calloway",
    issm: "Joel Barrantes",
    isso: "Priya Raghavan",
    owner: "=sys",
    lead: "D. Okafor",
    assessors: [] as string[],
  });
  const [invitedPeople, setInvitedPeople] = useState<string[]>([]);

  // Dialog states
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [infoModalSysIdx, setInfoModalSysIdx] = useState<number | null>(null);
  const [infoDraft, setInfoDraft] = useState<string[]>([]);
  const [addElSysIdx, setAddElSysIdx] = useState<number | null>(null);
  const [newElCode, setNewElCode] = useState("");
  const [newElName, setNewElName] = useState("");
  const [newElKind, setNewElKind] = useState("Hardware");
  const [newElParent, setNewElParent] = useState("");
  const [libModalSysIdx, setLibModalSysIdx] = useState<number | null>(null);
  const [libSearch, setLibSearch] = useState("");
  const [modifyTarget, setModifyTarget] = useState<{ sysIdx: number; elKey: string } | null>(null);
  const [modKinds, setModKinds] = useState<string[]>(["Software"]);
  const [modWhy, setModWhy] = useState("");
  const [removeTarget, setRemoveTarget] = useState<{ sysIdx: number; elKey: string } | null>(null);
  const [remWhy, setRemWhy] = useState("");
  const [tailorOpen, setTailorOpen] = useState(false);
  const [tailorCode, setTailorCode] = useState("");
  const [tailorAct, setTailorAct] = useState<"add" | "remove">("add");
  const [tailorWhy, setTailorWhy] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    setSubmitError(null);
  }, [step]);

  // Compute next free PRG-23xx code
  const nextFreeCode = useMemo(() => {
    const taken = new Set(programs.map((p) => p.program.code.toUpperCase()));
    for (let k = 1; k < 100; k++) {
      const c = `PRG-23${String(k).padStart(2, "0")}`;
      if (!taken.has(c)) return c;
    }
    return "PRG-2999";
  }, [programs]);

  useEffect(() => {
    if (!code) setCode(nextFreeCode);
  }, [nextFreeCode, code]);

  // Build initial product elements for a given product & configuration
  const buildProductElements = (entry: ProductCatalogEntry, cfgCode: string): WizardElement[] => {
    return entry.elements
      .filter((e) => e.configs.length === 0 || e.configs.includes(cfgCode))
      .map((e) => ({
        k: uid("el"),
        code: e.code,
        name: e.name,
        kind: e.kind,
        parent_code: e.parent_code || "",
        from: "product",
        library_pin: e.library_pin || "",
        library_pin_version: e.library_pin_version || 0,
        component_id: e.extracted_component_id || undefined,
        claimed_controls: e.claimed_controls || [],
        state: "kept",
        modified_kinds: [],
        why: "",
      }));
  };

  const makeDefaultSystem = (
    mode: StartMode,
    entry?: ProductCatalogEntry,
    cfgCode?: string,
  ): WizardSystem => {
    if (mode === "product" && entry) {
      const cfg = entry.configs.find(([c]) => c === cfgCode) || entry.configs[0] || ["STD", "Standard"];
      const isGround = entry.product.code === "G25" || entry.product.code === "G40";
      return {
        id: uid("sys"),
        name: `${entry.product.name} · ${cfg[1]} · Customer D`,
        code: `${entry.product.code}-${cfg[0]}-CUSD`,
        kind: "Platform",
        owner: entry.product.owner || "Hana Lindqvist",
        cia: isGround ? ["Moderate", "Moderate", "Moderate"] : ["High", "High", "Moderate"],
        info: isGround ? ["ops", "telemetry", "maint"] : ["fire", "keys", "guidance"],
        rationale: "Categorized as the product is, for the customer's mission.",
        aiDrafted: false,
        open: true,
        prefix: "CD-",
        elements: buildProductElements(entry, cfg[0]),
      };
    }
    if (mode === "itcsc") {
      return {
        id: uid("sys"),
        name: DEMO_ITCSC.name,
        code: DEMO_ITCSC.acronym,
        kind: "Platform",
        owner: DEMO_ITCSC.team.owner,
        cia: [...DEMO_ITCSC.cia] as [CiaLevel, CiaLevel, CiaLevel],
        info: [...DEMO_ITCSC.info],
        rationale: DEMO_ITCSC.rationale,
        aiDrafted: false,
        open: true,
        prefix: "",
        elements: [],
      };
    }
    if (mode === "copy" || mode === "import") {
      return {
        id: uid("sys"),
        name: "Customer D mission system",
        code: "SYS-2301",
        kind: "Platform",
        owner: "Ingrid Solberg",
        cia: ["High", "High", "Moderate"],
        info: ["fire", "keys", "guidance"],
        rationale:
          mode === "copy"
            ? "Copied from WS-X90 Sentinel Mission System, categorized High / High / Moderate for the same kind of mission."
            : "Read from the imported SSP's categorization section.",
        aiDrafted: false,
        open: true,
        prefix: "",
        elements: [],
      };
    }
    return {
      id: uid("sys"),
      name: "Customer D mission system",
      code: "SYS-2301",
      kind: "Platform",
      owner: actor || "Ingrid Solberg",
      cia: ["Moderate", "Moderate", "Moderate"],
      info: [],
      rationale: "",
      aiDrafted: false,
      open: true,
      prefix: "",
      elements: [],
    };
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([api.listProductCatalog(), api.listComponents(), api.listReferenceProfiles()])
      .then(([cat, cmps, profs]) => {
        if (cancelled) return;
        setCatalog(cat);
        setComponents(cmps);
        setProfiles(profs);
        const x800 = cat.find((p) => p.product.code === "X800") || cat[0];
        if (x800) {
          setSelectedProdId(x800.product.id);
          const defaultCfg = x800.configs.find(([c]) => c === "B")?.[0] || x800.configs[0]?.[0] || "STD";
          setSelectedConfig(defaultCfg);
          setSystems([makeDefaultSystem("product", x800, defaultCfg)]);
          setBl(x800.product.business_line.startsWith("MS") ? "MS" : "AD");
        } else {
          setSystems([makeDefaultSystem("blank")]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeProduct = useMemo(
    () => catalog.find((c) => c.product.id === selectedProdId) || catalog[0] || null,
    [catalog, selectedProdId],
  );

  const activeConfigTuple = useMemo<[string, string]>(() => {
    if (!activeProduct) return ["STD", "Standard"];
    return (
      activeProduct.configs.find(([c]) => c === selectedConfig) ||
      activeProduct.configs[0] || ["STD", "Standard"]
    );
  }, [activeProduct, selectedConfig]);

  const applyStartSelection = (mode: StartMode, prodId = selectedProdId, cfgCode = selectedConfig) => {
    setStartMode(mode);
    if (mode === "product") {
      const entry = catalog.find((c) => c.product.id === prodId) || catalog[0];
      if (entry) {
        const cfg = entry.configs.find(([c]) => c === cfgCode) || entry.configs[0] || ["STD", "Standard"];
        setSelectedProdId(entry.product.id);
        setSelectedConfig(cfg[0]);
        setName(`Customer D · ${entry.product.code} ${cfg[1]} Integration`);
        setMission(
          `Integrate ${entry.product.name}'s ${cfg[1]} configuration with Customer D's mission enclave, and field it under Customer D's authorization to operate.`,
        );
        setBl(entry.product.business_line.startsWith("MS") ? "MS" : "AD");
        setHost(entry.product.code === "X800" ? (cfg[0] === "C" ? "C-130J" : "F-16 Block 70") : "");
        setSystems([makeDefaultSystem("product", entry, cfg[0])]);
      }
    } else if (mode === "itcsc") {
      setImportFile("");
      setSystems([makeDefaultSystem("itcsc")]);
    } else if (mode === "blank") {
      setName("");
      setMission("");
      setHost("");
      setSystems([makeDefaultSystem("blank")]);
    } else if (mode === "import") {
      setImportFile("");
      setSystems([makeDefaultSystem("import")]);
    } else if (mode === "copy") {
      setHost("F-16 Block 70");
      setSystems([makeDefaultSystem("copy")]);
    }
  };

  const loadDemoItcsc = () => {
    setImportFile(DEMO_ITCSC.file);
    setName(DEMO_ITCSC.name);
    setMission(DEMO_ITCSC.mission);
    setBl("AD");
    setHost("F-16 Block 70");
    setSystems([makeDefaultSystem("itcsc")]);
    const cnssi = profiles.find((p) => p.id === "cnssi-1253-classified")?.id;
    const space = profiles.find((p) => p.id === "overlay-space")?.id;
    setSelectedOverlays([cnssi, space].filter((x): x is string => Boolean(x)));
    setRoles({
      ao: DEMO_ITCSC.team.ao,
      issm: DEMO_ITCSC.team.issm,
      isso: DEMO_ITCSC.team.isso,
      owner: "=sys",
      lead: DEMO_ITCSC.team.lead,
      assessors: [],
    });
    toast(`Read 37 of 41 fields from ${DEMO_ITCSC.file}`);
  };

  const primarySystem = systems[0];
  const suggestion = useMemo(
    () => suggestBaseline(primarySystem?.cia || ["Moderate", "Moderate", "Moderate"]),
    [primarySystem],
  );
  const activeBaseId = overrideBase || suggestion.profileId;

  const baseProfiles = useMemo(
    () => profiles.filter((p) => p.kind === "Baseline"),
    [profiles],
  );
  const overlayProfiles = useMemo(
    () => profiles.filter((p) => p.kind !== "Baseline"),
    [profiles],
  );

  // Compute live baseline stack (Layer | Added | Removed | Controls) & per-family map
  const stack = useMemo(() => {
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const baseProf = byId.get(activeBaseId);
    const refSet = new Set<string>((baseProf?.control_codes || []).map((c) => c.toUpperCase()));
    const set = new Set<string>(refSet);
    const removed = new Set<string>();
    const layers: Array<{
      kind: "base" | "combine" | "overlay" | "tailoring";
      id: string;
      name: string;
      tag: string;
      add: number;
      rem: number;
      total: number;
    }> = [
      {
        kind: "base",
        id: activeBaseId,
        name:
          activeBaseId === "nist-high"
            ? "NIST SP 800-53 Rev 5 High baseline"
            : activeBaseId === "nist-low"
              ? "NIST SP 800-53 Rev 5 Low baseline"
              : "NIST SP 800-53 Rev 5 Moderate baseline",
        tag: "Reference",
        add: set.size,
        rem: 0,
        total: set.size,
      },
    ];

    if (combinePrivacy) {
      const priv = byId.get("nist-privacy");
      let added = 0;
      for (const cc of priv?.control_codes || []) {
        const up = cc.toUpperCase();
        if (!set.has(up)) {
          set.add(up);
          refSet.add(up);
          added++;
        }
      }
      layers.push({
        kind: "combine",
        id: "nist-privacy",
        name: "Privacy baseline",
        tag: "Combined",
        add: added,
        rem: 0,
        total: set.size,
      });
    }

    for (const oid of selectedOverlays) {
      const ov = byId.get(oid);
      if (!ov) continue;
      let added = 0;
      for (const cc of ov.control_codes || []) {
        const up = cc.toUpperCase();
        if (!set.has(up)) {
          set.add(up);
          removed.delete(up);
          added++;
        }
      }
      layers.push({
        kind: "overlay",
        id: oid,
        name: ov.name,
        tag: "Overlay",
        add: added,
        rem: 0,
        total: set.size,
      });
    }

    if (tailoring.length > 0) {
      let added = 0;
      let rems = 0;
      for (const t of tailoring) {
        const up = t.code.toUpperCase();
        if (t.act === "add") {
          if (!set.has(up)) {
            set.add(up);
            removed.delete(up);
            added++;
          }
        } else {
          if (set.has(up)) {
            set.delete(up);
            removed.add(up);
            rems++;
          }
        }
      }
      layers.push({
        kind: "tailoring",
        id: "tailoring",
        name: "Program tailoring",
        tag: "Tailoring",
        add: added,
        rem: rems,
        total: set.size,
      });
    }

    const famCounts = NIST_FAMILIES.map(([f, fname]) => {
      let base = 0;
      let add = 0;
      let rem = 0;
      for (const c of set) {
        if (c.split("-")[0] === f) {
          if (refSet.has(c)) base++;
          else add++;
        }
      }
      for (const c of removed) {
        if (c.split("-")[0] === f) rem++;
      }
      return { f, fname, base, add, rem, total: base + add };
    }).filter((x) => x.total > 0 || x.rem > 0);

    return { set, refSet, removed, layers, total: set.size, famCounts };
  }, [profiles, activeBaseId, combinePrivacy, selectedOverlays, tailoring]);

  // People options
  const peopleOptions = useMemo(() => {
    const names = new Set<string>([
      ...users.map((u) => u.name),
      "Ingrid Solberg",
      "R. Calloway",
      "Joel Barrantes",
      "Priya Raghavan",
      "D. Okafor",
      "Sarah Chen",
      "Marcus Ryde",
      "Tom Okafor",
      "Nadia Fournier",
      ...invitedPeople,
    ]);
    return Array.from(names)
      .filter(Boolean)
      .sort()
      .map((nm) => ({ value: nm, label: nm === actor ? `${nm} (You)` : nm }));
  }, [users, invitedPeople, actor]);

  const codeValidation = useMemo(() => {
    const c = code.trim().toUpperCase();
    if (!c) return { ok: false, msg: "Enter a program code." };
    if (!/^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/.test(c)) {
      return { ok: false, msg: "Use capital letters, digits and hyphens, as in PRG-2301." };
    }
    const dup = programs.find((p) => p.program.code.toUpperCase() === c);
    if (dup) {
      return { ok: false, msg: `${c} is taken by ${dup.program.name}. ${nextFreeCode} is free.` };
    }
    return { ok: true, msg: `${c} is free` };
  }, [code, programs, nextFreeCode]);

  const roleHolder = (k: "ao" | "issm" | "isso" | "owner" | "lead") => {
    if (k === "owner" && roles.owner === "=sys") return primarySystem?.owner || "";
    return roles[k];
  };

  const rolesFilledCount = useMemo(() => {
    let n = 0;
    if (roleHolder("ao")) n++;
    if (roleHolder("issm")) n++;
    if (roleHolder("isso")) n++;
    if (roleHolder("owner")) n++;
    if (roleHolder("lead")) n++;
    if (roles.assessors.length > 0) n++;
    return n;
  }, [roles, primarySystem]);

  // Step validation
  const stepErrors = (s: number): string[] => {
    const errs: string[] = [];
    if (s === 0) {
      if (startMode === "itcsc" && !importFile) {
        errs.push("Choose a completed ITCSC to read, or start another way.");
      }
      if (startMode === "import" && !importFile) {
        errs.push("Choose an SSP file to import, or start another way.");
      }
    }
    if (s === 1) {
      if (!name.trim()) errs.push("Enter the program's name.");
      if (!codeValidation.ok) errs.push(codeValidation.msg);
      if (!mission.trim()) errs.push("Enter the program's mission.");
      if (startOn && targetOn && targetOn <= startOn) {
        errs.push("Choose a target authorization date after the start date.");
      }
    }
    if (s === 2) {
      systems.forEach((sys, i) => {
        const who = i === 0 ? "the authorization boundary system" : `system ${i + 1}`;
        if (!sys.name.trim()) errs.push(`Enter the name of ${who}.`);
        if (!sys.code.trim()) errs.push(`Enter the code of ${who}.`);
        if (!sys.rationale.trim()) errs.push(`Enter the categorization rationale of ${who}.`);
      });
    }
    if (s === 4) {
      if (!roleHolder("ao")) errs.push("Choose the authorizing official.");
      if (!roleHolder("issm")) errs.push("Choose the ISSM.");
      if (!roleHolder("isso")) errs.push("Choose the ISSO.");
      if (!roleHolder("owner")) errs.push("Choose the system owner.");
      if (!roleHolder("lead")) errs.push("Choose the lead assessor (SCA).");
    }
    return errs;
  };

  const goNext = () => {
    const errs = stepErrors(step);
    setTried((prev) => ({ ...prev, [step]: true }));
    if (errs.length > 0) return;
    const next = Math.min(STEPS.length - 1, step + 1);
    setStep(next);
    setReached((r) => Math.max(r, next));
  };

  const goBack = () => {
    setStep((s) => Math.max(0, s - 1));
  };

  // Computed element & claim totals
  const stats = useMemo(() => {
    let totalEls = 0;
    let pins = 0;
    let modified = 0;
    let removed = 0;
    let own = 0;
    const seededIn = new Set<string>();
    const seededOut = new Set<string>();

    for (const sys of systems) {
      for (const el of sys.elements) {
        if (el.state === "removed") {
          removed++;
          continue;
        }
        totalEls++;
        if (el.state === "modified") modified++;
        if (el.from === "added" || el.from === "library") own++;
        if (el.library_pin) {
          pins++;
          for (const cc of el.claimed_controls) {
            const up = cc.toUpperCase();
            if (stack.set.has(up)) seededIn.add(up);
            else seededOut.add(up);
          }
        }
      }
    }
    return { totalEls, pins, modified, removed, own, seededIn: seededIn.size, seededOut: seededOut.size };
  }, [systems, stack.set]);

  const handleCreateProgram = async () => {
    // Check all steps
    for (let i = 0; i < 5; i++) {
      const errs = stepErrors(i);
      if (errs.length > 0) {
        setTried((prev) => ({ ...prev, [i]: true }));
        setStep(i);
        toast(errs[0], "error");
        return;
      }
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const profileIds = [
        activeBaseId,
        ...(combinePrivacy ? ["nist-privacy"] : []),
        ...selectedOverlays,
      ];

      const adoptions: Array<{
        source_kind: "product" | "component";
        source_id: string;
        delta_status: string;
        modified_note?: string;
      }> = [];

      if (startMode === "product" && activeProduct) {
        adoptions.push({
          source_kind: "product",
          source_id: activeProduct.product.id,
          delta_status: "Inherited",
          modified_note: `Configuration ${activeConfigTuple[0]} · ${activeConfigTuple[1]}`,
        });
      }

      // Add any explicitly added library components from Step 3
      for (const sys of systems) {
        for (const el of sys.elements) {
          if (el.from === "library" && el.component_id && el.state !== "removed") {
            adoptions.push({
              source_kind: "component",
              source_id: el.component_id,
              delta_status: el.state === "modified" ? "Modified here" : "Inherited",
              modified_note: el.why || undefined,
            });
          }
        }
      }

      const p0 = primarySystem;
      const resp = await api.createProgramWizard({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        host: host || "No host system",
        acq_phase: "EMD",
        business_line: bl,
        sponsor,
        start_date: startOn,
        target_date: targetOn,
        confidentiality: p0?.cia[0] || "Moderate",
        integrity: p0?.cia[1] || "Moderate",
        availability: p0?.cia[2] || "Moderate",
        owner: roleHolder("owner") || actor,
        description: mission.trim(),
        profile_ids: profileIds,
        tailoring,
        systems: systems.map((s) => ({
          code: s.code,
          name: s.name,
          kind: s.kind,
          owner: s.owner,
          rationale: s.rationale,
          elements: s.elements.map((e) => ({
            code: e.from === "product" ? `${s.prefix}${e.code}` : e.code,
            name: e.name,
            kind: e.kind,
            from: e.from,
            state: e.state,
            modified_kinds: e.modified_kinds,
            why: e.why,
            claimed_controls: e.claimed_controls,
          })),
        })),
        roles: {
          ao: roleHolder("ao"),
          issm: roleHolder("issm"),
          isso: roleHolder("isso"),
          owner: roleHolder("owner"),
          lead: roleHolder("lead"),
          assessors: roles.assessors,
        },
        adoptions,
      });

      await refresh();
      setActiveProgramId(resp.program.id);
      toast(
        `Created ${resp.program.code} · ${resp.controls_total} controls (${resp.controls_inherited} inherited)`,
      );
      navigate(`/p/${encodeURIComponent(resp.program.code)}/overview`);
    } catch (err) {
      const msg = (err as Error).message;
      setSubmitError(msg);
      toast(msg, "error");
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  const currentErrors = tried[step] ? stepErrors(step) : [];
  const stepMeta = STEPS[step];
  const activeHostObj = HOST_SYSTEMS.find((h) => h.id === host) || HOST_SYSTEMS[0];
  const isItcsc = startMode === "itcsc" && Boolean(importFile);

  return (
    <div className="fixed inset-0 z-40 grid grid-rows-[60px_minmax(0,1fr)_auto] bg-white text-[#18181d]">
      {/* Top Bar */}
      <header className="flex items-center gap-3 border-b border-[#e2e5ec] bg-white px-5">
        <button
          type="button"
          onClick={() => setLeaveOpen(true)}
          aria-label="Close wizard"
          className="grid h-8 w-8 place-items-center rounded-lg text-[#5e6370] hover:bg-[#f3f4f6] hover:text-[#18181d] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
        <h1 className="flex-1 truncate text-[16px] font-semibold tracking-[-0.01em] text-[#18181d]">
          Create program
        </h1>
        <span className="num text-[13px] font-medium text-[#6e7380]">
          Step {step + 1} of {STEPS.length}
        </span>
      </header>

      {/* Scrollable Body: 2-column centered layout matching v2-hub */}
      <div ref={scrollRef} className="min-h-0 overflow-y-auto bg-white">
        <div className="mx-auto grid max-w-[960px] grid-cols-1 gap-10 px-6 py-10 md:grid-cols-[164px_minmax(0,680px)] md:gap-12">
          {/* Left Sticky Step Rail */}
          <nav aria-label="Wizard steps" className="md:sticky md:top-10 md:self-start">
            <ol className="flex flex-row gap-3 overflow-x-auto pb-2 md:flex-col md:gap-4 md:pb-0">
              {STEPS.map((s, i) => {
                const done = i < step;
                const now = i === step;
                const clickable = i < step || i <= reached;
                return (
                  <li key={s.key} className="flex shrink-0 items-center gap-2.5 text-[13.5px]">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        done
                          ? "bg-[#109868] text-white"
                          : now
                            ? "bg-[#0b5cff] text-white"
                            : "border border-[#cfd4dc] text-[#6e7380]"
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : i + 1}
                    </span>
                    <button
                      type="button"
                      disabled={!clickable}
                      onClick={() => clickable && setStep(i)}
                      className={`text-left transition ${
                        now
                          ? "font-semibold text-[#18181d]"
                          : clickable
                            ? "font-medium text-[#5e6370] hover:text-[#18181d] hover:underline cursor-pointer"
                            : "font-medium text-[#9aa0ae] cursor-default"
                      }`}
                    >
                      {s.label}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Main Centered Form Column */}
          <div className="min-w-0 space-y-7 pb-12">
            {submitError && (
              <div
                role="alert"
                className="rounded-xl border border-[#f5c2c7] bg-[#fef2f2] p-4 text-[13px] text-[#991b1b]"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  Could not create program
                </div>
                <p className="mt-1">{submitError}</p>
              </div>
            )}

            {currentErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-[#f5c2c7] bg-[#fef2f2] p-4 text-[13px] text-[#991b1b]"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {currentErrors.length === 1
                    ? "Fix 1 problem to continue"
                    : `Fix ${currentErrors.length} problems to continue`}
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {currentErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-1.5">
              <h2 className="text-[24px] font-semibold leading-[32px] tracking-[-0.02em] text-[#18181d]">
                {stepMeta.title}
              </h2>
              <p className="text-[14px] leading-[21px] text-[#5e6370]">{stepMeta.lead}</p>
            </div>

            {isItcsc && step > 0 && step < 5 && (
              <div className="flex items-center gap-2.5 rounded-xl bg-[#ecfdf5] px-3.5 py-2.5 text-[13px] text-[#065f46]">
                <Upload className="h-4 w-4 shrink-0" />
                <span>
                  Pre-filled from <strong>{DEMO_ITCSC.file}</strong> · fields marked{" "}
                  <span className="rounded bg-[#dbeafe] px-1.5 py-0.5 text-[11px] font-medium text-[#1d4ed8]">
                    From the ITCSC
                  </span>
                </span>
              </div>
            )}

            {/* ==================== STEP 0: START ==================== */}
            {step === 0 && (
              <div className="space-y-6">
                <div role="radiogroup" aria-label="How to start" className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: "product" as StartMode,
                        title: "From a product",
                        badge: "Recommended",
                        desc: "Its configuration's elements arrive with their library pins and claimed controls.",
                        icon: Package,
                      },
                      {
                        id: "itcsc" as StartMode,
                        title: "From an ITCSC",
                        desc: "Read a completed AF ITCSC: its categorization, overlays, boundary and team fill the steps.",
                        icon: FileUp,
                      },
                      {
                        id: "blank" as StartMode,
                        title: "Blank program",
                        desc: "Name the program, then add its systems and elements yourself.",
                        icon: FileText,
                      },
                      {
                        id: "import" as StartMode,
                        title: "Import an SSP",
                        desc: "Read an OSCAL SSP JSON or an eMASS export into the steps.",
                        icon: Upload,
                      },
                      {
                        id: "copy" as StartMode,
                        title: "Copy a program's setup",
                        desc: "Copy another program's categorization, baseline, roles and tree.",
                        icon: Copy,
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = startMode === opt.id;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => applyStartSelection(opt.id)}
                        className={`grid grid-cols-[40px_minmax(0,1fr)_18px] items-start gap-x-3 gap-y-1 rounded-xl border p-4 text-left transition cursor-pointer ${
                          selected
                            ? "border-[#0b5cff] bg-[#f8fbff] ring-1 ring-[#0b5cff]"
                            : "border-[#d5d9e2] bg-white hover:border-[#adb4c2]"
                        }`}
                      >
                        <span
                          className={`row-span-2 grid h-10 w-10 place-items-center rounded-[10px] ${
                            selected
                              ? "bg-[#eef4ff] text-[#0b5cff]"
                              : "bg-[#f5f7fa] text-[#5e6370] ring-1 ring-inset ring-[#e2e5ec]"
                          }`}
                        >
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[14.5px] font-semibold text-[#18181d]">{opt.title}</span>
                          {"badge" in opt && opt.badge && (
                            <span className="rounded-full bg-[#eef4ff] px-2 py-0.5 text-[11px] font-medium text-[#0b5cff]">
                              {opt.badge}
                            </span>
                          )}
                        </span>
                        <span
                          className={`mt-0.5 inline-block h-[18px] w-[18px] rounded-full ${
                            selected ? "ring-[5px] ring-inset ring-[#0b5cff]" : "ring-[1.5px] ring-inset ring-[#bcc2cf]"
                          }`}
                        />
                        <span className="col-span-2 col-start-2 text-[13px] leading-[19px] text-[#5e6370]">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Start mode details */}
                {startMode === "product" && (
                  <div className="space-y-5">
                    {loading ? (
                      <div className="rounded-xl border border-[#d5d9e2] p-5 text-[13px] text-[#6e7380]">
                        Loading product catalog…
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2.5">
                          <h3 className="text-[14px] font-semibold text-[#18181d]">Product</h3>
                          <div className="space-y-2" role="radiogroup" aria-label="Product">
                            {catalog.map((entry) => {
                              const checked = activeProduct?.product.id === entry.product.id;
                              return (
                                <button
                                  key={entry.product.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={checked}
                                  onClick={() => {
                                    const firstCfg = entry.configs[0]?.[0] || "STD";
                                    applyStartSelection("product", entry.product.id, firstCfg);
                                  }}
                                  className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                                    checked
                                      ? "border-[#0b5cff] bg-[#f8fbff] ring-1 ring-[#0b5cff]"
                                      : "border-[#d5d9e2] hover:border-[#adb4c2]"
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-[18px] w-[18px] shrink-0 rounded-full ${
                                      checked
                                        ? "ring-[5px] ring-inset ring-[#0b5cff]"
                                        : "ring-[1.5px] ring-inset ring-[#bcc2cf]"
                                    }`}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[14px] font-semibold text-[#18181d]">
                                      {entry.product.name}
                                    </div>
                                    <div className="text-[12.5px] text-[#6e7380]">
                                      Version {entry.version} · published {entry.published_on} ·{" "}
                                      {entry.satisfied_count}/{entry.assessed_count} assessed satisfied
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 flex-col items-end gap-1">
                                    <span className="rounded-full bg-[#f3f4f6] px-2 py-0.5 text-[11.5px] font-medium text-[#4a4f5c]">
                                      {entry.product.business_line}
                                    </span>
                                    <span className="text-[12px] text-[#6e7380]">
                                      {entry.configs.length}{" "}
                                      {entry.configs.length === 1 ? "configuration" : "configurations"}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {activeProduct && activeProduct.configs.length > 0 && (
                          <div className="space-y-2.5">
                            <h3 className="text-[14px] font-semibold text-[#18181d]">Configuration</h3>
                            <div className="space-y-2" role="radiogroup" aria-label="Configuration">
                              {activeProduct.configs.map(([cfgCode, cfgName]) => {
                                const checked = activeConfigTuple[0] === cfgCode;
                                const elCount = activeProduct.elements.filter(
                                  (e) => e.configs.length === 0 || e.configs.includes(cfgCode),
                                ).length;
                                const used = activeProduct.used_configs?.[cfgCode];
                                return (
                                  <button
                                    key={cfgCode}
                                    type="button"
                                    role="radio"
                                    aria-checked={checked}
                                    onClick={() =>
                                      applyStartSelection("product", activeProduct.product.id, cfgCode)
                                    }
                                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                                      checked
                                        ? "border-[#0b5cff] bg-[#f8fbff] ring-1 ring-[#0b5cff]"
                                        : "border-[#d5d9e2] hover:border-[#adb4c2]"
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-[18px] w-[18px] shrink-0 rounded-full ${
                                        checked
                                          ? "ring-[5px] ring-inset ring-[#0b5cff]"
                                          : "ring-[1.5px] ring-inset ring-[#bcc2cf]"
                                      }`}
                                    />
                                    <span className="inline-flex h-7 min-w-[36px] items-center justify-center rounded-md bg-[#f3f4f6] px-2 font-mono text-[12px] font-semibold text-[#18181d]">
                                      {cfgCode}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[14px] font-semibold text-[#18181d]">
                                        {cfgName}
                                      </div>
                                      <div className="text-[12.5px] text-[#6e7380]">
                                        {elCount} {elCount === 1 ? "element" : "elements"}
                                      </div>
                                    </div>
                                    <div className="shrink-0 text-right">
                                      {used ? (
                                        <span className="text-[12px] text-[#6e7380]">
                                          Used by {used[0]}
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11.5px] font-medium text-[#047857]">
                                          No program uses it yet
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {startMode === "itcsc" && (
                  <div className="space-y-3">
                    <label className="text-[13.5px] font-medium text-[#18181d]">
                      Completed ITCSC
                    </label>
                    {importFile ? (
                      <div className="space-y-3 rounded-xl border border-[#d5d9e2] p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <Upload className="h-4.5 w-4.5 text-[#0b5cff]" />
                            <div>
                              <div className="text-[13.5px] font-semibold text-[#18181d]">
                                {DEMO_ITCSC.file}
                              </div>
                              <div className="text-[12px] text-[#6e7380]">
                                {DEMO_ITCSC.size} · {DEMO_ITCSC.form} · read just now
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setImportFile("")}
                            className="rounded-lg border border-[#d5d9e2] px-2.5 py-1 text-xs font-medium text-[#4a4f5c] hover:bg-[#f5f7fa] cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="rounded-lg bg-[#ecfdf5] px-3 py-2 text-[12.5px] text-[#065f46]">
                          <strong>
                            {DEMO_ITCSC.read} of {DEMO_ITCSC.of} fields read
                          </strong>{" "}
                          · signed by {DEMO_ITCSC.signed[0][0]} (PM) on {DEMO_ITCSC.signed[0][2]} and{" "}
                          {DEMO_ITCSC.signed[1][0]} (AO) on {DEMO_ITCSC.signed[1][2]}
                        </div>
                        <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-[#4a4f5c]">
                          <li>
                            §1 {DEMO_ITCSC.name} · {DEMO_ITCSC.acronym}
                          </li>
                          <li>§5 PIT system · {DEMO_ITCSC.interfaces.length} external interfaces</li>
                          <li>§6 &amp; §7: National Security System with CNSSI 1253 &amp; Space/Avionics overlays</li>
                          <li>
                            §10 {DEMO_ITCSC.cia.join(" / ")} from {DEMO_ITCSC.info.length} information types
                          </li>
                          <li>§11 5 RMF roles matched to workspace users</li>
                        </ul>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={loadDemoItcsc}
                        className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#bcc2cf] bg-[#fafbfc] px-6 py-8 text-center hover:border-[#0b5cff] hover:bg-[#f5f8ff] cursor-pointer"
                      >
                        <Upload className="h-5 w-5 text-[#5e6370]" />
                        <span className="text-[14px] font-semibold text-[#18181d]">
                          Load completed AF ITCSC (CustomerD_X800-EL_ITCSC.pdf)
                        </span>
                        <span className="text-[12.5px] text-[#6e7380]">
                          PDF or Word · reads sections 1–11 and prefills Program, Systems, Baseline &amp; Team
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {startMode === "blank" && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#e2e5ec] bg-[#f5f7fa] p-3.5 text-[13px] text-[#4a4f5c]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5e6370]" />
                    <span>
                      You will name the system, categorize it and add its elements in step 3, Systems, by
                      hand or from the library.
                    </span>
                  </div>
                )}

                {startMode === "import" && (
                  <div className="space-y-3">
                    {importFile ? (
                      <div className="flex items-center justify-between rounded-xl border border-[#d5d9e2] p-4">
                        <div className="flex items-center gap-3">
                          <Upload className="h-4.5 w-4.5 text-[#0b5cff]" />
                          <div>
                            <div className="text-[13.5px] font-semibold text-[#18181d]">
                              {importFile}
                            </div>
                            <div className="text-[12px] text-[#6e7380]">
                              412 KB · OSCAL SSP 1.1.2 · High / High / Moderate · 370 controls matched
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setImportFile("")}
                          className="rounded-lg border border-[#d5d9e2] px-2.5 py-1 text-xs font-medium text-[#4a4f5c] cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setImportFile("CustomerD_Mission_SSP_v1.1.2.json");
                          toast("Parsed OSCAL SSP 1.1.2 into wizard draft");
                        }}
                        className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#bcc2cf] bg-[#fafbfc] px-6 py-8 text-center hover:border-[#0b5cff] hover:bg-[#f5f8ff] cursor-pointer"
                      >
                        <Upload className="h-5 w-5 text-[#5e6370]" />
                        <span className="text-[14px] font-semibold text-[#18181d]">
                          Drop an OSCAL SSP JSON or eMASS export here
                        </span>
                        <span className="text-[12.5px] text-[#6e7380]">
                          Click to load sample OSCAL SSP · up to 50 MB
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {startMode === "copy" && (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1.5 block text-[13.5px] font-medium text-[#18181d]">
                        Copy from
                      </label>
                      <Select
                        value={copyFromId}
                        onChange={setCopyFromId}
                        options={programs.map((p) => ({
                          value: p.program.id,
                          label: `${p.program.name} · ${p.program.code}`,
                        }))}
                      />
                    </div>
                    <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#5e6370]">
                      <li>Categorization High / High / Moderate</li>
                      <li>System boundary &amp; control baseline structure</li>
                      <li>The six RMF roles and their holders</li>
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* ==================== STEP 1: PROGRAM ==================== */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="pn-name" className="flex items-center gap-2 text-[13.5px] font-medium text-[#18181d]">
                    Name
                    <span className="text-[11.5px] font-normal text-[#6e7380]">Required</span>
                    {isItcsc && name === DEMO_ITCSC.name && (
                      <span className="rounded bg-[#eef4ff] px-1.5 py-0.5 text-[11px] font-medium text-[#0b5cff]">
                        From the ITCSC §1
                      </span>
                    )}
                  </label>
                  <input
                    id="pn-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Customer D · X800 Eject Launch Integration"
                    className="w-full rounded-lg border border-[#cfd4dc] bg-white px-3 py-2 text-[14px] text-[#18181d] focus:border-[#0b5cff] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pn-code" className="flex items-center gap-2 text-[13.5px] font-medium text-[#18181d]">
                    Code
                    <span className="text-[11.5px] font-normal text-[#6e7380]">Required</span>
                  </label>
                  <p className="text-[12.5px] text-[#6e7380]">
                    Stable, unique in the workspace. Checked against every program's code.
                  </p>
                  <input
                    id="pn-code"
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="PRG-2301"
                    className="w-full rounded-lg border border-[#cfd4dc] bg-white px-3 py-2 font-mono text-[14px] uppercase text-[#18181d] focus:border-[#0b5cff] focus:outline-none"
                  />
                  {code.trim() && (
                    <div
                      className={`flex items-center gap-1.5 text-[12.5px] font-medium ${
                        codeValidation.ok ? "text-[#109868]" : "text-[#d93f3d]"
                      }`}
                    >
                      {codeValidation.ok ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {codeValidation.msg}
                        {codeValidation.ok && code.trim().toUpperCase() === nextFreeCode
                          ? " · the next free code"
                          : ""}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pn-mission" className="flex items-center gap-2 text-[13.5px] font-medium text-[#18181d]">
                    Mission
                    <span className="text-[11.5px] font-normal text-[#6e7380]">Required</span>
                    {isItcsc && mission === DEMO_ITCSC.mission && (
                      <span className="rounded bg-[#eef4ff] px-1.5 py-0.5 text-[11px] font-medium text-[#0b5cff]">
                        From the ITCSC §2
                      </span>
                    )}
                  </label>
                  <p className="text-[12.5px] text-[#6e7380]">
                    What the program delivers, and for whom. The SSP's Mission and purpose section starts from it.
                  </p>
                  <textarea
                    id="pn-mission"
                    rows={3}
                    value={mission}
                    onChange={(e) => setMission(e.target.value)}
                    className="w-full rounded-lg border border-[#cfd4dc] bg-white px-3 py-2 text-[14px] text-[#18181d] focus:border-[#0b5cff] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[13.5px] font-medium text-[#18181d]">Business line</span>
                  {startMode === "product" && activeProduct && (
                    <p className="text-[12.5px] text-[#6e7380]">
                      {activeProduct.product.name} belongs to {activeProduct.product.business_line}.
                    </p>
                  )}
                  <div className="inline-grid grid-cols-2 gap-0.5 rounded-[9px] bg-[#f3f4f6] p-0.5 ring-1 ring-inset ring-[#e2e5ec]">
                    {(
                      [
                        ["AD", "Air Defense"],
                        ["MS", "Mission Systems"],
                      ] as const
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setBl(v)}
                        className={`rounded-[7px] px-4 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                          bl === v
                            ? "bg-white text-[#18181d] shadow-xs ring-1 ring-[#d5d9e2]"
                            : "text-[#5e6370] hover:text-[#18181d]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="flex items-center gap-2 text-[13.5px] font-medium text-[#18181d]">
                    Sponsor <span className="text-[11.5px] font-normal text-[#6e7380]">Optional</span>
                  </span>
                  <p className="text-[12.5px] text-[#6e7380]">
                    The person who answers for the program to the customer.
                  </p>
                  <Select value={sponsor} onChange={setSponsor} options={peopleOptions} />
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="pn-start" className="block text-[13.5px] font-medium text-[#18181d]">
                      Start date <span className="text-[11.5px] font-normal text-[#6e7380]">Optional</span>
                    </label>
                    <input
                      id="pn-start"
                      type="date"
                      value={startOn}
                      onChange={(e) => setStartOn(e.target.value)}
                      className="w-full rounded-lg border border-[#cfd4dc] bg-white px-3 py-2 text-[14px] text-[#18181d]"
                    />
                    <div className="text-[12px] text-[#6e7380]">{formatDateLong(startOn)}</div>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="pn-target" className="block text-[13.5px] font-medium text-[#18181d]">
                      Target authorization date{" "}
                      <span className="text-[11.5px] font-normal text-[#6e7380]">Optional</span>
                    </label>
                    <input
                      id="pn-target"
                      type="date"
                      value={targetOn}
                      onChange={(e) => setTargetOn(e.target.value)}
                      className="w-full rounded-lg border border-[#cfd4dc] bg-white px-3 py-2 text-[14px] text-[#18181d]"
                    />
                    <div className="text-[12px] text-[#6e7380]">
                      {formatDateLong(targetOn)}
                      {(() => {
                        const d = daysBetween(startOn, targetOn);
                        return d && d > 0 ? ` · ${d} days after the start` : "";
                      })()}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== STEP 2: SYSTEMS ==================== */}
            {step === 2 && (
              <div className="space-y-6">
                {/* Host system */}
                <div className="space-y-2.5">
                  <h3 className="text-[14.5px] font-semibold text-[#18181d]">Host system</h3>
                  <p className="text-[12.5px] text-[#6e7380]">
                    The separately authorized system that carries this one and offers it controls.
                  </p>
                  <div className="inline-flex flex-wrap gap-0.5 rounded-[9px] bg-[#f3f4f6] p-0.5 ring-1 ring-inset ring-[#e2e5ec]">
                    {HOST_SYSTEMS.map((h) => (
                      <button
                        key={h.id || "none"}
                        type="button"
                        onClick={() => setHost(h.id)}
                        className={`rounded-[7px] px-3.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                          host === h.id
                            ? "bg-white text-[#18181d] shadow-xs ring-1 ring-[#d5d9e2]"
                            : "text-[#5e6370] hover:text-[#18181d]"
                        }`}
                      >
                        {h.name}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#e2e5ec] bg-[#f5f7fa] p-3 text-[13px] text-[#4a4f5c]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5e6370]" />
                    <span>
                      {activeHostObj.id
                        ? `${activeHostObj.name} offers ${activeHostObj.offered} controls of the suggested baseline: ${activeHostObj.inherited} inherited by default and ${activeHostObj.hybrid} hybrid, each changeable later. (${activeHostObj.auth})`
                        : "No host system: every control of the baseline is the program's own."}
                    </span>
                  </div>
                </div>

                {/* Systems */}
                {systems.map((sys, sysIdx) => {
                  const chosenInfo = INFO_TYPES.filter((t) => sys.info.includes(t.id));
                  const infoSug =
                    chosenInfo.length > 0
                      ? ([0, 1, 2].map((i) =>
                          LEVELS[Math.max(...chosenInfo.map((t) => t.cia[i]))],
                        ) as [CiaLevel, CiaLevel, CiaLevel])
                      : null;
                  const matchesSug =
                    infoSug &&
                    infoSug[0] === sys.cia[0] &&
                    infoSug[1] === sys.cia[1] &&
                    infoSug[2] === sys.cia[2];
                  const liveEls = sys.elements.filter((e) => e.state !== "removed");
                  const ordered = orderElements(sys.elements);

                  const updateSys = (patch: Partial<WizardSystem>) => {
                    setSystems((prev) =>
                      prev.map((s, idx) => (idx === sysIdx ? { ...s, ...patch } : s)),
                    );
                  };

                  return (
                    <section
                      key={sys.id}
                      className="space-y-5 rounded-xl border border-[#d5d9e2] bg-white p-5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6e7380]">
                            {sysIdx === 0 ? "Authorization boundary" : `System ${sysIdx + 1}`}
                          </div>
                          <h3 className="text-[16px] font-semibold text-[#18181d]">
                            {sys.name || "Untitled system"}
                          </h3>
                        </div>
                        {sysIdx > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSystems((prev) => prev.filter((_, idx) => idx !== sysIdx))
                            }
                            className="rounded-lg border border-[#d5d9e2] px-2.5 py-1 text-xs font-medium text-[#5e6370] hover:bg-[#f5f7fa] cursor-pointer"
                          >
                            Remove system
                          </button>
                        )}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block text-[13px] font-medium text-[#18181d]">Name</label>
                          <input
                            type="text"
                            value={sys.name}
                            onChange={(e) => updateSys({ name: e.target.value })}
                            className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-[13.5px]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[13px] font-medium text-[#18181d]">Code</label>
                          <input
                            type="text"
                            value={sys.code}
                            onChange={(e) => updateSys({ code: e.target.value.toUpperCase() })}
                            className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 font-mono text-[13.5px] uppercase"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[13px] font-medium text-[#18181d]">Type</label>
                          <Select
                            value={sys.kind}
                            onChange={(v) => updateSys({ kind: v })}
                            options={["Platform", "Enclave", "Major application", "Subsystem"].map(
                              (v) => ({ value: v, label: v }),
                            )}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[13px] font-medium text-[#18181d]">Owner</label>
                          <Select
                            value={sys.owner}
                            onChange={(v) => updateSys({ owner: v })}
                            options={peopleOptions}
                          />
                        </div>
                      </div>

                      {/* Categorization */}
                      <div className="space-y-4 border-t border-[#e8ebf0] pt-4">
                        <h4 className="text-[14px] font-semibold text-[#18181d]">Categorization</h4>

                        <div className="space-y-2">
                          <div className="text-[13px] font-medium text-[#18181d]">
                            Information types{" "}
                            <span className="font-normal text-[#6e7380]">Optional</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {chosenInfo.map((t) => (
                              <span
                                key={t.id}
                                className="rounded-full bg-[#f3f4f6] px-2.5 py-0.5 text-[12px] font-medium text-[#353a46] ring-1 ring-inset ring-[#e2e5ec]"
                              >
                                {t.label}
                              </span>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setInfoDraft([...sys.info]);
                                setInfoModalSysIdx(sysIdx);
                              }}
                              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0b5cff] hover:underline cursor-pointer"
                            >
                              {chosenInfo.length > 0 ? (
                                <Pencil className="h-3 w-3" />
                              ) : (
                                <Plus className="h-3.5 w-3.5" />
                              )}
                              {chosenInfo.length > 0
                                ? "Change information types"
                                : "Choose information types"}
                            </button>
                          </div>
                          {infoSug && (
                            <div
                              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-[12.5px] ${
                                matchesSug
                                  ? "bg-[#ecfdf5] text-[#065f46]"
                                  : "bg-[#eef4ff] text-[#1d4ed8]"
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                {matchesSug ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Sparkles className="h-3.5 w-3.5" />
                                )}
                                Suggested from {chosenInfo.length} information types:{" "}
                                <strong>{infoSug.join(" / ")}</strong>
                                {matchesSug ? " · matches the levels below" : ""}
                              </span>
                              {!matchesSug && (
                                <button
                                  type="button"
                                  onClick={() => updateSys({ cia: [...infoSug] as [CiaLevel, CiaLevel, CiaLevel] })}
                                  className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-[#18181d] ring-1 ring-[#cfd4dc] hover:bg-[#f5f7fa] cursor-pointer"
                                >
                                  Use suggestion
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          {DIMS.map((dname, dIdx) => (
                            <div key={dname} className="space-y-1.5">
                              <span className="block text-[13px] font-medium text-[#18181d]">
                                {dname}
                              </span>
                              <div className="grid grid-cols-3 gap-0.5 rounded-[9px] bg-[#f3f4f6] p-0.5 ring-1 ring-inset ring-[#e2e5ec]">
                                {LEVELS.map((lv) => (
                                  <button
                                    key={lv}
                                    type="button"
                                    onClick={() => {
                                      const next: [CiaLevel, CiaLevel, CiaLevel] = [...sys.cia];
                                      next[dIdx] = lv;
                                      updateSys({ cia: next });
                                    }}
                                    className={`rounded-[7px] py-1.5 text-[12px] font-medium transition cursor-pointer ${
                                      sys.cia[dIdx] === lv
                                        ? "bg-white text-[#18181d] shadow-xs ring-1 ring-[#d5d9e2]"
                                        : "text-[#5e6370] hover:text-[#18181d]"
                                    }`}
                                  >
                                    {lv}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-[13px] font-medium text-[#18181d]">
                              Rationale{" "}
                              <span className="font-normal text-[#6e7380]">Required</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                const infoNames =
                                  chosenInfo.length > 0
                                    ? chosenInfo.map((t) => t.label.toLowerCase()).join(", ")
                                    : "mission system data";
                                updateSys({
                                  rationale: `Categorized ${sys.cia.join(" / ")} based on ${infoNames}. Confidentiality (${sys.cia[0]}) and Integrity (${sys.cia[1]}) reflect mission impact of unauthorized disclosure or modification; Availability (${sys.cia[2]}) reflects operational redundancy.`,
                                  aiDrafted: true,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#d5d9e2] bg-white px-2.5 py-1 text-[12px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                            >
                              <Sparkles className="h-3.5 w-3.5 text-[#0b5cff]" />
                              Draft with Assist
                            </button>
                          </div>
                          <p className="text-[12px] text-[#6e7380]">
                            eMASS asks for it beside the levels. The categorization suggests a baseline; it
                            never chooses one.
                          </p>
                          <textarea
                            rows={3}
                            value={sys.rationale}
                            onChange={(e) => updateSys({ rationale: e.target.value, aiDrafted: false })}
                            className={`w-full rounded-lg border px-3 py-2 text-[13.5px] ${
                              sys.aiDrafted
                                ? "border-[#0b5cff] bg-[#f5f8ff]"
                                : "border-[#cfd4dc] bg-white"
                            }`}
                          />
                        </div>
                      </div>

                      {/* Elements Tree */}
                      <div className="space-y-3 border-t border-[#e8ebf0] pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="flex items-center gap-2 text-[14px] font-semibold text-[#18181d]">
                            Elements
                            <span className="num rounded-full bg-[#f3f4f6] px-2 py-0.5 text-[11.5px] font-medium text-[#555b69] ring-1 ring-inset ring-[#e2e5ec]">
                              {liveEls.length}
                            </span>
                          </h4>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setNewElCode("");
                                setNewElName("");
                                setNewElKind("Hardware");
                                setNewElParent("");
                                setAddElSysIdx(sysIdx);
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#d5d9e2] bg-white px-2.5 text-[12px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add element
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLibSearch("");
                                setLibModalSysIdx(sysIdx);
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#d5d9e2] bg-white px-2.5 text-[12px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                            >
                              <Layers className="h-3.5 w-3.5 text-[#0b5cff]" />
                              Add from library
                            </button>
                          </div>
                        </div>

                        {startMode === "product" && sysIdx === 0 && activeProduct && (
                          <p className="text-[12.5px] text-[#6e7380]">
                            From {activeProduct.product.name} version {activeProduct.version}, configuration{" "}
                            {activeConfigTuple[0]} {activeConfigTuple[1]}. Remove what this variant leaves
                            out; mark what it changes.
                          </p>
                        )}

                        {ordered.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#d5d9e2] bg-[#fafbfc] p-5 text-center text-[13px] text-[#6e7380]">
                            No elements yet. Add elements by hand or pull published components from the
                            Component Library.
                          </div>
                        ) : (
                          <div className="divide-y divide-[#e8ebf0] overflow-visible rounded-xl border border-[#d5d9e2]">
                            {ordered.map(({ el, depth }) => {
                              const off = el.state === "removed";
                              const mod = el.state === "modified";
                              const dispCode = el.from === "product" ? `${sys.prefix}${el.code}` : el.code;
                              const seedCount = el.claimed_controls.filter((c) =>
                                stack.set.has(c.toUpperCase()),
                              ).length;
                              const menuId = `${sysIdx}:${el.k}`;
                              const menuOpen = openMenuEl === menuId;
                              return (
                                <div
                                  key={el.k}
                                  className={`relative flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[13px] ${
                                    off ? "bg-[#fafbfc] opacity-60" : mod ? "bg-[#fffbeb]" : "bg-white"
                                  }`}
                                  style={{ paddingLeft: `${14 + depth * 22}px` }}
                                >
                                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                    <span className="font-mono text-[11.5px] font-semibold text-[#4a4f5c]">
                                      {dispCode}
                                    </span>
                                    <span
                                      className={`font-medium ${
                                        off ? "line-through text-[#6e7380]" : "text-[#18181d]"
                                      }`}
                                    >
                                      {el.name}
                                    </span>
                                    <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[11px] text-[#5e6370]">
                                      {el.kind}
                                    </span>
                                    {el.from === "product" && (
                                      <span className="rounded-full bg-[#f3f4f6] px-2 py-0.5 text-[11px] font-medium text-[#4a4f5c]">
                                        Product
                                      </span>
                                    )}
                                    {(el.from === "added" || el.from === "library") && (
                                      <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-medium text-[#047857]">
                                        Program's own
                                      </span>
                                    )}
                                    {el.library_pin && (
                                      <span className="rounded-full bg-[#eef4ff] px-2 py-0.5 text-[11px] font-medium text-[#0b5cff]">
                                        Library · v{el.library_pin_version || 1}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex shrink-0 items-center gap-2.5">
                                    {off ? (
                                      <span className="text-[11.5px] text-[#b91c1c]">
                                        Removed · {el.why}
                                      </span>
                                    ) : mod ? (
                                      <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-[11px] font-medium text-[#b45309]">
                                        Modified · {el.modified_kinds.join(", ") || "Delta"}
                                      </span>
                                    ) : el.library_pin ? (
                                      <span className="num text-[12px] text-[#6e7380]">
                                        will seed {seedCount} {seedCount === 1 ? "control" : "controls"}
                                      </span>
                                    ) : null}

                                    {off ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSys({
                                            elements: sys.elements.map((x) =>
                                              x.k === el.k ? { ...x, state: "kept", why: "" } : x,
                                            ),
                                          })
                                        }
                                        className="rounded-md border border-[#d5d9e2] bg-white px-2 py-0.5 text-[11.5px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                                      >
                                        Restore
                                      </button>
                                    ) : (
                                      <div className="relative">
                                        <button
                                          type="button"
                                          aria-label={`Actions for ${dispCode}`}
                                          onClick={() => setOpenMenuEl(menuOpen ? null : menuId)}
                                          className="grid h-7 w-7 place-items-center rounded-md text-[#5e6370] hover:bg-[#f3f4f6] hover:text-[#18181d] cursor-pointer"
                                        >
                                          <MoreHorizontal className="h-4 w-4" />
                                        </button>
                                        {menuOpen && (
                                          <div className="absolute right-0 top-8 z-20 w-56 rounded-xl border border-[#d5d9e2] bg-white p-1.5 shadow-lg">
                                            {el.from === "product" &&
                                              el.kind.toLowerCase() !== "subsystem" &&
                                              (mod ? (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setOpenMenuEl(null);
                                                    updateSys({
                                                      elements: sys.elements.map((x) =>
                                                        x.k === el.k
                                                          ? { ...x, state: "kept", modified_kinds: [], why: "" }
                                                          : x,
                                                      ),
                                                    });
                                                  }}
                                                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#f5f7fa] cursor-pointer"
                                                >
                                                  <div className="font-medium text-[#18181d]">
                                                    Mark as inherited
                                                  </div>
                                                  <div className="text-[11px] text-[#6e7380]">
                                                    Withdraw the change
                                                  </div>
                                                </button>
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setOpenMenuEl(null);
                                                    setModKinds([
                                                      el.kind.toLowerCase() === "software"
                                                        ? "Software"
                                                        : "Hardware",
                                                    ]);
                                                    setModWhy(el.why || "");
                                                    setModifyTarget({ sysIdx, elKey: el.k });
                                                  }}
                                                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#f5f7fa] cursor-pointer"
                                                >
                                                  <div className="font-medium text-[#18181d]">
                                                    Mark as modified
                                                  </div>
                                                  <div className="text-[11px] text-[#6e7380]">
                                                    Software, firmware, hardware or data
                                                  </div>
                                                </button>
                                              ))}
                                            {el.from === "product" ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenMenuEl(null);
                                                  setRemWhy("");
                                                  setRemoveTarget({ sysIdx, elKey: el.k });
                                                }}
                                                className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#fef2f2] cursor-pointer"
                                              >
                                                <div className="font-medium text-[#b91c1c]">
                                                  Remove from this variant
                                                </div>
                                                <div className="text-[11px] text-[#6e7380]">
                                                  With a reason; the product keeps it
                                                </div>
                                              </button>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenMenuEl(null);
                                                  updateSys({
                                                    elements: sys.elements.filter((x) => x.k !== el.k),
                                                  });
                                                }}
                                                className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                                              >
                                                Remove element
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}

                <button
                  type="button"
                  onClick={() =>
                    setSystems((prev) => [
                      ...prev,
                      {
                        ...makeDefaultSystem("blank"),
                        name: `System ${prev.length + 1}`,
                        code: `SYS-230${prev.length + 1}`,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-dashed border-[#cfd4dc] px-4 py-3 text-[13.5px] font-medium text-[#18181d] hover:border-[#0b5cff] hover:bg-[#f5f8ff] cursor-pointer"
                >
                  <Plus className="h-4 w-4 text-[#5e6370]" />
                  Add another system
                  <span className="text-[12px] font-normal text-[#6e7380]">Optional</span>
                </button>
              </div>
            )}

            {/* ==================== STEP 3: BASELINE ==================== */}
            {step === 3 && (
              <div className="space-y-6">
                <div className="space-y-1.5">
                  <h3 className="text-[14px] font-semibold text-[#18181d]">Catalog edition</h3>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e5ec] bg-[#fafbfc] px-4 py-3 text-[13.5px]">
                    <span className="font-semibold text-[#18181d]">NIST SP 800-53 Rev 5 · 5.2.0</span>
                    <span className="text-[12.5px] text-[#6e7380]">
                      Published workspace catalog edition
                    </span>
                  </div>
                </div>

                {/* Suggested Baseline Card */}
                <div className="space-y-3 rounded-xl border border-[#d5d9e2] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Sparkles className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#0b5cff]" />
                      <div>
                        <div className="text-[14px] font-semibold text-[#18181d]">
                          Suggested: {suggestion.label} baseline ·{" "}
                          {profiles.find((p) => p.id === suggestion.profileId)?.control_count ?? 370}{" "}
                          controls
                        </div>
                        <div className="text-[12.5px] text-[#6e7380]">
                          Because {suggestion.why} in step 3, Systems.
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeBaseId === suggestion.profileId ? (
                        <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#109868]">
                          <Check className="h-3.5 w-3.5" />
                          Using the suggestion
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setOverrideBase("")}
                          className="rounded-lg border border-[#d5d9e2] px-2.5 py-1 text-xs font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                        >
                          Use suggestion
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setChooseBaseOpen((o) => !o)}
                        className="rounded-lg border border-[#d5d9e2] px-2.5 py-1 text-xs font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                      >
                        {chooseBaseOpen ? "Done choosing" : "Choose another"}
                      </button>
                    </div>
                  </div>

                  {chooseBaseOpen && (
                    <div className="space-y-3 border-t border-[#e8ebf0] pt-3">
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        {baseProfiles
                          .filter((p) => p.id !== "nist-privacy")
                          .map((bp) => {
                            const checked = activeBaseId === bp.id;
                            const label = bp.id.includes("high")
                              ? "High"
                              : bp.id.includes("low")
                                ? "Low"
                                : "Moderate";
                            return (
                              <button
                                key={bp.id}
                                type="button"
                                onClick={() => setOverrideBase(bp.id)}
                                className={`flex items-center gap-2.5 rounded-xl border p-3 text-left cursor-pointer ${
                                  checked
                                    ? "border-[#0b5cff] bg-[#f8fbff] ring-1 ring-[#0b5cff]"
                                    : "border-[#d5d9e2] hover:border-[#adb4c2]"
                                }`}
                              >
                                <span
                                  className={`h-4 w-4 shrink-0 rounded-full ${
                                    checked
                                      ? "ring-[4.5px] ring-inset ring-[#0b5cff]"
                                      : "ring-[1.5px] ring-inset ring-[#bcc2cf]"
                                  }`}
                                />
                                <div>
                                  <div className="text-[13.5px] font-semibold text-[#18181d]">
                                    {label}
                                  </div>
                                  <div className="num text-[12px] text-[#6e7380]">
                                    {bp.control_count} controls
                                    {bp.id === suggestion.profileId ? " · suggested" : ""}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                      </div>
                      <label className="flex items-center gap-2 text-[13px] text-[#4a4f5c] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={combinePrivacy}
                          onChange={(e) => setCombinePrivacy(e.target.checked)}
                          className="h-4 w-4 rounded border-[#cfd4dc]"
                        />
                        Combine with NIST 800-53 Privacy baseline (union of both)
                      </label>
                    </div>
                  )}
                </div>

                {/* Overlays */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#18181d]">
                      Overlays
                      <span className="num rounded-full bg-[#f3f4f6] px-2 py-0.5 text-[11.5px] font-medium text-[#555b69] ring-1 ring-inset ring-[#e2e5ec]">
                        {selectedOverlays.length}
                      </span>
                    </h3>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOverlayMenuOpen((o) => !o)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#d5d9e2] bg-white px-2.5 text-[12px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add overlay
                      </button>
                      {overlayMenuOpen && (
                        <div className="absolute right-0 top-8 z-20 w-80 rounded-xl border border-[#d5d9e2] bg-white p-1.5 shadow-lg">
                          {overlayProfiles.filter((o) => !selectedOverlays.includes(o.id)).length ===
                          0 ? (
                            <div className="px-3 py-2 text-xs text-[#6e7380]">
                              All published overlays are in the stack.
                            </div>
                          ) : (
                            overlayProfiles
                              .filter((o) => !selectedOverlays.includes(o.id))
                              .map((ov) => (
                                <button
                                  key={ov.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedOverlays((prev) => [...prev, ov.id]);
                                    setOverlayMenuOpen(false);
                                  }}
                                  className="block w-full rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[#f5f7fa] cursor-pointer"
                                >
                                  <div className="font-semibold text-[#18181d]">{ov.name}</div>
                                  <div className="text-[11.5px] text-[#6e7380]">
                                    {ov.control_count} controls
                                  </div>
                                </button>
                              ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="text-[12.5px] text-[#6e7380]">
                    Published overlays stack on the baseline in order, up to six.
                  </p>

                  {selectedOverlays.length > 0 && (
                    <ol className="divide-y divide-[#e8ebf0] rounded-xl border border-[#d5d9e2]">
                      {selectedOverlays.map((oid, idx) => {
                        const ov = overlayProfiles.find((o) => o.id === oid);
                        const layer = stack.layers.find((l) => l.id === oid);
                        return (
                          <li
                            key={oid}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="num text-xs font-semibold text-[#6e7380]">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="font-semibold text-[#18181d]">{ov?.name || oid}</div>
                                <div className="text-[12px] text-[#6e7380]">
                                  {layer && (layer.add || layer.rem)
                                    ? `+${layer.add} −${layer.rem} here`
                                    : "No net control delta on this stack"}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  setSelectedOverlays((prev) => {
                                    const copy = [...prev];
                                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                    return copy;
                                  })
                                }
                                className="rounded p-1 text-[#5e6370] hover:bg-[#f3f4f6] disabled:opacity-30 cursor-pointer"
                                aria-label="Move overlay up"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === selectedOverlays.length - 1}
                                onClick={() =>
                                  setSelectedOverlays((prev) => {
                                    const copy = [...prev];
                                    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                                    return copy;
                                  })
                                }
                                className="rounded p-1 text-[#5e6370] hover:bg-[#f3f4f6] disabled:opacity-30 cursor-pointer"
                                aria-label="Move overlay down"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedOverlays((prev) => prev.filter((x) => x !== oid))
                                }
                                className="rounded p-1 text-[#5e6370] hover:bg-[#fef2f2] hover:text-[#b91c1c] cursor-pointer"
                                aria-label="Remove overlay"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {!selectedOverlays.includes("cnssi-1253-classified") &&
                    overlayProfiles.some((o) => o.id === "cnssi-1253-classified") && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e5ec] bg-[#f5f7fa] px-3.5 py-2.5 text-[12.5px] text-[#4a4f5c]">
                        <span className="flex items-center gap-2">
                          <Info className="h-4 w-4 text-[#5e6370]" />A national security system
                          usually adds CNSSI 1253 Classified / National Security Overlay.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedOverlays((prev) => [...prev, "cnssi-1253-classified"])
                          }
                          className="font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                        >
                          Add it
                        </button>
                      </div>
                    )}
                </div>

                {/* Program Tailoring */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[#18181d]">Program tailoring</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setTailorCode("");
                        setTailorAct("add");
                        setTailorWhy("");
                        setTailorOpen(true);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#d5d9e2] bg-white px-2.5 text-[12px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      Tailor for this program
                    </button>
                  </div>
                  {tailoring.length === 0 ? (
                    <p className="text-[12.5px] text-[#6e7380]">
                      No program tailoring decisions: the baseline stands as the stack forms it.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#e8ebf0] rounded-xl border border-[#d5d9e2]">
                      {tailoring.map((t, idx) => (
                        <li
                          key={`${t.code}-${idx}`}
                          className="flex items-start justify-between gap-3 px-4 py-2.5 text-[13px]"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                  t.act === "add"
                                    ? "bg-[#eef4ff] text-[#0b5cff]"
                                    : "bg-[#fef3c7] text-[#b45309]"
                                }`}
                              >
                                {t.act === "add" ? "Adds" : "Removes"}
                              </span>
                              <span className="font-mono font-semibold text-[#18181d]">
                                {t.code}
                              </span>
                            </div>
                            <p className="text-[12.5px] text-[#5e6370]">{t.why}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setTailoring((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-1 text-[#6e7380] hover:bg-[#fef2f2] hover:text-[#b91c1c] cursor-pointer"
                            aria-label={`Remove tailoring ${t.code}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Stack Table */}
                <div className="space-y-2.5">
                  <h3 className="text-[14px] font-semibold text-[#18181d]">Stack</h3>
                  <div className="overflow-x-auto rounded-xl border border-[#d5d9e2]">
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead className="border-b border-[#e2e5ec] bg-[#f7f8fa] text-[12px] font-semibold text-[#555b69]">
                        <tr>
                          <th className="px-4 py-2.5">Layer</th>
                          <th className="px-3 py-2.5 text-right">Added</th>
                          <th className="px-3 py-2.5 text-right">Removed</th>
                          <th className="px-4 py-2.5 text-right">Controls</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e8ebf0]">
                        {stack.layers.map((l) => (
                          <tr key={l.id}>
                            <td className="px-4 py-2.5">
                              <span className="font-medium text-[#18181d]">{l.name}</span>{" "}
                              <span className="ml-1.5 rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[11px] text-[#5e6370]">
                                {l.tag}
                              </span>
                            </td>
                            <td className="num px-3 py-2.5 text-right text-[#047857]">
                              {l.add ? `+${l.add}` : "—"}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-[#b45309]">
                              {l.rem ? `−${l.rem}` : "—"}
                            </td>
                            <td className="num px-4 py-2.5 text-right font-semibold text-[#18181d]">
                              {l.total}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t border-[#d5d9e2] bg-[#fafbfc] font-semibold">
                        <tr>
                          <td className="px-4 py-2.5 text-[#18181d]">Resulting baseline</td>
                          <td />
                          <td />
                          <td className="num px-4 py-2.5 text-right text-[#18181d]">
                            {stack.total}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Resulting Baseline Families */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[#18181d]">
                      Resulting baseline · {stack.total} controls
                    </h3>
                    <div className="inline-grid grid-cols-2 gap-0.5 rounded-lg bg-[#f3f4f6] p-0.5 ring-1 ring-inset ring-[#e2e5ec]">
                      {(["grid", "list"] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setBaselineView(v)}
                          className={`rounded-md px-3 py-1 text-xs font-medium capitalize cursor-pointer ${
                            baselineView === v
                              ? "bg-white text-[#18181d] shadow-xs"
                              : "text-[#5e6370]"
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  {baselineView === "grid" ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {stack.famCounts.map((fc) => (
                        <div
                          key={fc.f}
                          className="rounded-lg border border-[#e2e5ec] bg-[#fafbfc] px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-[12.5px]">
                            <span className="font-mono font-semibold text-[#18181d]">{fc.f}</span>
                            <span className="num font-semibold text-[#18181d]">{fc.total}</span>
                          </div>
                          <div className="truncate text-[11px] text-[#6e7380]">{fc.fname}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#d5d9e2]">
                      <table className="w-full border-collapse text-left text-[12.5px]">
                        <thead className="border-b border-[#e2e5ec] bg-[#f7f8fa] font-semibold text-[#555b69]">
                          <tr>
                            <th className="px-3.5 py-2">Family</th>
                            <th className="px-3 py-2 text-right">Controls</th>
                            <th className="px-3 py-2 text-right">Added</th>
                            <th className="px-3.5 py-2 text-right">Removed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e8ebf0]">
                          {stack.famCounts.map((fc) => (
                            <tr key={fc.f}>
                              <td className="px-3.5 py-2">
                                <span className="mr-2 font-mono font-semibold text-[#18181d]">
                                  {fc.f}
                                </span>
                                <span className="text-[#4a4f5c]">{fc.fname}</span>
                              </td>
                              <td className="num px-3 py-2 text-right font-semibold">{fc.total}</td>
                              <td className="num px-3 py-2 text-right text-[#047857]">
                                {fc.add ? `+${fc.add}` : "—"}
                              </td>
                              <td className="num px-3.5 py-2 text-right text-[#b45309]">
                                {fc.rem ? `−${fc.rem}` : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== STEP 4: TEAM ==================== */}
            {step === 4 && (
              <div className="space-y-5">
                <div className="divide-y divide-[#e8ebf0] rounded-xl border border-[#d5d9e2]">
                  {RMF_ROLES.map((r) => (
                    <div
                      key={r.key}
                      className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_240px] sm:items-center"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#18181d]">
                          {r.label}
                          {!r.required && (
                            <span className="text-[11.5px] font-normal text-[#6e7380]">Optional</span>
                          )}
                        </div>
                        <div className="text-[12.5px] text-[#6e7380]">
                          {r.key === "owner" && roles.owner === "=sys"
                            ? `Owner of ${primarySystem?.code || "primary system"}, carried from step 3, Systems.`
                            : r.hint}
                        </div>
                      </div>
                      <div>
                        {r.key === "assessors" ? (
                          <div className="space-y-2">
                            {roles.assessors.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {roles.assessors.map((nm) => (
                                  <span
                                    key={nm}
                                    className="inline-flex items-center gap-1 rounded-full bg-[#f3f4f6] px-2.5 py-0.5 text-xs font-medium text-[#18181d]"
                                  >
                                    {nm}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRoles((prev) => ({
                                          ...prev,
                                          assessors: prev.assessors.filter((x) => x !== nm),
                                        }))
                                      }
                                      className="text-[#6e7380] hover:text-[#18181d] cursor-pointer"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                            <Select
                              value=""
                              placeholder="Add assessor…"
                              onChange={(v) => {
                                if (v && !roles.assessors.includes(v)) {
                                  setRoles((prev) => ({
                                    ...prev,
                                    assessors: [...prev.assessors, v],
                                  }));
                                }
                              }}
                              options={peopleOptions.filter(
                                (o) => !roles.assessors.includes(o.value),
                              )}
                            />
                          </div>
                        ) : (
                          <Select
                            value={roleHolder(r.key)}
                            onChange={(v) =>
                              setRoles((prev) => ({
                                ...prev,
                                [r.key]: v,
                              }))
                            }
                            options={peopleOptions}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setInviteName("");
                      setInviteEmail("");
                      setInviteOpen(true);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d5d9e2] bg-white px-3 text-[12.5px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5 text-[#5e6370]" />
                    Invite by email
                  </button>
                  <span className="text-[12.5px] text-[#6e7380]">
                    For someone not yet in the workspace
                  </span>
                </div>
              </div>
            )}

            {/* ==================== STEP 5: REVIEW ==================== */}
            {step === 5 && (
              <div className="space-y-6">
                <div className="grid gap-3.5">
                  {[
                    {
                      stepIdx: 0,
                      title: "Start",
                      lines: [
                        startMode === "product" && activeProduct
                          ? `From a product: ${activeProduct.product.name} version ${activeProduct.version}`
                          : startMode === "itcsc"
                            ? `From an ITCSC: ${importFile}`
                            : startMode === "copy"
                              ? "Copy of an existing program's setup"
                              : startMode === "import"
                                ? `Import of ${importFile}`
                                : "Blank program",
                        startMode === "product" && activeProduct
                          ? `Configuration ${activeConfigTuple[0]} ${activeConfigTuple[1]} · ${stats.totalEls} elements`
                          : "",
                      ].filter(Boolean),
                    },
                    {
                      stepIdx: 1,
                      title: "Program",
                      lines: [
                        `${name} · ${code.toUpperCase()}`,
                        `${bl === "AD" ? "Air Defense" : "Mission Systems"}${sponsor ? ` · sponsor ${sponsor}` : ""}`,
                        startOn && targetOn ? `${startOn} start · authorization by ${targetOn}` : "",
                      ].filter(Boolean),
                    },
                    {
                      stepIdx: 2,
                      title: "Systems",
                      lines: [
                        ...systems.map(
                          (s) =>
                            `${s.code} · ${s.cia.join(" / ")} · ${s.elements.filter((e) => e.state !== "removed").length} elements`,
                        ),
                        `${stats.pins} library pins${stats.removed ? ` · ${stats.removed} removed` : ""}${stats.modified ? ` · ${stats.modified} modified` : ""}${stats.own ? ` · ${stats.own} program's own` : ""}`,
                        activeHostObj.id
                          ? `Carried by ${activeHostObj.name} · ${activeHostObj.inherited} controls inherited by default`
                          : "No host system",
                      ],
                    },
                    {
                      stepIdx: 3,
                      title: "Baseline",
                      lines: [
                        `${stack.layers[0]?.name}${combinePrivacy ? " + Privacy" : ""} · NIST SP 800-53 Rev 5`,
                        selectedOverlays.length > 0
                          ? selectedOverlays
                              .map((oid) => overlayProfiles.find((o) => o.id === oid)?.name || oid)
                              .join(", ")
                          : "No overlays",
                        `${tailoring.length > 0 ? `Tailoring (${tailoring.length} decisions) · ` : ""}${stack.total} controls`,
                      ],
                    },
                    {
                      stepIdx: 4,
                      title: "Team",
                      lines: [
                        `AO ${roleHolder("ao") || "none"} · ISSM ${roleHolder("issm") || "none"} · ISSO ${roleHolder("isso") || "none"}`,
                        `System owner ${roleHolder("owner") || "none"} · Lead assessor ${roleHolder("lead") || "none"}`,
                        `${rolesFilledCount} of 6 roles filled${roles.assessors.length ? ` · ${roles.assessors.length} assessors` : " · no assessors yet"}`,
                      ],
                    },
                  ].map((card) => (
                    <section
                      key={card.title}
                      className="rounded-xl border border-[#d5d9e2] bg-white p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold text-[#18181d]">{card.title}</h3>
                        <button
                          type="button"
                          onClick={() => setStep(card.stepIdx)}
                          className="rounded-lg border border-[#d5d9e2] px-2.5 py-1 text-xs font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                      <ul className="space-y-1 text-[13px] text-[#4a4f5c]">
                        {card.lines.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>

                <section className="rounded-xl border border-[#d5d9e2] bg-[#fafbfc] p-4 space-y-2.5">
                  <h3 className="text-[14px] font-semibold text-[#18181d]">What creating writes</h3>
                  <ul className="space-y-1.5 text-[13px] text-[#353a46]">
                    {[
                      `The program ${code.toUpperCase()} and its ${rolesFilledCount} RMF roles`,
                      `The program profile: ${stack.total} controls (${selectedOverlays.length} ${selectedOverlays.length === 1 ? "overlay" : "overlays"}, ${tailoring.length} tailoring ${tailoring.length === 1 ? "decision" : "decisions"})`,
                      `${systems.length} ${systems.length === 1 ? "system" : "systems"} and ${stats.totalEls} elements with ${stats.pins} library pins`,
                      `A draft SSP with ${stack.total * systems.length} planned control implementations`,
                      `${stats.seededIn} library claims seeded where the control is in the baseline${stats.seededOut ? ` (${stats.seededOut} outside baseline omitted)` : ""}`,
                    ].map((w, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#109868]" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[12px] text-[#6e7380]">
                    One atomic transaction writes all of it, or none of it.
                  </p>
                </section>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Footer */}
      <footer className="flex items-center gap-3 border-t border-[#e2e5ec] bg-white px-6 py-3">
        {step === 0 ? (
          <button
            type="button"
            onClick={() => setLeaveOpen(true)}
            className="inline-flex h-9 items-center rounded-lg border border-[#d5d9e2] bg-white px-4 text-[13px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={goBack}
            disabled={submitting}
            className="inline-flex h-9 items-center rounded-lg border border-[#d5d9e2] bg-white px-4 text-[13px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
          >
            Back
          </button>
        )}

        <div className="flex-1" />

        {step < STEPS.length - 1 && (
          <span className="hidden text-[13px] text-[#6e7380] sm:inline">
            Next: {STEPS[step + 1].label}
          </span>
        )}
        {step > 0 && step < STEPS.length - 1 && reached >= STEPS.length - 1 && (
          <button
            type="button"
            onClick={() => setStep(STEPS.length - 1)}
            className="inline-flex h-9 items-center rounded-lg border border-[#d5d9e2] bg-white px-3.5 text-[13px] font-medium text-[#18181d] hover:bg-[#f5f7fa] cursor-pointer"
          >
            Back to review
          </button>
        )}
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={goNext}
            className="inline-flex h-9 items-center rounded-lg bg-[#0b5cff] px-4 text-[13px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            Continue
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleCreateProgram}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-5 text-[13px] font-medium text-white hover:bg-[#0a4fdb] disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            {submitting ? "Creating…" : "Create program"}
          </button>
        )}
      </footer>

      {/* ==================== DIALOGS ==================== */}

      {/* Leave confirmation */}
      <Dialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave program creation?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLeaveOpen(false)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={() => {
                setLeaveOpen(false);
                navigate("/portfolio");
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Leave wizard
            </button>
          </>
        }
      >
        <p className="text-[13.5px] text-[#4a4f5c]">
          You can return to Portfolio or Home without creating a program yet.
        </p>
      </Dialog>

      {/* Information Types Modal */}
      <Dialog
        open={infoModalSysIdx !== null}
        onClose={() => setInfoModalSysIdx(null)}
        title="Information types"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInfoModalSysIdx(null)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (infoModalSysIdx !== null) {
                  setSystems((prev) =>
                    prev.map((s, idx) =>
                      idx === infoModalSysIdx ? { ...s, info: [...infoDraft] } : s,
                    ),
                  );
                }
                setInfoModalSysIdx(null);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Use {infoDraft.length} {infoDraft.length === 1 ? "type" : "types"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-[#5e6370]">
            SP 800-60 information types processed or stored by this system. Each carries provisional C/I/A levels.
          </p>
          <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
            {INFO_TYPES.map((t) => {
              const on = infoDraft.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setInfoDraft((prev) =>
                      prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id],
                    )
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-[13px] cursor-pointer ${
                    on ? "border-[#0b5cff] bg-[#f5f8ff]" : "border-[#e2e5ec] hover:border-[#bcc2cf]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <input type="checkbox" readOnly checked={on} className="h-4 w-4" />
                    <span className="font-medium text-[#18181d]">{t.label}</span>
                  </span>
                  <span className="font-mono text-[11.5px] text-[#5e6370]">
                    C {LEVELS[t.cia[0]][0]} · I {LEVELS[t.cia[1]][0]} · A {LEVELS[t.cia[2]][0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Dialog>

      {/* Add Element Modal */}
      <Dialog
        open={addElSysIdx !== null}
        onClose={() => setAddElSysIdx(null)}
        title="Add element"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddElSysIdx(null)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (addElSysIdx === null || !newElCode.trim() || !newElName.trim()) return;
                setSystems((prev) =>
                  prev.map((s, idx) =>
                    idx === addElSysIdx
                      ? {
                          ...s,
                          elements: [
                            ...s.elements,
                            {
                              k: uid("el"),
                              code: newElCode.trim().toUpperCase(),
                              name: newElName.trim(),
                              kind: newElKind,
                              parent_code: newElParent,
                              from: "added",
                              library_pin: "",
                              library_pin_version: 0,
                              claimed_controls: [],
                              state: "kept",
                              modified_kinds: [],
                              why: "",
                            },
                          ],
                        }
                      : s,
                  ),
                );
                setAddElSysIdx(null);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Add element
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Code</label>
              <input
                type="text"
                value={newElCode}
                onChange={(e) => setNewElCode(e.target.value.toUpperCase())}
                placeholder="CD-GW"
                className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 font-mono text-sm uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Type</label>
              <Select
                value={newElKind}
                onChange={setNewElKind}
                options={["Hardware", "Software", "Firmware", "Subsystem", "Service"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Name</label>
            <input
              type="text"
              value={newElName}
              onChange={(e) => setNewElName(e.target.value)}
              placeholder="Customer Launcher Gateway"
              className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Dialog>

      {/* Add from Library Modal */}
      <Dialog
        open={libModalSysIdx !== null}
        onClose={() => setLibModalSysIdx(null)}
        title="Add from Component Library"
        footer={
          <button
            type="button"
            onClick={() => setLibModalSysIdx(null)}
            className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
          >
            Done
          </button>
        }
      >
        <div className="space-y-3">
          <input
            type="text"
            value={libSearch}
            onChange={(e) => setLibSearch(e.target.value)}
            placeholder="Search reusable components…"
            className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
          />
          <div className="max-h-[340px] divide-y divide-[#e8ebf0] overflow-y-auto rounded-xl border border-[#d5d9e2]">
            {components
              .filter(
                (c) =>
                  !libSearch.trim() ||
                  `${c.code} ${c.name} ${c.kind}`.toLowerCase().includes(libSearch.toLowerCase()),
              )
              .map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#18181d]">
                      {c.name}{" "}
                      <span className="ml-1 font-mono font-normal text-[#6e7380]">v{c.version}</span>
                    </div>
                    <div className="truncate text-[#6e7380]">
                      {c.code} · {c.kind} · {c.owner}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (libModalSysIdx === null) return;
                      setSystems((prev) =>
                        prev.map((s, idx) =>
                          idx === libModalSysIdx
                            ? {
                                ...s,
                                elements: [
                                  ...s.elements,
                                  {
                                    k: uid("el"),
                                    code: c.code,
                                    name: c.name,
                                    kind: c.kind,
                                    parent_code: "",
                                    from: "library",
                                    library_pin: c.name,
                                    library_pin_version: Number(c.version.split(".")[0]) || 1,
                                    component_id: c.id,
                                    claimed_controls: [],
                                    state: "kept",
                                    modified_kinds: [],
                                    why: "",
                                  },
                                ],
                              }
                            : s,
                        ),
                      );
                      toast(`Added ${c.name} from Component Library`);
                      setLibModalSysIdx(null);
                    }}
                    className="shrink-0 rounded-lg bg-[#0b5cff] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              ))}
          </div>
        </div>
      </Dialog>

      {/* Mark as Modified Modal */}
      <Dialog
        open={modifyTarget !== null}
        onClose={() => setModifyTarget(null)}
        title="Mark as modified"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModifyTarget(null)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!modifyTarget || !modWhy.trim()) {
                  toast("Enter why this element is modified", "error");
                  return;
                }
                setSystems((prev) =>
                  prev.map((s, idx) =>
                    idx === modifyTarget.sysIdx
                      ? {
                          ...s,
                          elements: s.elements.map((e) =>
                            e.k === modifyTarget.elKey
                              ? {
                                  ...e,
                                  state: "modified",
                                  modified_kinds: modKinds.length ? modKinds : ["Software"],
                                  why: modWhy.trim(),
                                }
                              : e,
                          ),
                        }
                      : s,
                  ),
                );
                setModifyTarget(null);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Mark as modified
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-[#5e6370]">
            The controls behind this element become Modified here, and the program owes their delta
            assessment.
          </p>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#18181d]">What changed</span>
            <div className="flex flex-wrap gap-2">
              {["Software", "Firmware", "Hardware", "Data"].map((k) => {
                const on = modKinds.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      setModKinds((prev) =>
                        prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k],
                      )
                    }
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      on
                        ? "border-[#0b5cff] bg-[#eef4ff] text-[#0b5cff]"
                        : "border-[#d5d9e2] text-[#5e6370]"
                    }`}
                  >
                    {k}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#18181d]">Why</label>
            <textarea
              rows={3}
              value={modWhy}
              onChange={(e) => setModWhy(e.target.value)}
              placeholder="Describe the customer-specific modification…"
              className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Dialog>

      {/* Remove from Variant Modal */}
      <Dialog
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        title="Remove from this variant"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRemoveTarget(null)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!removeTarget || !remWhy.trim()) {
                  toast("Enter a reason for removing this element", "error");
                  return;
                }
                setSystems((prev) =>
                  prev.map((s, idx) =>
                    idx === removeTarget.sysIdx
                      ? {
                          ...s,
                          elements: s.elements.map((e) =>
                            e.k === removeTarget.elKey
                              ? { ...e, state: "removed", why: remWhy.trim() }
                              : e,
                          ),
                        }
                      : s,
                  ),
                );
                setRemoveTarget(null);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Remove from variant
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-[#5e6370]">
            The product keeps this element; this variant excludes it and flags its controls as Changed here.
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#18181d]">Reason</label>
            <textarea
              rows={3}
              value={remWhy}
              onChange={(e) => setRemWhy(e.target.value)}
              placeholder="Why does this variant leave out this element?"
              className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Dialog>

      {/* Program Tailoring Modal */}
      <Dialog
        open={tailorOpen}
        onClose={() => setTailorOpen(false)}
        title="Tailor for this program"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTailorOpen(false)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!tailorCode.trim() || !tailorWhy.trim()) {
                  toast("Control code and rationale are required", "error");
                  return;
                }
                setTailoring((prev) => [
                  ...prev,
                  {
                    code: tailorCode.trim().toUpperCase(),
                    act: tailorAct,
                    why: tailorWhy.trim(),
                  },
                ]);
                setTailorOpen(false);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Add decision
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Control code</label>
              <input
                type="text"
                value={tailorCode}
                onChange={(e) => setTailorCode(e.target.value.toUpperCase())}
                placeholder="SR-4 or PE-17"
                className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 font-mono text-sm uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Decision</label>
              <Select
                value={tailorAct}
                onChange={(v) => setTailorAct(v as "add" | "remove")}
                options={[
                  { value: "add", label: "Add control to baseline" },
                  { value: "remove", label: "Remove control (tailor out)" },
                ]}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Rationale</label>
            <textarea
              rows={3}
              value={tailorWhy}
              onChange={(e) => setTailorWhy(e.target.value)}
              placeholder="Customer requirement or operational justification…"
              className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Dialog>

      {/* Invite by Email Modal */}
      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite person by email"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="rounded-lg border border-[#d5d9e2] px-3.5 py-2 text-xs font-medium text-[#18181d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!inviteName.trim()) return;
                setInvitedPeople((prev) => [...prev, inviteName.trim()]);
                toast(`Invited ${inviteName.trim()} (${inviteEmail || "pending email"})`);
                setInviteOpen(false);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              Send invite
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Full name</label>
            <input
              type="text"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Alex Mercer"
              className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Email</label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="alex.mercer@defense.gov"
              className="w-full rounded-lg border border-[#cfd4dc] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
