import { useState } from "react";
import { Dialog } from "@/components/primitives/Dialog";
import { Select } from "@/components/primitives/Select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ComponentRecord } from "@/types";
import { INFO_TYPES, LEVELS, type TailoringDecision, uid, type WizardSystem } from "./wizardTypes";

interface WizardModalsProps {
  leaveOpen: boolean;
  setLeaveOpen: (v: boolean) => void;
  onLeaveConfirm: () => void;

  infoModalSysIdx: number | null;
  setInfoModalSysIdx: (v: number | null) => void;
  infoDraft: string[];
  setInfoDraft: React.Dispatch<React.SetStateAction<string[]>>;

  addElSysIdx: number | null;
  setAddElSysIdx: (v: number | null) => void;
  newElCode: string;
  setNewElCode: (v: string) => void;
  newElName: string;
  setNewElName: (v: string) => void;
  newElKind: string;
  setNewElKind: (v: string) => void;
  newElParent: string;

  libModalSysIdx: number | null;
  setLibModalSysIdx: (v: number | null) => void;
  libSearch: string;
  setLibSearch: (v: string) => void;
  components: ComponentRecord[];

  modifyTarget: { sysIdx: number; elKey: string } | null;
  setModifyTarget: (v: { sysIdx: number; elKey: string } | null) => void;
  modKinds: string[];
  setModKinds: React.Dispatch<React.SetStateAction<string[]>>;
  modWhy: string;
  setModWhy: (v: string) => void;

  removeTarget: { sysIdx: number; elKey: string } | null;
  setRemoveTarget: (v: { sysIdx: number; elKey: string } | null) => void;
  remWhy: string;
  setRemWhy: (v: string) => void;

  tailorOpen: boolean;
  setTailorOpen: (v: boolean) => void;
  tailorCode: string;
  setTailorCode: (v: string) => void;
  tailorAct: "add" | "remove";
  setTailorAct: (v: "add" | "remove") => void;
  tailorWhy: string;
  setTailorWhy: (v: string) => void;
  setTailoring: React.Dispatch<React.SetStateAction<TailoringDecision[]>>;

  inviteOpen: boolean;
  setInviteOpen: (v: boolean) => void;
  inviteName: string;
  setInviteName: (v: string) => void;
  inviteEmail: string;
  setInviteEmail: (v: string) => void;
  onInviteSubmit: (name: string, email: string) => Promise<void>;

  setSystems: React.Dispatch<React.SetStateAction<WizardSystem[]>>;
  toast: (msg: string, tone?: "success" | "error" | "info") => void;
}

export function WizardModals({
  leaveOpen,
  setLeaveOpen,
  onLeaveConfirm,
  infoModalSysIdx,
  setInfoModalSysIdx,
  infoDraft,
  setInfoDraft,
  addElSysIdx,
  setAddElSysIdx,
  newElCode,
  setNewElCode,
  newElName,
  setNewElName,
  newElKind,
  setNewElKind,
  newElParent,
  libModalSysIdx,
  setLibModalSysIdx,
  libSearch,
  setLibSearch,
  components,
  modifyTarget,
  setModifyTarget,
  modKinds,
  setModKinds,
  modWhy,
  setModWhy,
  removeTarget,
  setRemoveTarget,
  remWhy,
  setRemWhy,
  tailorOpen,
  setTailorOpen,
  tailorCode,
  setTailorCode,
  tailorAct,
  setTailorAct,
  tailorWhy,
  setTailorWhy,
  setTailoring,
  inviteOpen,
  setInviteOpen,
  inviteName,
  setInviteName,
  inviteEmail,
  setInviteEmail,
  onInviteSubmit,
  setSystems,
  toast,
}: WizardModalsProps) {
  const [inviting, setInviting] = useState(false);

  return (
    <>
      {/* Leave confirmation */}
      <Dialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave program creation?"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setLeaveOpen(false)}>
              Keep editing
            </Button>
            <Button type="button" size="sm" onClick={onLeaveConfirm}>
              Leave wizard
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-muted-foreground">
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setInfoModalSysIdx(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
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
            >
              Use {infoDraft.length} {infoDraft.length === 1 ? "type" : "types"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-muted-foreground">
            SP 800-60 information types processed or stored by this system. Each carries provisional
            C/I/A levels.
          </p>
          <div className="max-h-[340px] space-y-1.5 overflow-y-auto">
            {INFO_TYPES.map((t) => {
              const on = infoDraft.includes(t.id);
              return (
                <label
                  key={t.id}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-[13px] cursor-pointer ${
                    on
                      ? "border-foreground/30 bg-muted/50"
                      : "border-border hover:border-foreground/20"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Checkbox
                      checked={on}
                      onCheckedChange={() =>
                        setInfoDraft((prev) =>
                          prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id],
                        )
                      }
                    />
                    <span className="font-medium text-foreground">{t.label}</span>
                  </span>
                  <span className="font-mono text-[11.5px] text-muted-foreground">
                    C {LEVELS[t.cia[0]][0]} · I {LEVELS[t.cia[1]][0]} · A {LEVELS[t.cia[2]][0]}
                  </span>
                </label>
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddElSysIdx(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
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
            >
              Add element
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wiz-el-code" className="text-xs text-muted-foreground">
                Code
              </Label>
              <Input
                id="wiz-el-code"
                value={newElCode}
                onChange={(e) => setNewElCode(e.target.value.toUpperCase())}
                placeholder="CD-GW"
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Type</Label>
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
          <div className="space-y-1.5">
            <Label htmlFor="wiz-el-name" className="text-xs text-muted-foreground">
              Name
            </Label>
            <Input
              id="wiz-el-name"
              value={newElName}
              onChange={(e) => setNewElName(e.target.value)}
              placeholder="Customer Launcher Gateway"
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
          <Button type="button" variant="outline" size="sm" onClick={() => setLibModalSysIdx(null)}>
            Done
          </Button>
        }
      >
        <div className="space-y-3">
          <Input
            value={libSearch}
            onChange={(e) => setLibSearch(e.target.value)}
            placeholder="Search reusable components…"
          />
          <div className="max-h-[340px] divide-y divide-border overflow-y-auto rounded-xl border border-border">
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
                    <div className="font-semibold text-foreground">
                      {c.name}{" "}
                      <span className="ml-1 font-mono font-normal text-muted-foreground">
                        v{c.version}
                      </span>
                    </div>
                    <div className="truncate text-muted-foreground">
                      {c.code} · {c.kind} · {c.owner}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="xs"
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
                  >
                    Add
                  </Button>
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModifyTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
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
            >
              Mark as modified
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-muted-foreground">
            The controls behind this element become Modified here, and the program owes their delta
            assessment.
          </p>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-foreground">What changed</span>
            <div className="flex flex-wrap gap-2">
              {["Software", "Firmware", "Hardware", "Data"].map((k) => {
                const on = modKinds.includes(k);
                return (
                  <Button
                    key={k}
                    type="button"
                    size="xs"
                    variant={on ? "secondary" : "outline"}
                    className={
                      on ? "border-foreground/25 bg-muted font-semibold text-foreground" : "text-muted-foreground"
                    }
                    onClick={() =>
                      setModKinds((prev) =>
                        prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k],
                      )
                    }
                  >
                    {k}
                  </Button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wiz-mod-why" className="text-xs text-foreground">
              Why
            </Label>
            <Textarea
              id="wiz-mod-why"
              rows={3}
              value={modWhy}
              onChange={(e) => setModWhy(e.target.value)}
              placeholder="Describe the customer-specific modification…"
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRemoveTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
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
            >
              Remove from variant
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-muted-foreground">
            The product keeps this element; this variant excludes it and flags its controls as
            Changed here.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="wiz-rem-why" className="text-xs text-foreground">
              Reason
            </Label>
            <Textarea
              id="wiz-rem-why"
              rows={3}
              value={remWhy}
              onChange={(e) => setRemWhy(e.target.value)}
              placeholder="Why does this variant leave out this element?"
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
            <Button type="button" variant="outline" size="sm" onClick={() => setTailorOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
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
            >
              Add decision
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wiz-tailor-code" className="text-xs text-muted-foreground">
                Control code
              </Label>
              <Input
                id="wiz-tailor-code"
                value={tailorCode}
                onChange={(e) => setTailorCode(e.target.value.toUpperCase())}
                placeholder="SR-4 or PE-17"
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Decision</Label>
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
          <div className="space-y-1.5">
            <Label htmlFor="wiz-tailor-why" className="text-xs text-muted-foreground">
              Rationale
            </Label>
            <Textarea
              id="wiz-tailor-why"
              rows={3}
              value={tailorWhy}
              onChange={(e) => setTailorWhy(e.target.value)}
              placeholder="Customer requirement or operational justification…"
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
            <Button type="button" variant="outline" size="sm" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={inviting || !inviteName.trim()}
              onClick={async () => {
                if (!inviteName.trim()) return;
                setInviting(true);
                try {
                  await onInviteSubmit(inviteName.trim(), inviteEmail.trim());
                  setInviteOpen(false);
                } finally {
                  setInviting(false);
                }
              }}
            >
              {inviting ? "Inviting…" : "Send invite"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="wiz-invite-name" className="text-xs text-muted-foreground">
              Full name
            </Label>
            <Input
              id="wiz-invite-name"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Alex Mercer"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wiz-invite-email" className="text-xs text-muted-foreground">
              Email
            </Label>
            <Input
              id="wiz-invite-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="alex.mercer@defense.gov"
            />
          </div>
        </div>
      </Dialog>
    </>
  );
}
