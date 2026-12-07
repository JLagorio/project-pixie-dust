import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Upload, X } from "lucide-react";
import { api } from "@/api/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApp } from "@/context/AppContext";
import type {
  CommonProviderRecord,
  ComponentRecord,
  EnclaveRecord,
  ProductCatalogEntry,
  RefProfile,
} from "@/types";
import { WizardModals } from "./wizard/wizardModals";
import {
  WizardStepBaseline,
  WizardStepDetails,
  WizardStepReview,
  WizardStepStart,
  WizardStepSystems,
  WizardStepTeam,
} from "./wizard/wizardSteps";
import {
  buildHostOptions,
  type CiaLevel,
  DEMO_ITCSC,
  type ImportedFileMeta,
  NIST_FAMILIES,
  normalizeCiaLevel,
  parseUploadedSspOrItcsc,
  type StartMode,
  STEPS,
  suggestBaseline,
  type TailoringDecision,
  uid,
  type WizardElement,
  type WizardSystem,
} from "./wizard/wizardTypes";

export function ProgramWizardPage() {
  const { programs, users, actor, navigate, refresh, setActiveProgramId, toast } = useApp();

  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [tried, setTried] = useState<Record<number, boolean>>({});

  // Data from backend
  const [catalog, setCatalog] = useState<ProductCatalogEntry[]>([]);
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [profiles, setProfiles] = useState<RefProfile[]>([]);
  const [enclaves, setEnclaves] = useState<EnclaveRecord[]>([]);
  const [providers, setProviders] = useState<CommonProviderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Step 0: Start
  const [startMode, setStartMode] = useState<StartMode>("product");
  const [selectedProdId, setSelectedProdId] = useState<string>("");
  const [selectedConfig, setSelectedConfig] = useState<string>("B");
  const [importedMeta, setImportedMeta] = useState<ImportedFileMeta | null>(null);
  const [copyFromId, setCopyFromId] = useState<string>("PRG-1090");
  const [copyLoading, setCopyLoading] = useState(false);
  const [copySummary, setCopySummary] = useState<string[]>([
    "Categorization, host system, and business line",
    "System boundary & control baseline layers",
    "Assigned RMF roles and holders",
  ]);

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

  const buildProductElements = (entry: ProductCatalogEntry, cfgCode: string): WizardElement[] =>
    entry.elements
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
        kind: "Weapon Variant",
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
        kind: "Weapon Variant",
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
        kind: "Subsystem",
        owner: actor || "Ingrid Solberg",
        cia: ["High", "High", "Moderate"],
        info: ["fire", "keys", "guidance"],
        rationale:
          mode === "copy"
            ? "Copied from reference program categorization."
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
      kind: "Subsystem",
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
    void Promise.all([
      api.listProductCatalog(),
      api.listComponents(),
      api.listReferenceProfiles(),
      api.listEnclaves().catch(() => [] as EnclaveRecord[]),
      api.listProviders().catch(() => [] as CommonProviderRecord[]),
    ])
      .then(([cat, cmps, profs, encs, provs]) => {
        if (cancelled) return;
        setCatalog(cat);
        setComponents(cmps);
        setProfiles(profs);
        setEnclaves(encs);
        setProviders(provs);
        const x800 = cat.find((p) => p.product.code === "X800") || cat[0];
        if (x800) {
          setSelectedProdId(x800.product.id);
          const defaultCfg =
            x800.configs.find(([c]) => c === "B")?.[0] || x800.configs[0]?.[0] || "STD";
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

  const hostOptions = useMemo(
    () => buildHostOptions(enclaves, providers),
    [enclaves, providers],
  );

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

  const loadCopiedProgram = useCallback(
    async (sourceId: string) => {
      if (!sourceId) return;
      setCopyLoading(true);
      try {
        const [prog, ctlSummary, sysList, roleList] = await Promise.all([
          api.getProgram(sourceId),
          api.getControlsSummary(sourceId).catch(() => null),
          api.listSystems(sourceId).catch(() => []),
          api.listProgramRoles(sourceId).catch(() => []),
        ]);

        const cia: [CiaLevel, CiaLevel, CiaLevel] = [
          normalizeCiaLevel(prog.confidentiality) || "Moderate",
          normalizeCiaLevel(prog.integrity) || "Moderate",
          normalizeCiaLevel(prog.availability) || "Moderate",
        ];

        setName(`${prog.name} (Copy)`);
        setMission(prog.description || mission);
        setBl(prog.business_line?.startsWith("MS") ? "MS" : "AD");
        if (prog.sponsor) setSponsor(prog.sponsor);
        if (prog.host && prog.host !== "No host system") setHost(prog.host);
        else setHost("");

        if (sysList.length > 0) {
          setSystems(
            sysList.map((s) => ({
              id: uid("sys"),
              name: s.name,
              code: s.code,
              kind: s.kind || "Subsystem",
              owner: s.owner || prog.owner || actor,
              cia: [...cia] as [CiaLevel, CiaLevel, CiaLevel],
              info: [],
              rationale:
                s.description ||
                `Copied from ${prog.code} (${prog.name}), categorized ${cia.join(" / ")}.`,
              aiDrafted: false,
              open: true,
              prefix: "",
              elements: [],
            })),
          );
        } else {
          setSystems([
            {
              id: uid("sys"),
              name: `${prog.name} Boundary`,
              code: `${prog.code}-SYS`,
              kind: "Subsystem",
              owner: prog.owner || actor,
              cia: [...cia] as [CiaLevel, CiaLevel, CiaLevel],
              info: [],
              rationale: `Copied from ${prog.code} categorization (${cia.join(" / ")}).`,
              aiDrafted: false,
              open: true,
              prefix: "",
              elements: [],
            },
          ]);
        }

        // Prefill baseline layers from summary
        const layers = ctlSummary?.baseline_layers || [];
        const baseLayer = layers.find(
          (l) => l.profile_id === "nist-low" || l.profile_id === "nist-moderate" || l.profile_id === "nist-high",
        );
        setOverrideBase(baseLayer ? baseLayer.profile_id : "");
        setCombinePrivacy(layers.some((l) => l.profile_id === "nist-privacy"));
        const overlayIds = layers
          .filter(
            (l) =>
              l.profile_id !== "nist-low" &&
              l.profile_id !== "nist-moderate" &&
              l.profile_id !== "nist-high" &&
              l.profile_id !== "nist-privacy",
          )
          .map((l) => l.profile_id);
        setSelectedOverlays(overlayIds);

        // Prefill RMF roles
        if (roleList.length > 0) {
          const findRole = (match: string) =>
            roleList.find((r) => r.rmf_role.toLowerCase().includes(match))?.user_name;
          const assessorNames = roleList
            .filter(
              (r) =>
                r.rmf_role.toLowerCase().includes("assessor") &&
                !r.rmf_role.toLowerCase().includes("lead"),
            )
            .map((r) => r.user_name);
          setRoles((prev) => ({
            ao: findRole("authorizing") || findRole("ao") || prev.ao,
            issm: findRole("issm") || prev.issm,
            isso: findRole("isso") || prev.isso,
            owner: findRole("owner") || prog.owner || prev.owner,
            lead: findRole("lead") || prev.lead,
            assessors: assessorNames,
          }));
        }

        setCopySummary([
          `Categorization ${cia.join(" / ")} from ${prog.code}`,
          `${sysList.length || 1} system(s) & ${layers.length} baseline layer(s) (${ctlSummary?.total ?? 0} controls)`,
          `${roleList.length} RMF role assignment(s) prefilled`,
        ]);
        toast(`Copied setup from ${prog.code}`);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Failed to copy program setup", "error");
      } finally {
        setCopyLoading(false);
      }
    },
    [actor, mission, toast],
  );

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
      setImportedMeta(null);
      setSystems([makeDefaultSystem("itcsc")]);
    } else if (mode === "blank") {
      setName("");
      setMission("");
      setHost("");
      setSystems([makeDefaultSystem("blank")]);
    } else if (mode === "import") {
      setImportedMeta(null);
      setSystems([makeDefaultSystem("import")]);
    } else if (mode === "copy") {
      const targetCopy = copyFromId || programs[0]?.program.id || "";
      if (targetCopy) {
        setCopyFromId(targetCopy);
        void loadCopiedProgram(targetCopy);
      } else {
        setSystems([makeDefaultSystem("copy")]);
      }
    }
  };

  const loadDemoItcsc = () => {
    setImportedMeta({
      name: DEMO_ITCSC.file,
      sizeLabel: DEMO_ITCSC.size,
      summary: `${DEMO_ITCSC.form} · read just now`,
      parsedControls: [],
      isDemoItcsc: true,
    });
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
    toast(`Read ${DEMO_ITCSC.read} of ${DEMO_ITCSC.of} fields from ${DEMO_ITCSC.file}`);
  };

  const handleUploadItcscFile = async (file: File) => {
    const text = await file.text().catch(() => "");
    const parsed = parseUploadedSspOrItcsc(file.name, text);
    const sizeLabel = `${Math.max(1, Math.round(file.size / 1024))} KB`;
    setImportedMeta({
      name: file.name,
      sizeLabel,
      summary: parsed.summary,
      parsedControls: parsed.controlCodes,
    });
    if (parsed.systemName) setName(parsed.systemName);
    if (parsed.mission) setMission(parsed.mission);
    if (parsed.cia) {
      setSystems([
        {
          id: uid("sys"),
          name: parsed.systemName || DEMO_ITCSC.name,
          code: parsed.systemAcronym || "SYS-ITCSC",
          kind: "Weapon Variant",
          owner: actor || "Ingrid Solberg",
          cia: parsed.cia,
          info: [],
          rationale: `Imported from ${file.name} (${parsed.cia.join(" / ")}).`,
          aiDrafted: false,
          open: true,
          prefix: "",
          elements: [],
        },
      ]);
    }
    toast(`Loaded ITCSC file ${file.name}`);
  };

  const handleUploadSspFile = async (file: File) => {
    const text = await file.text().catch(() => "");
    const parsed = parseUploadedSspOrItcsc(file.name, text);
    const sizeLabel = `${Math.max(1, Math.round(file.size / 1024))} KB`;
    setImportedMeta({
      name: file.name,
      sizeLabel,
      summary: parsed.summary,
      parsedControls: parsed.controlCodes,
    });
    if (parsed.systemName) setName(parsed.systemName);
    if (parsed.mission) setMission(parsed.mission);
    setSystems([
      {
        id: uid("sys"),
        name: parsed.systemName || "Imported Mission System",
        code: parsed.systemAcronym || "SYS-SSP",
        kind: "Subsystem",
        owner: actor || "Ingrid Solberg",
        cia: parsed.cia || ["High", "High", "Moderate"],
        info: [],
        rationale: `Imported from ${file.name}${parsed.controlCodes.length ? ` (${parsed.controlCodes.length} controls parsed)` : ""}.`,
        aiDrafted: false,
        open: true,
        prefix: "",
        elements: [],
      },
    ]);
    if (parsed.controlCodes.length > 0) {
      const baseId = suggestBaseline(parsed.cia || ["High", "High", "Moderate"]).profileId;
      const baseSet = new Set(
        (profiles.find((p) => p.id === baseId)?.control_codes || []).map((c) => c.toUpperCase()),
      );
      const extra = parsed.controlCodes
        .filter((c) => !baseSet.has(c))
        .slice(0, 25)
        .map<TailoringDecision>((c) => ({
          code: c,
          act: "add",
          why: `Included from imported SSP (${file.name})`,
        }));
      if (extra.length > 0) setTailoring(extra);
    }
    toast(`Parsed ${file.name}${parsed.controlCodes.length ? ` · ${parsed.controlCodes.length} controls` : ""}`);
  };

  const handleLoadSampleSsp = () => {
    setImportedMeta({
      name: "CustomerD_Mission_SSP_v1.1.2.json",
      sizeLabel: "412 KB",
      summary: "OSCAL SSP 1.1.2 · High / High / Moderate · 370 controls matched",
      parsedControls: [],
    });
    setSystems([makeDefaultSystem("import")]);
    toast("Parsed sample OSCAL SSP 1.1.2 into wizard draft");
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

  // Compute live baseline stack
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
    ]);
    return Array.from(names)
      .filter(Boolean)
      .sort()
      .map((nm) => ({ value: nm, label: nm === actor ? `${nm} (You)` : nm }));
  }, [users, actor]);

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

  const stepErrors = (s: number): string[] => {
    const errs: string[] = [];
    if (s === 0) {
      if (startMode === "itcsc" && !importedMeta) {
        errs.push("Choose a completed ITCSC to read, or start another way.");
      }
      if (startMode === "import" && !importedMeta) {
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

  const goBack = () => setStep((s) => Math.max(0, s - 1));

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
    return {
      totalEls,
      pins,
      modified,
      removed,
      own,
      seededIn: seededIn.size,
      seededOut: seededOut.size,
    };
  }, [systems, stack.set]);

  const handleInviteMember = async (memberName: string, memberEmail: string) => {
    try {
      const email =
        memberEmail ||
        `${memberName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@workspace.local`;
      await api.createUser({
        name: memberName,
        email,
        workspace_role: "Program Member",
        title: "Program Member",
      });
      await refresh();
      toast(`Invited and added ${memberName} to workspace`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to invite user", "error");
    }
  };

  const handleCreateProgram = async () => {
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
      setActiveProgramId(resp.program.id, resp.program.code);
      toast(
        `Created ${resp.program.code} · ${resp.controls_total} controls (${resp.controls_inherited} inherited)`,
      );
      navigate("/overview", { programCode: resp.program.code });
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
  const activeHostObj = hostOptions.find((h) => h.id === host) || hostOptions[0];
  const isItcsc = startMode === "itcsc" && Boolean(importedMeta?.isDemoItcsc);

  return (
    <div className="fixed inset-0 z-40 grid grid-rows-[60px_minmax(0,1fr)_auto] bg-background text-foreground">
      {/* Top Bar */}
      <header className="flex items-center gap-3 border-b border-border bg-card px-5">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setLeaveOpen(true)}
          aria-label="Close wizard"
        >
          <X className="h-4 w-4" />
        </Button>
        <h1 className="flex-1 truncate text-[16px] font-semibold tracking-[-0.01em] text-foreground">
          Create program
        </h1>
        <span className="num text-[13px] font-medium text-muted-foreground">
          Step {step + 1} of {STEPS.length}
        </span>
      </header>

      {/* Scrollable Body */}
      <div ref={scrollRef} className="min-h-0 overflow-y-auto bg-background">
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
                          ? "bg-success text-success-foreground"
                          : now
                            ? "bg-primary text-primary-foreground"
                            : "border border-input text-muted-foreground"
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
                          ? "font-semibold text-foreground"
                          : clickable
                            ? "font-medium text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                            : "font-medium text-muted-foreground/50 cursor-default"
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
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Could not create program</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            {currentErrors.length > 0 && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>
                  {currentErrors.length === 1
                    ? "Fix 1 problem to continue"
                    : `Fix ${currentErrors.length} problems to continue`}
                </AlertTitle>
                <AlertDescription>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {currentErrors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <h2 className="text-[24px] font-semibold leading-[32px] tracking-[-0.02em] text-foreground">
                {stepMeta.title}
              </h2>
              <p className="text-[14px] leading-[21px] text-muted-foreground">{stepMeta.lead}</p>
            </div>

            {isItcsc && step > 0 && step < 5 && (
              <div className="flex items-center gap-2.5 rounded-xl border border-success-border bg-success-soft px-3.5 py-2.5 text-[13px] text-success">
                <Upload className="h-4 w-4 shrink-0" />
                <span>
                  Pre-filled from <strong>{DEMO_ITCSC.file}</strong> · fields marked{" "}
                  <Badge variant="secondary" className="rounded bg-primary-soft text-[11px] text-primary">
                    From the ITCSC
                  </Badge>
                </span>
              </div>
            )}

            {step === 0 && (
              <WizardStepStart
                startMode={startMode}
                applyStartSelection={applyStartSelection}
                loading={loading}
                catalog={catalog}
                activeProduct={activeProduct}
                activeConfigTuple={activeConfigTuple}
                importedMeta={importedMeta}
                onClearImport={() => setImportedMeta(null)}
                onUploadItcscFile={(file) => void handleUploadItcscFile(file)}
                onLoadDemoItcsc={loadDemoItcsc}
                onUploadSspFile={(file) => void handleUploadSspFile(file)}
                onLoadSampleSsp={handleLoadSampleSsp}
                copyFromId={copyFromId}
                onCopyProgramChange={(pid) => {
                  setCopyFromId(pid);
                  void loadCopiedProgram(pid);
                }}
                copyLoading={copyLoading}
                copySummary={copySummary}
                programs={programs}
              />
            )}

            {step === 1 && (
              <WizardStepDetails
                name={name}
                setName={setName}
                code={code}
                setCode={setCode}
                codeValidation={codeValidation}
                nextFreeCode={nextFreeCode}
                mission={mission}
                setMission={setMission}
                bl={bl}
                setBl={setBl}
                sponsor={sponsor}
                setSponsor={setSponsor}
                startOn={startOn}
                setStartOn={setStartOn}
                targetOn={targetOn}
                setTargetOn={setTargetOn}
                startMode={startMode}
                activeProduct={activeProduct}
                isItcsc={isItcsc}
                peopleOptions={peopleOptions}
              />
            )}

            {step === 2 && (
              <WizardStepSystems
                host={host}
                setHost={setHost}
                hostOptions={hostOptions}
                activeHostObj={activeHostObj}
                systems={systems}
                setSystems={setSystems}
                openMenuEl={openMenuEl}
                setOpenMenuEl={setOpenMenuEl}
                peopleOptions={peopleOptions}
                stackSet={stack.set}
                startMode={startMode}
                activeProduct={activeProduct}
                activeConfigTuple={activeConfigTuple}
                onOpenInfoModal={(sysIdx, info) => {
                  setInfoDraft(info);
                  setInfoModalSysIdx(sysIdx);
                }}
                onOpenAddElModal={(sysIdx) => {
                  setNewElCode("");
                  setNewElName("");
                  setNewElKind("Hardware");
                  setNewElParent("");
                  setAddElSysIdx(sysIdx);
                }}
                onOpenLibModal={(sysIdx) => {
                  setLibSearch("");
                  setLibModalSysIdx(sysIdx);
                }}
                onOpenModifyModal={(sysIdx, elKey, kind, why) => {
                  setModKinds([kind.toLowerCase() === "software" ? "Software" : "Hardware"]);
                  setModWhy(why);
                  setModifyTarget({ sysIdx, elKey });
                }}
                onOpenRemoveModal={(sysIdx, elKey) => {
                  setRemWhy("");
                  setRemoveTarget({ sysIdx, elKey });
                }}
                onAddBlankSystem={() =>
                  setSystems((prev) => [
                    ...prev,
                    {
                      ...makeDefaultSystem("blank"),
                      name: `System ${prev.length + 1}`,
                      code: `SYS-230${prev.length + 1}`,
                    },
                  ])
                }
              />
            )}

            {step === 3 && (
              <WizardStepBaseline
                profiles={profiles}
                suggestion={suggestion}
                activeBaseId={activeBaseId}
                setOverrideBase={setOverrideBase}
                chooseBaseOpen={chooseBaseOpen}
                setChooseBaseOpen={setChooseBaseOpen}
                baseProfiles={baseProfiles}
                combinePrivacy={combinePrivacy}
                setCombinePrivacy={setCombinePrivacy}
                overlayProfiles={overlayProfiles}
                selectedOverlays={selectedOverlays}
                setSelectedOverlays={setSelectedOverlays}
                overlayMenuOpen={overlayMenuOpen}
                setOverlayMenuOpen={setOverlayMenuOpen}
                tailoring={tailoring}
                setTailoring={setTailoring}
                onOpenTailorModal={() => {
                  setTailorCode("");
                  setTailorAct("add");
                  setTailorWhy("");
                  setTailorOpen(true);
                }}
                stack={stack}
                baselineView={baselineView}
                setBaselineView={setBaselineView}
              />
            )}

            {step === 4 && (
              <WizardStepTeam
                roles={roles}
                setRoles={setRoles}
                roleHolder={roleHolder}
                primarySystem={primarySystem}
                peopleOptions={peopleOptions}
                onOpenInvite={() => {
                  setInviteName("");
                  setInviteEmail("");
                  setInviteOpen(true);
                }}
              />
            )}

            {step === 5 && (
              <WizardStepReview
                startMode={startMode}
                activeProduct={activeProduct}
                activeConfigTuple={activeConfigTuple}
                importedMeta={importedMeta}
                stats={stats}
                name={name}
                code={code}
                bl={bl}
                sponsor={sponsor}
                startOn={startOn}
                targetOn={targetOn}
                systems={systems}
                activeHostObj={activeHostObj}
                stack={stack}
                combinePrivacy={combinePrivacy}
                selectedOverlays={selectedOverlays}
                overlayProfiles={overlayProfiles}
                tailoring={tailoring}
                roleHolder={roleHolder}
                rolesFilledCount={rolesFilledCount}
                assessorsCount={roles.assessors.length}
                setStep={setStep}
              />
            )}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Footer */}
      <footer className="flex items-center gap-3 border-t border-border bg-card px-6 py-3">
        {step === 0 ? (
          <Button type="button" variant="outline" onClick={() => setLeaveOpen(true)}>
            Cancel
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={goBack} disabled={submitting}>
            Back
          </Button>
        )}

        <div className="flex-1" />

        {step < STEPS.length - 1 && (
          <span className="hidden text-[13px] text-muted-foreground sm:inline">
            Next: {STEPS[step + 1].label}
          </span>
        )}
        {step > 0 && step < STEPS.length - 1 && reached >= STEPS.length - 1 && (
          <Button type="button" variant="outline" onClick={() => setStep(STEPS.length - 1)}>
            Back to review
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <Button type="button" onClick={goNext}>
            Continue
          </Button>
        ) : (
          <Button type="button" disabled={submitting} onClick={handleCreateProgram}>
            <Check className="h-4 w-4" />
            {submitting ? "Creating…" : "Create program"}
          </Button>
        )}
      </footer>

      <WizardModals
        leaveOpen={leaveOpen}
        setLeaveOpen={setLeaveOpen}
        onLeaveConfirm={() => {
          setLeaveOpen(false);
          navigate("/portfolio");
        }}
        infoModalSysIdx={infoModalSysIdx}
        setInfoModalSysIdx={setInfoModalSysIdx}
        infoDraft={infoDraft}
        setInfoDraft={setInfoDraft}
        addElSysIdx={addElSysIdx}
        setAddElSysIdx={setAddElSysIdx}
        newElCode={newElCode}
        setNewElCode={setNewElCode}
        newElName={newElName}
        setNewElName={setNewElName}
        newElKind={newElKind}
        setNewElKind={setNewElKind}
        newElParent={newElParent}
        libModalSysIdx={libModalSysIdx}
        setLibModalSysIdx={setLibModalSysIdx}
        libSearch={libSearch}
        setLibSearch={setLibSearch}
        components={components}
        modifyTarget={modifyTarget}
        setModifyTarget={setModifyTarget}
        modKinds={modKinds}
        setModKinds={setModKinds}
        modWhy={modWhy}
        setModWhy={setModWhy}
        removeTarget={removeTarget}
        setRemoveTarget={setRemoveTarget}
        remWhy={remWhy}
        setRemWhy={setRemWhy}
        tailorOpen={tailorOpen}
        setTailorOpen={setTailorOpen}
        tailorCode={tailorCode}
        setTailorCode={setTailorCode}
        tailorAct={tailorAct}
        setTailorAct={setTailorAct}
        tailorWhy={tailorWhy}
        setTailorWhy={setTailorWhy}
        setTailoring={setTailoring}
        inviteOpen={inviteOpen}
        setInviteOpen={setInviteOpen}
        inviteName={inviteName}
        setInviteName={setInviteName}
        inviteEmail={inviteEmail}
        setInviteEmail={setInviteEmail}
        onInviteSubmit={handleInviteMember}
        setSystems={setSystems}
        toast={toast}
      />
    </div>
  );
}
