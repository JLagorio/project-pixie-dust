import { useRef } from "react";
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
import { DatePicker } from "@/components/primitives/DatePicker";
import { Select, type SelectOption } from "@/components/primitives/Select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { SYSTEM_KINDS } from "@/lib/vocabulary";
import type { ProductCatalogEntry, ProgramSummaryRow, RefProfile } from "@/types";
import {
  type CiaLevel,
  daysBetween,
  DEMO_ITCSC,
  DIMS,
  formatDateLong,
  type ImportedFileMeta,
  INFO_TYPES,
  LEVELS,
  orderElements,
  type StartMode,
  type TailoringDecision,
  type WizardHostOption,
  WIZARD_ROLES,
  type WizardSystem,
} from "./wizardTypes";

/* ==================== STEP 0: START ==================== */

export function WizardStepStart({
  startMode,
  applyStartSelection,
  loading,
  catalog,
  activeProduct,
  activeConfigTuple,
  importedMeta,
  onClearImport,
  onUploadItcscFile,
  onLoadDemoItcsc,
  onUploadSspFile,
  onLoadSampleSsp,
  copyFromId,
  onCopyProgramChange,
  copyLoading,
  copySummary,
  programs,
}: {
  startMode: StartMode;
  applyStartSelection: (mode: StartMode, prodId?: string, cfgCode?: string) => void;
  loading: boolean;
  catalog: ProductCatalogEntry[];
  activeProduct: ProductCatalogEntry | null;
  activeConfigTuple: [string, string];
  importedMeta: ImportedFileMeta | null;
  onClearImport: () => void;
  onUploadItcscFile: (file: File) => void;
  onLoadDemoItcsc: () => void;
  onUploadSspFile: (file: File) => void;
  onLoadSampleSsp: () => void;
  copyFromId: string;
  onCopyProgramChange: (programId: string) => void;
  copyLoading: boolean;
  copySummary: string[];
  programs: ProgramSummaryRow[];
}) {
  const itcscInputRef = useRef<HTMLInputElement>(null);
  const sspInputRef = useRef<HTMLInputElement>(null);

  return (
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
                  ? "border-foreground/35 bg-muted/40 ring-1 ring-foreground/20"
                  : "border-border bg-card hover:border-foreground/25"
              }`}
            >
              <span
                className={`row-span-2 grid h-10 w-10 place-items-center rounded-[10px] ${
                  selected
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground ring-1 ring-inset ring-border"
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[14.5px] font-semibold text-foreground">{opt.title}</span>
                {"badge" in opt && opt.badge && (
                  <Badge variant="secondary" className="bg-muted text-[11px] text-muted-foreground">
                    {opt.badge}
                  </Badge>
                )}
              </span>
              <span
                className={`mt-0.5 inline-block h-[18px] w-[18px] rounded-full ${
                  selected
                    ? "ring-[5px] ring-inset ring-primary"
                    : "ring-[1.5px] ring-inset ring-input"
                }`}
              />
              <span className="col-span-2 col-start-2 text-[13px] leading-[19px] text-muted-foreground">
                {opt.desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Product catalog */}
      {startMode === "product" && (
        <div className="space-y-5">
          {loading ? (
            <Card className="py-5">
              <CardContent className="px-5 text-[13px] text-muted-foreground">
                Loading product catalog…
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-2.5">
                <h3 className="text-[14px] font-semibold text-foreground">Product</h3>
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
                            ? "border-foreground/35 bg-muted/40 ring-1 ring-foreground/20"
                            : "border-border bg-card hover:border-foreground/25"
                        }`}
                      >
                        <span
                          className={`inline-block h-[18px] w-[18px] shrink-0 rounded-full ${
                            checked
                              ? "ring-[5px] ring-inset ring-primary"
                              : "ring-[1.5px] ring-inset ring-input"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-semibold text-foreground">
                            {entry.product.name}
                          </div>
                          <div className="text-[12.5px] text-muted-foreground">
                            Version {entry.version} · published {entry.published_on} ·{" "}
                            {entry.satisfied_count}/{entry.assessed_count} assessed satisfied
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <Badge variant="secondary">{entry.product.business_line}</Badge>
                          <span className="text-xs text-muted-foreground">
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
                  <h3 className="text-[14px] font-semibold text-foreground">Configuration</h3>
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
                              ? "border-foreground/35 bg-muted/40 ring-1 ring-foreground/20"
                              : "border-border bg-card hover:border-foreground/25"
                          }`}
                        >
                          <span
                            className={`inline-block h-[18px] w-[18px] shrink-0 rounded-full ${
                              checked
                                ? "ring-[5px] ring-inset ring-primary"
                                : "ring-[1.5px] ring-inset ring-input"
                            }`}
                          />
                          <span className="inline-flex h-7 min-w-[36px] items-center justify-center rounded-md bg-muted px-2 font-mono text-xs font-semibold text-foreground">
                            {cfgCode}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[14px] font-semibold text-foreground">
                              {cfgName}
                            </div>
                            <div className="text-[12.5px] text-muted-foreground">
                              {elCount} {elCount === 1 ? "element" : "elements"}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            {used ? (
                              <span className="text-xs text-muted-foreground">Used by {used[0]}</span>
                            ) : (
                              <Badge
                                variant="secondary"
                                className="bg-success-soft text-success"
                              >
                                No program uses it yet
                              </Badge>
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

      {/* ITCSC Upload / Sample */}
      {startMode === "itcsc" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-[13.5px] font-medium text-foreground">Completed ITCSC</Label>
            <Button type="button" variant="outline" size="sm" onClick={onLoadDemoItcsc}>
              Load sample
            </Button>
          </div>
          <input
            ref={itcscInputRef}
            type="file"
            accept=".json,.xml,.txt,.pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadItcscFile(f);
              e.target.value = "";
            }}
          />
          {importedMeta ? (
            <Card className="py-4 gap-0">
              <CardContent className="space-y-3 px-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Upload className="h-4.5 w-4.5 text-muted-foreground" />
                    <div>
                      <div className="text-[13.5px] font-semibold text-foreground">
                        {importedMeta.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {importedMeta.sizeLabel} · {importedMeta.summary}
                      </div>
                    </div>
                  </div>
                  <Button type="button" variant="outline" size="xs" onClick={onClearImport}>
                    Remove
                  </Button>
                </div>
                {importedMeta.isDemoItcsc && (
                  <>
                    <div className="rounded-lg border border-success-border bg-success-soft px-3 py-2 text-[12.5px] text-success">
                      <strong>
                        {DEMO_ITCSC.read} of {DEMO_ITCSC.of} fields read
                      </strong>{" "}
                      · signed by {DEMO_ITCSC.signed[0][0]} (PM) on {DEMO_ITCSC.signed[0][2]} and{" "}
                      {DEMO_ITCSC.signed[1][0]} (AO) on {DEMO_ITCSC.signed[1][2]}
                    </div>
                    <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-muted-foreground">
                      <li>
                        §1 {DEMO_ITCSC.name} · {DEMO_ITCSC.acronym}
                      </li>
                      <li>§5 PIT system · {DEMO_ITCSC.interfaces.length} external interfaces</li>
                      <li>
                        §6 &amp; §7: National Security System with CNSSI 1253 &amp; Space/Avionics
                        overlays
                      </li>
                      <li>
                        §10 {DEMO_ITCSC.cia.join(" / ")} from {DEMO_ITCSC.info.length} information
                        types
                      </li>
                      <li>§11 5 RMF roles matched to workspace users</li>
                    </ul>
                  </>
                )}
              </CardContent>
            </Card>
          ) : (
            <button
              type="button"
              onClick={() => itcscInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-input bg-card px-6 py-8 text-center transition hover:border-foreground/30 hover:bg-muted/30 cursor-pointer"
            >
              <Upload className="h-5 w-5 text-muted-foreground" />
              <span className="text-[14px] font-semibold text-foreground">
                Choose a completed AF ITCSC file (.json, .xml, .txt, .pdf)
              </span>
              <span className="text-[12.5px] text-muted-foreground">
                Reads categorization, overlays, and control hints, or use Load sample above
              </span>
            </button>
          )}
        </div>
      )}

      {/* Blank */}
      {startMode === "blank" && (
        <Alert className="bg-card">
          <Info className="h-4 w-4 text-muted-foreground" />
          <AlertDescription>
            You will name the system, categorize it and add its elements in step 3, Systems, by hand
            or from the library.
          </AlertDescription>
        </Alert>
      )}

      {/* Import OSCAL SSP */}
      {startMode === "import" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-[13.5px] font-medium text-foreground">
              OSCAL SSP / eMASS export
            </Label>
            <Button type="button" variant="outline" size="sm" onClick={onLoadSampleSsp}>
              Load sample
            </Button>
          </div>
          <input
            ref={sspInputRef}
            type="file"
            accept=".json,.xml,.txt,.pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadSspFile(f);
              e.target.value = "";
            }}
          />
          {importedMeta ? (
            <Card className="py-4 gap-0">
              <CardContent className="flex items-center justify-between gap-3 px-4">
                <div className="flex items-center gap-3">
                  <Upload className="h-4.5 w-4.5 text-muted-foreground" />
                  <div>
                    <div className="text-[13.5px] font-semibold text-foreground">
                      {importedMeta.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {importedMeta.sizeLabel} · {importedMeta.summary}
                    </div>
                  </div>
                </div>
                <Button type="button" variant="outline" size="xs" onClick={onClearImport}>
                  Remove
                </Button>
              </CardContent>
            </Card>
          ) : (
            <button
              type="button"
              onClick={() => sspInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-input bg-card px-6 py-8 text-center transition hover:border-foreground/30 hover:bg-muted/30 cursor-pointer"
            >
              <Upload className="h-5 w-5 text-muted-foreground" />
              <span className="text-[14px] font-semibold text-foreground">
                Upload an OSCAL SSP JSON, XML, TXT, or PDF export
              </span>
              <span className="text-[12.5px] text-muted-foreground">
                Parses real OSCAL JSON system characteristics &amp; controls, or click Load sample
              </span>
            </button>
          )}
        </div>
      )}

      {/* Copy from program */}
      {startMode === "copy" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-[13.5px] font-medium text-foreground">Copy from</Label>
            <Select
              value={copyFromId}
              onChange={onCopyProgramChange}
              options={programs.map((p) => ({
                value: p.program.id,
                label: `${p.program.name} · ${p.program.code}`,
              }))}
            />
          </div>
          {copyLoading ? (
            <p className="text-[13px] text-muted-foreground">Loading program setup…</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
              {copySummary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ==================== STEP 1: PROGRAM DETAILS ==================== */

export function WizardStepDetails({
  name,
  setName,
  code,
  setCode,
  codeValidation,
  nextFreeCode,
  mission,
  setMission,
  bl,
  setBl,
  sponsor,
  setSponsor,
  startOn,
  setStartOn,
  targetOn,
  setTargetOn,
  startMode,
  activeProduct,
  isItcsc,
  peopleOptions,
}: {
  name: string;
  setName: (v: string) => void;
  code: string;
  setCode: (v: string) => void;
  codeValidation: { ok: boolean; msg: string };
  nextFreeCode: string;
  mission: string;
  setMission: (v: string) => void;
  bl: "AD" | "MS";
  setBl: (v: "AD" | "MS") => void;
  sponsor: string;
  setSponsor: (v: string) => void;
  startOn: string;
  setStartOn: (v: string) => void;
  targetOn: string;
  setTargetOn: (v: string) => void;
  startMode: StartMode;
  activeProduct: ProductCatalogEntry | null;
  isItcsc: boolean;
  peopleOptions: SelectOption[];
}) {
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="pn-name" className="flex items-center gap-2 text-[13.5px]">
          Name
          <span className="text-[11.5px] font-normal text-muted-foreground">Required</span>
          {isItcsc && name === DEMO_ITCSC.name && (
            <Badge variant="secondary" className="rounded bg-muted text-[11px] text-muted-foreground">
              From the ITCSC §1
            </Badge>
          )}
        </Label>
        <Input
          id="pn-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Customer D · X800 Eject Launch Integration"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pn-code" className="flex items-center gap-2 text-[13.5px]">
          Code
          <span className="text-[11.5px] font-normal text-muted-foreground">Required</span>
        </Label>
        <p className="text-[12.5px] text-muted-foreground">
          Stable, unique in the workspace. Checked against every program&apos;s code.
        </p>
        <Input
          id="pn-code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="PRG-2301"
          className="font-mono uppercase"
        />
        {code.trim() && (
          <div
            className={`flex items-center gap-1.5 text-[12.5px] font-medium ${
              codeValidation.ok ? "text-success" : "text-destructive"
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
        <Label htmlFor="pn-mission" className="flex items-center gap-2 text-[13.5px]">
          Mission
          <span className="text-[11.5px] font-normal text-muted-foreground">Required</span>
          {isItcsc && mission === DEMO_ITCSC.mission && (
            <Badge variant="secondary" className="rounded bg-muted text-[11px] text-muted-foreground">
              From the ITCSC §2
            </Badge>
          )}
        </Label>
        <p className="text-[12.5px] text-muted-foreground">
          What the program delivers, and for whom. The SSP&apos;s Mission and purpose section starts
          from it.
        </p>
        <Textarea
          id="pn-mission"
          rows={3}
          value={mission}
          onChange={(e) => setMission(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-[13.5px] font-medium text-foreground">Business line</span>
        {startMode === "product" && activeProduct && (
          <p className="text-[12.5px] text-muted-foreground">
            {activeProduct.product.name} belongs to {activeProduct.product.business_line}.
          </p>
        )}
        <div className="inline-grid grid-cols-2 gap-0.5 rounded-[9px] bg-muted p-0.5 ring-1 ring-inset ring-border">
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
                  ? "bg-card text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="flex items-center gap-2 text-[13.5px] font-medium text-foreground">
          Sponsor <span className="text-[11.5px] font-normal text-muted-foreground">Optional</span>
        </span>
        <p className="text-[12.5px] text-muted-foreground">
          The person who answers for the program to the customer.
        </p>
        <Select value={sponsor} onChange={setSponsor} options={peopleOptions} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="block text-[13.5px]">
            Start date <span className="text-[11.5px] font-normal text-muted-foreground">Optional</span>
          </Label>
          <DatePicker
            value={startOn}
            onChange={setStartOn}
            placeholder="Select start date…"
            ariaLabel="Start date"
          />
          <div className="text-xs text-muted-foreground">{formatDateLong(startOn)}</div>
        </div>
        <div className="space-y-1.5">
          <Label className="block text-[13.5px]">
            Target authorization date{" "}
            <span className="text-[11.5px] font-normal text-muted-foreground">Optional</span>
          </Label>
          <DatePicker
            value={targetOn}
            onChange={setTargetOn}
            placeholder="Select target date…"
            ariaLabel="Target authorization date"
          />
          <div className="text-xs text-muted-foreground">
            {formatDateLong(targetOn)}
            {(() => {
              const d = daysBetween(startOn, targetOn);
              return d && d > 0 ? ` · ${d} days after the start` : "";
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== STEP 2: SYSTEMS & CATEGORIZATION ==================== */

export function WizardStepSystems({
  host,
  setHost,
  hostOptions,
  activeHostObj,
  systems,
  setSystems,
  openMenuEl,
  setOpenMenuEl,
  peopleOptions,
  stackSet,
  startMode,
  activeProduct,
  activeConfigTuple,
  onOpenInfoModal,
  onOpenAddElModal,
  onOpenLibModal,
  onOpenModifyModal,
  onOpenRemoveModal,
  onAddBlankSystem,
}: {
  host: string;
  setHost: (v: string) => void;
  hostOptions: WizardHostOption[];
  activeHostObj: WizardHostOption;
  systems: WizardSystem[];
  setSystems: React.Dispatch<React.SetStateAction<WizardSystem[]>>;
  openMenuEl: string | null;
  setOpenMenuEl: (v: string | null) => void;
  peopleOptions: SelectOption[];
  stackSet: Set<string>;
  startMode: StartMode;
  activeProduct: ProductCatalogEntry | null;
  activeConfigTuple: [string, string];
  onOpenInfoModal: (sysIdx: number, info: string[]) => void;
  onOpenAddElModal: (sysIdx: number) => void;
  onOpenLibModal: (sysIdx: number) => void;
  onOpenModifyModal: (sysIdx: number, elKey: string, kind: string, why: string) => void;
  onOpenRemoveModal: (sysIdx: number, elKey: string) => void;
  onAddBlankSystem: () => void;
}) {
  const sysKindOptions = Array.from(
    new Set([...SYSTEM_KINDS, ...systems.map((s) => s.kind).filter(Boolean)]),
  ).map((v) => ({ value: v, label: v }));

  return (
    <div className="space-y-6">
      {/* Host system */}
      <div className="space-y-2.5">
        <h3 className="text-[14.5px] font-semibold text-foreground">Host system</h3>
        <p className="text-[12.5px] text-muted-foreground">
          The separately authorized system, enclave, or common control provider that carries this one.
        </p>
        <div className="inline-flex flex-wrap gap-0.5 rounded-[9px] bg-muted p-0.5 ring-1 ring-inset ring-border">
          {hostOptions.map((h) => (
            <button
              key={h.id || "none"}
              type="button"
              onClick={() => setHost(h.id)}
              className={`rounded-[7px] px-3.5 py-1.5 text-[13px] font-medium transition cursor-pointer ${
                host === h.id
                  ? "bg-card text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {h.name}
            </button>
          ))}
        </div>
        <Alert className="bg-card">
          <Info className="h-4 w-4 text-muted-foreground" />
          <AlertDescription>{activeHostObj.summary}</AlertDescription>
        </Alert>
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
          setSystems((prev) => prev.map((s, idx) => (idx === sysIdx ? { ...s, ...patch } : s)));
        };

        return (
          <Card key={sys.id} className="py-5 gap-0">
            <CardContent className="space-y-5 px-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {sysIdx === 0 ? "Authorization boundary" : `System ${sysIdx + 1}`}
                  </div>
                  <h3 className="text-[16px] font-semibold text-foreground">
                    {sys.name || "Untitled system"}
                  </h3>
                </div>
                {sysIdx > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setSystems((prev) => prev.filter((_, idx) => idx !== sysIdx))}
                  >
                    Remove system
                  </Button>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[13px]">Name</Label>
                  <Input
                    value={sys.name}
                    onChange={(e) => updateSys({ name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[13px]">Code</Label>
                  <Input
                    value={sys.code}
                    onChange={(e) => updateSys({ code: e.target.value.toUpperCase() })}
                    className="font-mono uppercase"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[13px]">Type</Label>
                  <Select
                    value={sys.kind}
                    onChange={(v) => updateSys({ kind: v })}
                    options={sysKindOptions}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[13px]">Owner</Label>
                  <Select
                    value={sys.owner}
                    onChange={(v) => updateSys({ owner: v })}
                    options={peopleOptions}
                  />
                </div>
              </div>

              {/* Categorization */}
              <div className="space-y-4 border-t border-border pt-4">
                <h4 className="text-[14px] font-semibold text-foreground">Categorization</h4>

                <div className="space-y-2">
                  <div className="text-[13px] font-medium text-foreground">
                    Information types{" "}
                    <span className="font-normal text-muted-foreground">Optional</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {chosenInfo.map((t) => (
                      <Badge key={t.id} variant="secondary">
                        {t.label}
                      </Badge>
                    ))}
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={() => onOpenInfoModal(sysIdx, [...sys.info])}
                    >
                      {chosenInfo.length > 0 ? (
                        <Pencil className="h-3 w-3" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {chosenInfo.length > 0
                        ? "Change information types"
                        : "Choose information types"}
                    </Button>
                  </div>
                  {infoSug && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-[12.5px] ${
                        matchesSug
                          ? "border border-success-border bg-success-soft text-success"
                          : "border border-border bg-muted/40 text-foreground"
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
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            updateSys({ cia: [...infoSug] as [CiaLevel, CiaLevel, CiaLevel] })
                          }
                        >
                          Use suggestion
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {DIMS.map((dname, dIdx) => (
                    <div key={dname} className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-foreground">{dname}</span>
                      <div className="grid grid-cols-3 gap-0.5 rounded-[9px] bg-muted p-0.5 ring-1 ring-inset ring-border">
                        {LEVELS.map((lv) => (
                          <button
                            key={lv}
                            type="button"
                            onClick={() => {
                              const next: [CiaLevel, CiaLevel, CiaLevel] = [...sys.cia];
                              next[dIdx] = lv;
                              updateSys({ cia: next });
                            }}
                            className={`rounded-[7px] py-1.5 text-xs font-medium transition cursor-pointer ${
                              sys.cia[dIdx] === lv
                                ? "bg-card text-foreground shadow-xs ring-1 ring-border"
                                : "text-muted-foreground hover:text-foreground"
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
                    <Label className="text-[13px]">
                      Rationale{" "}
                      <span className="font-normal text-muted-foreground">Required</span>
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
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
                    >
                      <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                      Draft with Assist
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    eMASS asks for it beside the levels. The categorization suggests a baseline; it
                    never chooses one.
                  </p>
                  <Textarea
                    rows={3}
                    value={sys.rationale}
                    onChange={(e) => updateSys({ rationale: e.target.value, aiDrafted: false })}
                    className={sys.aiDrafted ? "border-foreground/30 bg-muted/30" : undefined}
                  />
                </div>
              </div>

              {/* Elements Tree */}
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
                    Elements
                    <Badge variant="secondary" className="num">
                      {liveEls.length}
                    </Badge>
                  </h4>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenAddElModal(sysIdx)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add element
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenLibModal(sysIdx)}
                    >
                      <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                      Add from library
                    </Button>
                  </div>
                </div>

                {startMode === "product" && sysIdx === 0 && activeProduct && (
                  <p className="text-[12.5px] text-muted-foreground">
                    From {activeProduct.product.name} version {activeProduct.version}, configuration{" "}
                    {activeConfigTuple[0]} {activeConfigTuple[1]}. Remove what this variant leaves
                    out; mark what it changes.
                  </p>
                )}

                {ordered.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-card p-5 text-center text-[13px] text-muted-foreground">
                    No elements yet. Add elements by hand or pull published components from the
                    Component Library.
                  </div>
                ) : (
                  <div className="divide-y divide-border overflow-visible rounded-xl border border-border">
                    {ordered.map(({ el, depth }) => {
                      const off = el.state === "removed";
                      const mod = el.state === "modified";
                      const dispCode = el.from === "product" ? `${sys.prefix}${el.code}` : el.code;
                      const seedCount = el.claimed_controls.filter((c) =>
                        stackSet.has(c.toUpperCase()),
                      ).length;
                      const menuId = `${sysIdx}:${el.k}`;
                      const menuOpen = openMenuEl === menuId;
                      return (
                        <div
                          key={el.k}
                          className={`relative flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[13px] ${
                            off
                              ? "bg-[#fafafb] opacity-60"
                              : mod
                                ? "bg-warning-soft/50"
                                : "bg-card"
                          }`}
                          style={{ paddingLeft: `${14 + depth * 22}px` }}
                        >
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <span className="font-mono text-[11.5px] font-semibold text-muted-foreground">
                              {dispCode}
                            </span>
                            <span
                              className={`font-medium ${
                                off ? "line-through text-muted-foreground" : "text-foreground"
                              }`}
                            >
                              {el.name}
                            </span>
                            <Badge variant="secondary" className="rounded text-[11px]">
                              {el.kind}
                            </Badge>
                            {el.from === "product" && (
                              <Badge variant="outline" className="text-[11px]">
                                Product
                              </Badge>
                            )}
                            {(el.from === "added" || el.from === "library") && (
                              <Badge
                                variant="secondary"
                                className="bg-success-soft text-[11px] text-success"
                              >
                                Program&apos;s own
                              </Badge>
                            )}
                            {el.library_pin && (
                              <Badge
                                variant="secondary"
                                className="bg-muted text-[11px] text-muted-foreground"
                              >
                                Library · v{el.library_pin_version || 1}
                              </Badge>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            {off ? (
                              <span className="text-[11.5px] text-danger">
                                Removed · {el.why}
                              </span>
                            ) : mod ? (
                              <Badge
                                variant="secondary"
                                className="bg-warning-soft text-[11px] text-warning"
                              >
                                Modified · {el.modified_kinds.join(", ") || "Delta"}
                              </Badge>
                            ) : el.library_pin ? (
                              <span className="num text-xs text-muted-foreground">
                                will seed {seedCount} {seedCount === 1 ? "control" : "controls"}
                              </span>
                            ) : null}

                            {off ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() =>
                                  updateSys({
                                    elements: sys.elements.map((x) =>
                                      x.k === el.k ? { ...x, state: "kept", why: "" } : x,
                                    ),
                                  })
                                }
                              >
                                Restore
                              </Button>
                            ) : (
                              <div className="relative">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={`Actions for ${dispCode}`}
                                  onClick={() => setOpenMenuEl(menuOpen ? null : menuId)}
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                                {menuOpen && (
                                  <div className="absolute right-0 top-8 z-20 w-56 rounded-xl border border-border bg-popover p-1.5 shadow-lg">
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
                                                  ? {
                                                      ...x,
                                                      state: "kept",
                                                      modified_kinds: [],
                                                      why: "",
                                                    }
                                                  : x,
                                              ),
                                            });
                                          }}
                                          className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-accent cursor-pointer"
                                        >
                                          <div className="font-medium text-foreground">
                                            Mark as inherited
                                          </div>
                                          <div className="text-[11px] text-muted-foreground">
                                            Withdraw the change
                                          </div>
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuEl(null);
                                            onOpenModifyModal(sysIdx, el.k, el.kind, el.why || "");
                                          }}
                                          className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-accent cursor-pointer"
                                        >
                                          <div className="font-medium text-foreground">
                                            Mark as modified
                                          </div>
                                          <div className="text-[11px] text-muted-foreground">
                                            Software, firmware, hardware or data
                                          </div>
                                        </button>
                                      ))}
                                    {el.from === "product" ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuEl(null);
                                          onOpenRemoveModal(sysIdx, el.k);
                                        }}
                                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-danger-soft cursor-pointer"
                                      >
                                        <div className="font-medium text-danger">
                                          Remove from this variant
                                        </div>
                                        <div className="text-[11px] text-muted-foreground">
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
                                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-danger hover:bg-danger-soft cursor-pointer"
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
            </CardContent>
          </Card>
        );
      })}

      <button
        type="button"
        onClick={onAddBlankSystem}
        className="inline-flex items-center gap-2 rounded-xl border border-dashed border-input px-4 py-3 text-[13.5px] font-medium text-foreground hover:border-foreground/30 hover:bg-muted/30 cursor-pointer"
      >
        <Plus className="h-4 w-4 text-muted-foreground" />
        Add another system
        <span className="text-xs font-normal text-muted-foreground">Optional</span>
      </button>
    </div>
  );
}

/* ==================== STEP 3: BASELINE ==================== */

export function WizardStepBaseline({
  profiles,
  suggestion,
  activeBaseId,
  setOverrideBase,
  chooseBaseOpen,
  setChooseBaseOpen,
  baseProfiles,
  combinePrivacy,
  setCombinePrivacy,
  overlayProfiles,
  selectedOverlays,
  setSelectedOverlays,
  overlayMenuOpen,
  setOverlayMenuOpen,
  tailoring,
  setTailoring,
  onOpenTailorModal,
  stack,
  baselineView,
  setBaselineView,
}: {
  profiles: RefProfile[];
  suggestion: { key: "LOW" | "MODERATE" | "HIGH"; profileId: string; label: string; why: string };
  activeBaseId: string;
  setOverrideBase: (v: string) => void;
  chooseBaseOpen: boolean;
  setChooseBaseOpen: React.Dispatch<React.SetStateAction<boolean>>;
  baseProfiles: RefProfile[];
  combinePrivacy: boolean;
  setCombinePrivacy: (v: boolean) => void;
  overlayProfiles: RefProfile[];
  selectedOverlays: string[];
  setSelectedOverlays: React.Dispatch<React.SetStateAction<string[]>>;
  overlayMenuOpen: boolean;
  setOverlayMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tailoring: TailoringDecision[];
  setTailoring: React.Dispatch<React.SetStateAction<TailoringDecision[]>>;
  onOpenTailorModal: () => void;
  stack: {
    layers: Array<{
      kind: string;
      id: string;
      name: string;
      tag: string;
      add: number;
      rem: number;
      total: number;
    }>;
    total: number;
    famCounts: Array<{ f: string; fname: string; base: number; add: number; rem: number; total: number }>;
  };
  baselineView: "grid" | "list";
  setBaselineView: (v: "grid" | "list") => void;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h3 className="text-[14px] font-semibold text-foreground">Catalog edition</h3>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-[13.5px]">
          <span className="font-semibold text-foreground">NIST SP 800-53 Rev 5 · 5.2.0</span>
          <span className="text-[12.5px] text-muted-foreground">
            Published workspace catalog edition
          </span>
        </div>
      </div>

      {/* Suggested Baseline Card */}
      <Card className="py-4 gap-0">
        <CardContent className="space-y-3 px-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4.5 w-4.5 shrink-0 text-muted-foreground" />
              <div>
                <div className="text-[14px] font-semibold text-foreground">
                  Suggested: {suggestion.label} baseline ·{" "}
                  {profiles.find((p) => p.id === suggestion.profileId)?.control_count ?? 370}{" "}
                  controls
                </div>
                <div className="text-[12.5px] text-muted-foreground">
                  Because {suggestion.why} in step 3, Systems.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeBaseId === suggestion.profileId ? (
                <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-success">
                  <Check className="h-3.5 w-3.5" />
                  Using the suggestion
                </span>
              ) : (
                <Button type="button" variant="outline" size="xs" onClick={() => setOverrideBase("")}>
                  Use suggestion
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setChooseBaseOpen((o) => !o)}
              >
                {chooseBaseOpen ? "Done choosing" : "Choose another"}
              </Button>
            </div>
          </div>

          {chooseBaseOpen && (
            <div className="space-y-3 border-t border-border pt-3">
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
                            ? "border-foreground/35 bg-muted/40 ring-1 ring-foreground/20"
                            : "border-border hover:border-foreground/25"
                        }`}
                      >
                        <span
                          className={`h-4 w-4 shrink-0 rounded-full ${
                            checked
                              ? "ring-[4.5px] ring-inset ring-primary"
                              : "ring-[1.5px] ring-inset ring-input"
                          }`}
                        />
                        <div>
                          <div className="text-[13.5px] font-semibold text-foreground">{label}</div>
                          <div className="num text-xs text-muted-foreground">
                            {bp.control_count} controls
                            {bp.id === suggestion.profileId ? " · suggested" : ""}
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>
              <label className="flex items-center gap-2 text-[13px] text-foreground cursor-pointer">
                <Checkbox
                  checked={combinePrivacy}
                  onCheckedChange={(v) => setCombinePrivacy(v === true)}
                />
                Combine with NIST 800-53 Privacy baseline (union of both)
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Overlays */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
            Overlays
            <Badge variant="secondary" className="num">
              {selectedOverlays.length}
            </Badge>
          </h3>
          <div className="relative">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setOverlayMenuOpen((o) => !o)}
            >
              <Plus className="h-3.5 w-3.5" />
              Add overlay
            </Button>
            {overlayMenuOpen && (
              <div className="absolute right-0 top-8 z-20 w-80 rounded-xl border border-border bg-popover p-1.5 shadow-lg">
                {overlayProfiles.filter((o) => !selectedOverlays.includes(o.id)).length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">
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
                        className="block w-full rounded-lg px-2.5 py-2 text-left text-xs hover:bg-accent cursor-pointer"
                      >
                        <div className="font-semibold text-foreground">{ov.name}</div>
                        <div className="text-[11.5px] text-muted-foreground">
                          {ov.control_count} controls
                        </div>
                      </button>
                    ))
                )}
              </div>
            )}
          </div>
        </div>
        <p className="text-[12.5px] text-muted-foreground">
          Published overlays stack on the baseline in order, up to six.
        </p>

        {selectedOverlays.length > 0 && (
          <ol className="divide-y divide-border rounded-xl border border-border bg-card">
            {selectedOverlays.map((oid, idx) => {
              const ov = overlayProfiles.find((o) => o.id === oid);
              const layer = stack.layers.find((l) => l.id === oid);
              return (
                <li key={oid} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="num text-xs font-semibold text-muted-foreground">{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground">{ov?.name || oid}</div>
                      <div className="text-xs text-muted-foreground">
                        {layer && (layer.add || layer.rem)
                          ? `+${layer.add} −${layer.rem} here`
                          : "No net control delta on this stack"}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={idx === 0}
                      onClick={() =>
                        setSelectedOverlays((prev) => {
                          const copy = [...prev];
                          [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                          return copy;
                        })
                      }
                      aria-label="Move overlay up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={idx === selectedOverlays.length - 1}
                      onClick={() =>
                        setSelectedOverlays((prev) => {
                          const copy = [...prev];
                          [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                          return copy;
                        })
                      }
                      aria-label="Move overlay down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                      onClick={() =>
                        setSelectedOverlays((prev) => prev.filter((x) => x !== oid))
                      }
                      aria-label="Remove overlay"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {!selectedOverlays.includes("cnssi-1253-classified") &&
          overlayProfiles.some((o) => o.id === "cnssi-1253-classified") && (
            <Alert className="flex flex-wrap items-center justify-between gap-2 bg-card py-2.5">
              <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                <Info className="h-4 w-4" />
                <span>
                  A national security system usually adds CNSSI 1253 Classified / National Security
                  Overlay.
                </span>
              </div>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() =>
                  setSelectedOverlays((prev) => [...prev, "cnssi-1253-classified"])
                }
              >
                Add it
              </Button>
            </Alert>
          )}
      </div>

      {/* Program Tailoring */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-foreground">Program tailoring</h3>
          <Button type="button" variant="outline" size="xs" onClick={onOpenTailorModal}>
            <Pencil className="h-3 w-3" />
            Tailor for this program
          </Button>
        </div>
        {tailoring.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">
            No program tailoring decisions: the baseline stands as the stack forms it.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {tailoring.map((t, idx) => (
              <li
                key={`${t.code}-${idx}`}
                className="flex items-start justify-between gap-3 px-4 py-2.5 text-[13px]"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="secondary"
                      className={
                        t.act === "add"
                          ? "bg-muted text-foreground"
                          : "bg-warning-soft text-warning"
                      }
                    >
                      {t.act === "add" ? "Adds" : "Removes"}
                    </Badge>
                    <span className="font-mono font-semibold text-foreground">{t.code}</span>
                  </div>
                  <p className="text-[12.5px] text-muted-foreground">{t.why}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                  onClick={() => setTailoring((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Remove tailoring ${t.code}`}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Stack Table */}
      <div className="space-y-2.5">
        <h3 className="text-[14px] font-semibold text-foreground">Stack</h3>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table className="text-[13px]">
            <TableHeader className="bg-[#fafafb]">
              <TableRow>
                <TableHead className="px-4">Layer</TableHead>
                <TableHead className="px-3 text-right">Added</TableHead>
                <TableHead className="px-3 text-right">Removed</TableHead>
                <TableHead className="px-4 text-right">Controls</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stack.layers.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="px-4 py-2.5">
                    <span className="font-medium text-foreground">{l.name}</span>{" "}
                    <Badge variant="secondary" className="ml-1.5 rounded text-[11px]">
                      {l.tag}
                    </Badge>
                  </TableCell>
                  <TableCell className="num px-3 py-2.5 text-right text-success">
                    {l.add ? `+${l.add}` : "—"}
                  </TableCell>
                  <TableCell className="num px-3 py-2.5 text-right text-warning">
                    {l.rem ? `−${l.rem}` : "—"}
                  </TableCell>
                  <TableCell className="num px-4 py-2.5 text-right font-semibold text-foreground">
                    {l.total}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="px-4 py-2.5 text-foreground">Resulting baseline</TableCell>
                <TableCell />
                <TableCell />
                <TableCell className="num px-4 py-2.5 text-right text-foreground">
                  {stack.total}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </div>

      {/* Resulting Baseline Families */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-foreground">
            Resulting baseline · {stack.total} controls
          </h3>
          <div className="inline-grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5 ring-1 ring-inset ring-border">
            {(["grid", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setBaselineView(v)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize cursor-pointer ${
                  baselineView === v ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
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
              <div key={fc.f} className="rounded-lg border border-border bg-card px-3 py-2">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="font-mono font-semibold text-foreground">{fc.f}</span>
                  <span className="num font-semibold text-foreground">{fc.total}</span>
                </div>
                <div className="truncate text-[11px] text-muted-foreground">{fc.fname}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table className="text-[12.5px]">
              <TableHeader className="bg-[#fafafb]">
                <TableRow>
                  <TableHead className="px-3.5">Family</TableHead>
                  <TableHead className="px-3 text-right">Controls</TableHead>
                  <TableHead className="px-3 text-right">Added</TableHead>
                  <TableHead className="px-3.5 text-right">Removed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stack.famCounts.map((fc) => (
                  <TableRow key={fc.f}>
                    <TableCell className="px-3.5 py-2">
                      <span className="mr-2 font-mono font-semibold text-foreground">{fc.f}</span>
                      <span className="text-muted-foreground">{fc.fname}</span>
                    </TableCell>
                    <TableCell className="num px-3 py-2 text-right font-semibold">
                      {fc.total}
                    </TableCell>
                    <TableCell className="num px-3 py-2 text-right text-success">
                      {fc.add ? `+${fc.add}` : "—"}
                    </TableCell>
                    <TableCell className="num px-3.5 py-2 text-right text-warning">
                      {fc.rem ? `−${fc.rem}` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== STEP 4: TEAM ==================== */

export function WizardStepTeam({
  roles,
  setRoles,
  roleHolder,
  primarySystem,
  peopleOptions,
  onOpenInvite,
}: {
  roles: {
    ao: string;
    issm: string;
    isso: string;
    owner: string;
    lead: string;
    assessors: string[];
  };
  setRoles: React.Dispatch<
    React.SetStateAction<{
      ao: string;
      issm: string;
      isso: string;
      owner: string;
      lead: string;
      assessors: string[];
    }>
  >;
  roleHolder: (k: "ao" | "issm" | "isso" | "owner" | "lead") => string;
  primarySystem?: WizardSystem;
  peopleOptions: SelectOption[];
  onOpenInvite: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {WIZARD_ROLES.map((r) => (
          <div
            key={r.key}
            className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_240px] sm:items-center"
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-[13.5px] font-medium text-foreground">
                {r.label}
                {!r.required && (
                  <span className="text-[11.5px] font-normal text-muted-foreground">Optional</span>
                )}
              </div>
              <div className="text-[12.5px] text-muted-foreground">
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
                        <Badge key={nm} variant="secondary" className="gap-1">
                          {nm}
                          <button
                            type="button"
                            onClick={() =>
                              setRoles((prev) => ({
                                ...prev,
                                assessors: prev.assessors.filter((x) => x !== nm),
                              }))
                            }
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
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
                    options={peopleOptions.filter((o) => !roles.assessors.includes(o.value))}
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
        <Button type="button" variant="outline" size="sm" onClick={onOpenInvite}>
          <Mail className="h-3.5 w-3.5 text-muted-foreground" />
          Invite by email
        </Button>
        <span className="text-[12.5px] text-muted-foreground">
          For someone not yet in the workspace
        </span>
      </div>
    </div>
  );
}

/* ==================== STEP 5: REVIEW ==================== */

export function WizardStepReview({
  startMode,
  activeProduct,
  activeConfigTuple,
  importedMeta,
  stats,
  name,
  code,
  bl,
  sponsor,
  startOn,
  targetOn,
  systems,
  activeHostObj,
  stack,
  combinePrivacy,
  selectedOverlays,
  overlayProfiles,
  tailoring,
  roleHolder,
  rolesFilledCount,
  assessorsCount,
  setStep,
}: {
  startMode: StartMode;
  activeProduct: ProductCatalogEntry | null;
  activeConfigTuple: [string, string];
  importedMeta: ImportedFileMeta | null;
  stats: { totalEls: number; pins: number; modified: number; removed: number; own: number; seededIn: number; seededOut: number };
  name: string;
  code: string;
  bl: "AD" | "MS";
  sponsor: string;
  startOn: string;
  targetOn: string;
  systems: WizardSystem[];
  activeHostObj: WizardHostOption;
  stack: { layers: Array<{ name: string }>; total: number };
  combinePrivacy: boolean;
  selectedOverlays: string[];
  overlayProfiles: RefProfile[];
  tailoring: TailoringDecision[];
  roleHolder: (k: "ao" | "issm" | "isso" | "owner" | "lead") => string;
  rolesFilledCount: number;
  assessorsCount: number;
  setStep: (s: number) => void;
}) {
  const cards = [
    {
      stepIdx: 0,
      title: "Start",
      lines: [
        startMode === "product" && activeProduct
          ? `From a product: ${activeProduct.product.name} version ${activeProduct.version}`
          : startMode === "itcsc"
            ? `From an ITCSC: ${importedMeta?.name || "uploaded"}`
            : startMode === "copy"
              ? "Copy of an existing program's setup"
              : startMode === "import"
                ? `Import of ${importedMeta?.name || "SSP"}`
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
          ? `Carried by ${activeHostObj.name}${activeHostObj.inheritedCount ? ` · ${activeHostObj.inheritedCount} controls inherited by default` : ""}`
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
        `${rolesFilledCount} of 6 roles filled${assessorsCount ? ` · ${assessorsCount} assessors` : " · no assessors yet"}`,
      ],
    },
  ];

  return (
    <div className="space-y-4">
      {cards.map((card) => (
        <Card key={card.title} className="py-4 gap-0">
          <CardContent className="space-y-2 px-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-foreground">{card.title}</h3>
              <Button type="button" variant="outline" size="xs" onClick={() => setStep(card.stepIdx)}>
                Edit
              </Button>
            </div>
            <ul className="space-y-1 text-[13px] text-muted-foreground">
              {card.lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}

      <Card className="bg-card py-4 gap-0">
        <CardContent className="space-y-2.5 px-4">
          <h3 className="text-[14px] font-semibold text-foreground">What creating writes</h3>
          <ul className="space-y-1.5 text-[13px] text-foreground">
            {[
              `The program ${code.toUpperCase()} and its ${rolesFilledCount} RMF roles`,
              `The program profile: ${stack.total} controls (${selectedOverlays.length} ${selectedOverlays.length === 1 ? "overlay" : "overlays"}, ${tailoring.length} tailoring ${tailoring.length === 1 ? "decision" : "decisions"})`,
              `${systems.length} ${systems.length === 1 ? "system" : "systems"} and ${stats.totalEls} elements with ${stats.pins} library pins`,
              `A draft SSP with ${stack.total * systems.length} planned control implementations`,
              `${stats.seededIn} library claims seeded where the control is in the baseline${stats.seededOut ? ` (${stats.seededOut} outside baseline omitted)` : ""}`,
            ].map((w, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            One atomic transaction writes all of it, or none of it.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
