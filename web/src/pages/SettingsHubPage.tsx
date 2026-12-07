import React, { useEffect, useState } from "react";
import { AlertCircle, Eye, Mail, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type {
  CommonProviderRecord,
  DeadlinesConfig,
  EnclaveRecord,
  NotificationsConfig,
  ReviewQueueItem,
} from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import {
  EditableNumber,
  EditableSelect,
  EditableSwitch,
  EditableText,
} from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

type SettingsTab = "deadlines" | "notifications" | "enclaves" | "providers";

export function SettingsHubPage({ initialTab = "deadlines" }: { initialTab?: SettingsTab }) {
  const { revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [deadlines, setDeadlines] = useState<DeadlinesConfig>({
    critical_days: 15,
    high_days: 30,
    moderate_days: 90,
    low_days: 180,
    evidence_renewal_days: 365,
    ato_lead_days: 120,
  });
  const [notifs, setNotifs] = useState<NotificationsConfig>({
    digest_frequency: "Daily morning brief",
    review_alerts: true,
    sla_warnings: true,
    sia_alerts: true,
    ai_approval_alerts: true,
    channel_email: "assurance-ops@equinox.mil",
  });
  const [enclaves, setEnclaves] = useState<EnclaveRecord[]>([]);
  const [providers, setProviders] = useState<CommonProviderRecord[]>([]);

  // Digest preview dialog
  const [digestOpen, setDigestOpen] = useState(false);
  const [digestQueue, setDigestQueue] = useState<ReviewQueueItem[]>([]);
  const [digestLoading, setDigestLoading] = useState(false);

  // Enclave create/edit/delete state
  const [encOpen, setEncOpen] = useState(false);
  const [editingEnc, setEditingEnc] = useState<EnclaveRecord | null>(null);
  const [encCode, setEncCode] = useState("");
  const [encName, setEncName] = useState("");
  const [encClass, setEncClass] = useState("CUI");
  const [encBanner, setEncBanner] = useState("CUI // SP-CTI");
  const [encIl, setEncIl] = useState("IL5");
  const [encHost, setEncHost] = useState("Mission Compute");
  const [encStatus, setEncStatus] = useState("Active");
  const [deleteEncTarget, setDeleteEncTarget] = useState<EnclaveRecord | null>(null);
  const [deletingEnc, setDeletingEnc] = useState(false);

  // Provider create/edit/delete state
  const [prvOpen, setPrvOpen] = useState(false);
  const [editingPrv, setEditingPrv] = useState<CommonProviderRecord | null>(null);
  const [prvCode, setPrvCode] = useState("");
  const [prvName, setPrvName] = useState("");
  const [prvType, setPrvType] = useState("Host Enclave");
  const [prvCtls, setPrvCtls] = useState("PE-3, PE-6, SC-7(5)");
  const [prvExpires, setPrvExpires] = useState("2028-06-30");
  const [prvStatus, setPrvStatus] = useState("Authorized");
  const [prvNotes, setPrvNotes] = useState("");
  const [deletePrvTarget, setDeletePrvTarget] = useState<CommonProviderRecord | null>(null);
  const [deletingPrv, setDeletingPrv] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.getDeadlines(),
      api.getNotifications(),
      api.listEnclaves(),
      api.listProviders(),
    ])
      .then(([d, n, e, p]) => {
        if (cancelled) return;
        setDeadlines(d);
        setNotifs(n);
        setEnclaves(e);
        setProviders(p);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load workspace settings";
          setError(msg);
          toast(msg, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision, toast]);

  const switchTab = (next: SettingsTab) => {
    setTab(next);
    navigate(`/settings/${next}`);
  };

  const openDigestPreview = async () => {
    setDigestOpen(true);
    setDigestLoading(true);
    try {
      setDigestQueue(await api.listReviewQueue());
    } catch {
      setDigestQueue([]);
    } finally {
      setDigestLoading(false);
    }
  };

  const updateDeadlinesPatch = async (
    patch: Partial<DeadlinesConfig>,
    msg = "SLA cadence updated",
  ) => {
    const next = { ...deadlines, ...patch };
    setDeadlines(next);
    try {
      await api.putDeadlines(next);
      bump();
      toast(msg);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const updateNotificationsPatch = async (
    patch: Partial<NotificationsConfig>,
    msg = "Notification rule updated",
  ) => {
    const next = { ...notifs, ...patch };
    setNotifs(next);
    try {
      await api.putNotifications(next);
      bump();
      toast(msg);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const openCreateEnclave = () => {
    setEditingEnc(null);
    setEncCode("");
    setEncName("");
    setEncClass("CUI");
    setEncBanner("CUI // SP-CTI");
    setEncIl("IL5");
    setEncHost("Mission Compute");
    setEncStatus("Active");
    setEncOpen(true);
  };

  const openEditEnclave = (enc: EnclaveRecord) => {
    setEditingEnc(enc);
    setEncCode(enc.code);
    setEncName(enc.name);
    setEncClass(enc.classification);
    setEncBanner(enc.marking_banner);
    setEncIl(enc.impact_level);
    setEncHost(enc.host_env);
    setEncStatus(enc.status);
    setEncOpen(true);
  };

  const submitEnclave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingEnc) {
        const updated = await api.updateEnclave(editingEnc.id, {
          name: encName.trim(),
          classification: encClass,
          marking_banner: encBanner,
          impact_level: encIl,
          host_env: encHost,
          status: encStatus,
        });
        toast(`Updated enclave ${updated.code}`);
      } else {
        const created = await api.createEnclave({
          code: encCode,
          name: encName,
          classification: encClass,
          marking_banner: encBanner,
          impact_level: encIl,
          host_env: encHost,
        });
        toast(`Created enclave ${created.code}`);
      }
      setEncOpen(false);
      setEditingEnc(null);
      setEncCode("");
      setEncName("");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const confirmDeleteEnclave = async () => {
    if (!deleteEncTarget) return;
    setDeletingEnc(true);
    try {
      await api.deleteEnclave(deleteEncTarget.id);
      toast(`Deleted enclave ${deleteEncTarget.code}`);
      setDeleteEncTarget(null);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to delete enclave", "error");
    } finally {
      setDeletingEnc(false);
    }
  };

  const openCreateProvider = () => {
    setEditingPrv(null);
    setPrvCode("");
    setPrvName("");
    setPrvType("Host Enclave");
    setPrvCtls("PE-3, PE-6, SC-7(5)");
    setPrvExpires("2028-06-30");
    setPrvStatus("Authorized");
    setPrvNotes("");
    setPrvOpen(true);
  };

  const openEditProvider = (prv: CommonProviderRecord) => {
    setEditingPrv(prv);
    setPrvCode(prv.code);
    setPrvName(prv.name);
    setPrvType(prv.provider_type);
    setPrvCtls(prv.inherited_controls.join(", "));
    setPrvExpires(prv.ato_expires);
    setPrvStatus(prv.status);
    setPrvNotes(prv.notes);
    setPrvOpen(true);
  };

  const submitProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ctls = prvCtls
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (editingPrv) {
        const updated = await api.updateProvider(editingPrv.id, {
          name: prvName.trim(),
          provider_type: prvType,
          inherited_controls: ctls,
          ato_expires: prvExpires,
          status: prvStatus,
          notes: prvNotes,
        });
        toast(`Updated common provider ${updated.code}`);
      } else {
        const created = await api.createProvider({
          code: prvCode,
          name: prvName,
          provider_type: prvType,
          inherited_controls: ctls,
          ato_expires: prvExpires,
          notes: prvNotes,
        });
        toast(`Registered common provider ${created.code}`);
      }
      setPrvOpen(false);
      setEditingPrv(null);
      setPrvCode("");
      setPrvName("");
      setPrvNotes("");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const confirmDeleteProvider = async () => {
    if (!deletePrvTarget) return;
    setDeletingPrv(true);
    try {
      await api.deleteProvider(deletePrvTarget.id);
      toast(`Deleted provider ${deletePrvTarget.code}`);
      setDeletePrvTarget(null);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to delete provider", "error");
    } finally {
      setDeletingPrv(false);
    }
  };

  const encCols: ColumnDef<EnclaveRecord>[] = [
    {
      key: "name",
      header: "Enclave",
      sortValue: (e) => e.name,
      render: (e) => <span className="font-semibold text-foreground">{e.name}</span>,
    },
    {
      key: "host",
      header: "Host",
      nowrap: true,
      sortValue: (e) => e.host_env,
      render: (e) => <span className="text-xs text-muted-foreground">{e.host_env}</span>,
    },
    {
      key: "il",
      header: "Impact Level",
      nowrap: true,
      sortValue: (e) => e.impact_level,
      render: (e) => <StatusBadge label={e.impact_level} />,
    },
    {
      key: "banner",
      header: "Marking banner",
      nowrap: true,
      render: (e) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-warning">
          {e.marking_banner}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (e) => e.status,
      render: (e) => <StatusBadge label={e.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      nowrap: true,
      hideable: false,
      render: (e) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${e.name}`}
          items={[
            {
              label: "Edit enclave",
              icon: <Pencil className="h-3.5 w-3.5" />,
              onClick: () => openEditEnclave(e),
            },
            {
              label: "Delete enclave",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeleteEncTarget(e),
            },
          ]}
        />
      ),
    },
  ];

  const prvCols: ColumnDef<CommonProviderRecord>[] = [
    {
      key: "name",
      header: "Common Control Provider",
      sortValue: (p) => p.name,
      render: (p) => <span className="font-semibold text-foreground">{p.name}</span>,
    },
    {
      key: "type",
      header: "Provider type",
      nowrap: true,
      sortValue: (p) => p.provider_type,
      render: (p) => <span className="text-xs text-muted-foreground">{p.provider_type}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (p) => p.owner,
      render: (p) => <span className="text-xs text-foreground">{p.owner}</span>,
    },
    {
      key: "ctls",
      header: "Inherited controls",
      render: (p) => (
        <span className="font-mono text-xs text-muted-foreground">
          {p.inherited_controls.join(", ") || "—"}
        </span>
      ),
    },
    {
      key: "exp",
      header: "ATO expires",
      nowrap: true,
      sortValue: (p) => p.ato_expires,
      render: (p) => <span className="num whitespace-nowrap text-xs text-muted-foreground">{p.ato_expires}</span>,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge label={p.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      nowrap: true,
      hideable: false,
      render: (p) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${p.name}`}
          items={[
            {
              label: "Edit provider",
              icon: <Pencil className="h-3.5 w-3.5" />,
              onClick: () => openEditProvider(p),
            },
            {
              label: "Delete provider",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeletePrvTarget(p),
            },
          ]}
        />
      ),
    },
  ];

  const enabledAlertRules = [
    notifs.review_alerts && "Review queue arrivals",
    notifs.sla_warnings && "7-day Critical / High POA&M SLA warnings",
    notifs.sia_alerts && "Security Impact Analysis (SIA) deltas",
    notifs.ai_approval_alerts && "AI agent SSP / control proposals",
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Workspace settings</h1>
        {tab === "enclaves" && (
          <Button size="sm" onClick={openCreateEnclave}>
            <Plus className="h-3.5 w-3.5" />
            Add enclave
          </Button>
        )}
        {tab === "providers" && (
          <Button size="sm" onClick={openCreateProvider}>
            <Plus className="h-3.5 w-3.5" />
            Add provider
          </Button>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load workspace settings</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <LineTabs
        ariaLabel="Settings views"
        tabs={[
          { id: "deadlines" as SettingsTab, label: "Deadlines & SLAs" },
          { id: "notifications" as SettingsTab, label: "Notifications" },
          { id: "enclaves" as SettingsTab, label: "Enclaves", count: enclaves.length },
          { id: "providers" as SettingsTab, label: "Providers", count: providers.length },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {loading && enclaves.length === 0 && providers.length === 0 ? (
        <Card className="max-w-3xl py-6">
          <CardContent className="space-y-4">
            <Skeleton className="h-5 w-48" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {tab === "deadlines" && (
            <Card className="max-w-3xl gap-5 py-6">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="text-sm">SLA &amp; renewal windows</CardTitle>
                <CardDescription className="text-xs">
                  Click any value to edit · Saves immediately
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Critical / CAT I SLA
                  </div>
                  <EditableNumber
                    min={1}
                    value={deadlines.critical_days}
                    suffix="days"
                    ariaLabel="Critical SLA days"
                    onSave={(v) => updateDeadlinesPatch({ critical_days: v })}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    High Finding SLA
                  </div>
                  <EditableNumber
                    min={1}
                    value={deadlines.high_days}
                    suffix="days"
                    ariaLabel="High SLA days"
                    onSave={(v) => updateDeadlinesPatch({ high_days: v })}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Moderate / CAT II SLA
                  </div>
                  <EditableNumber
                    min={1}
                    value={deadlines.moderate_days}
                    suffix="days"
                    ariaLabel="Moderate SLA days"
                    onSave={(v) => updateDeadlinesPatch({ moderate_days: v })}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Low / CAT III SLA
                  </div>
                  <EditableNumber
                    min={1}
                    value={deadlines.low_days}
                    suffix="days"
                    ariaLabel="Low SLA days"
                    onSave={(v) => updateDeadlinesPatch({ low_days: v })}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Evidence renewal cadence
                  </div>
                  <EditableNumber
                    min={30}
                    value={deadlines.evidence_renewal_days}
                    suffix="days"
                    ariaLabel="Evidence renewal days"
                    onSave={(v) => updateDeadlinesPatch({ evidence_renewal_days: v })}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    ATO renewal lead notice
                  </div>
                  <EditableNumber
                    min={15}
                    value={deadlines.ato_lead_days}
                    suffix="days"
                    ariaLabel="ATO lead notice days"
                    onSave={(v) => updateDeadlinesPatch({ ato_lead_days: v })}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "notifications" && (
            <Card className="max-w-3xl gap-5 py-6">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <CardTitle className="text-sm">Alert &amp; digest routing</CardTitle>
                  <CardDescription className="text-xs">
                    Changes save automatically on click or blur
                  </CardDescription>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => void openDigestPreview()}>
                  <Eye className="h-3.5 w-3.5" />
                  Preview digest
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-medium text-muted-foreground">Digest cadence</div>
                    <EditableSelect
                      ariaLabel="Digest cadence"
                      value={notifs.digest_frequency}
                      onSave={(v) => updateNotificationsPatch({ digest_frequency: v })}
                      options={[
                        "Real-time alerts",
                        "Daily morning brief",
                        "Weekly Monday rollup",
                      ].map((v) => ({ value: v, label: v }))}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-medium text-muted-foreground">
                      Distribution mailbox
                    </div>
                    <EditableText
                      value={notifs.channel_email}
                      ariaLabel="Distribution mailbox"
                      onSave={(v) => updateNotificationsPatch({ channel_email: v })}
                    />
                  </div>
                </div>
                <div className="divide-y divide-border pt-1">
                  {[
                    {
                      key: "review_alerts" as const,
                      label: "Notify when evidence or gate reviews enter queue",
                    },
                    {
                      key: "sla_warnings" as const,
                      label: "Alert 7 days before Critical / High POA&M SLA expiration",
                    },
                    {
                      key: "sia_alerts" as const,
                      label: "Alert ISSM on new Security Impact Analysis (SIA) deltas",
                    },
                    {
                      key: "ai_approval_alerts" as const,
                      label: "Alert owners when AI agents draft new SSP/control proposals",
                    },
                  ].map((row) => (
                    <div key={row.key} className="flex items-center justify-between gap-4 py-2.5">
                      <span className="text-sm text-foreground">{row.label}</span>
                      <EditableSwitch
                        checked={notifs[row.key]}
                        ariaLabel={row.label}
                        onSave={(checked) => updateNotificationsPatch({ [row.key]: checked })}
                      />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "enclaves" && (
            <DataTable
              rows={enclaves}
              loading={loading}
              columns={encCols}
              rowKey={(e) => e.id}
              searchText={(e) => `${e.code} ${e.name} ${e.marking_banner}`}
              emptyTitle="No enclaves configured"
            />
          )}

          {tab === "providers" && (
            <DataTable
              rows={providers}
              loading={loading}
              columns={prvCols}
              rowKey={(p) => p.id}
              searchText={(p) => `${p.code} ${p.name} ${p.provider_type}`}
              emptyTitle="No common providers"
            />
          )}
        </>
      )}

      <Dialog
        open={digestOpen}
        onClose={() => setDigestOpen(false)}
        title="Notification digest preview"
        subtitle={`${notifs.digest_frequency} · ${notifs.channel_email}`}
        wide
        footer={
          <Button type="button" size="sm" onClick={() => setDigestOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3.5 py-2.5">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <Mail className="h-4 w-4 text-primary" />
              <span>To: {notifs.channel_email}</span>
            </div>
            <Badge variant="secondary">{notifs.digest_frequency}</Badge>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-foreground">Active alert triggers</div>
            {enabledAlertRules.length === 0 ? (
              <p className="text-muted-foreground">All alert channels are currently disabled.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {enabledAlertRules.map((rule) => (
                  <Badge key={rule} variant="outline">
                    {rule}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <Separator />

          <div className="space-y-2">
            <div className="font-semibold text-foreground">SLA policy thresholds included</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-md border border-border bg-card p-2">
                <div className="text-muted-foreground">Critical / CAT I</div>
                <div className="num font-semibold text-foreground">{deadlines.critical_days} days</div>
              </div>
              <div className="rounded-md border border-border bg-card p-2">
                <div className="text-muted-foreground">High finding</div>
                <div className="num font-semibold text-foreground">{deadlines.high_days} days</div>
              </div>
              <div className="rounded-md border border-border bg-card p-2">
                <div className="text-muted-foreground">Evidence renewal</div>
                <div className="num font-semibold text-foreground">
                  {deadlines.evidence_renewal_days} days
                </div>
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">Pending review queue items</span>
              <Badge variant="secondary" className="num">
                {digestLoading ? "…" : digestQueue.length}
              </Badge>
            </div>
            {digestLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : digestQueue.length === 0 ? (
              <p className="text-muted-foreground">
                No pending items awaiting review across active programs.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {digestQueue.slice(0, 5).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">{item.title}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {item.program_code} · {item.kind} · Owner {item.owner || "Unassigned"}
                      </div>
                    </div>
                    <StatusBadge label={item.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Dialog>

      <Dialog
        open={encOpen}
        onClose={() => {
          setEncOpen(false);
          setEditingEnc(null);
        }}
        title={editingEnc ? `Edit enclave · ${editingEnc.code}` : "Add classification enclave"}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setEncOpen(false);
                setEditingEnc(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" form="enc-form">
              {editingEnc ? "Save changes" : "Create enclave"}
            </Button>
          </>
        }
      >
        <form id="enc-form" onSubmit={submitEnclave} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="enc-code" className="text-xs">Code</Label>
              <Input
                id="enc-code"
                type="text"
                required
                disabled={Boolean(editingEnc)}
                value={encCode}
                onChange={(e) => setEncCode(e.target.value)}
                placeholder="ENC-RANGE-IL5"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Impact level</Label>
              <Select
                value={encIl}
                onChange={setEncIl}
                options={["IL2", "IL4", "IL5", "IL6"].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="enc-name" className="text-xs">Name</Label>
            <Input
              id="enc-name"
              type="text"
              required
              value={encName}
              onChange={(e) => setEncName(e.target.value)}
              placeholder="Flight Test Telemetry Enclave"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Classification</Label>
              <Select
                value={encClass}
                onChange={setEncClass}
                options={["CUI", "CUI / Mission Critical", "SECRET"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="enc-banner" className="text-xs">Marking banner</Label>
              <Input
                id="enc-banner"
                type="text"
                value={encBanner}
                onChange={(e) => setEncBanner(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="enc-host" className="text-xs">Host environment</Label>
              <Input
                id="enc-host"
                type="text"
                value={encHost}
                onChange={(e) => setEncHost(e.target.value)}
              />
            </div>
            {editingEnc && (
              <div className="space-y-1.5">
                <Label className="text-xs">Status</Label>
                <Select
                  value={encStatus}
                  onChange={setEncStatus}
                  options={["Active", "Inactive", "Retired"].map((v) => ({
                    value: v,
                    label: v,
                  }))}
                />
              </div>
            )}
          </div>
        </form>
      </Dialog>

      <Dialog
        open={prvOpen}
        onClose={() => {
          setPrvOpen(false);
          setEditingPrv(null);
        }}
        title={
          editingPrv
            ? `Edit common provider · ${editingPrv.code}`
            : "Register common control provider"
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPrvOpen(false);
                setEditingPrv(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" form="prv-form">
              {editingPrv ? "Save changes" : "Register provider"}
            </Button>
          </>
        }
      >
        <form id="prv-form" onSubmit={submitProvider} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prv-code" className="text-xs">Code</Label>
              <Input
                id="prv-code"
                type="text"
                required
                disabled={Boolean(editingPrv)}
                value={prvCode}
                onChange={(e) => setPrvCode(e.target.value)}
                placeholder="PRV-CLOUDONE"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select
                value={prvType}
                onChange={setPrvType}
                options={["Host Enclave", "Shared Identity", "CSSP / Monitoring", "Platform Cloud"].map(
                  (v) => ({ value: v, label: v }),
                )}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prv-name" className="text-xs">Provider name</Label>
            <Input
              id="prv-name"
              type="text"
              required
              value={prvName}
              onChange={(e) => setPrvName(e.target.value)}
              placeholder="CloudOne IL5 Managed Landing Zone"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prv-ctls" className="text-xs">
              Inherited controls (comma-separated)
            </Label>
            <Input
              id="prv-ctls"
              type="text"
              value={prvCtls}
              onChange={(e) => setPrvCtls(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">ATO expiration date</Label>
              <DatePicker
                value={prvExpires}
                onChange={setPrvExpires}
                ariaLabel="Provider ATO expiration"
              />
            </div>
            {editingPrv && (
              <div className="space-y-1.5">
                <Label className="text-xs">Status</Label>
                <Select
                  value={prvStatus}
                  onChange={setPrvStatus}
                  options={["Authorized", "In Assessment", "Expired", "Suspended"].map((v) => ({
                    value: v,
                    label: v,
                  }))}
                />
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prv-notes" className="text-xs">Notes</Label>
            <Textarea
              id="prv-notes"
              rows={2}
              value={prvNotes}
              onChange={(e) => setPrvNotes(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteEncTarget)}
        title="Delete enclave?"
        message={
          deleteEncTarget
            ? `Remove enclave "${deleteEncTarget.name}" (${deleteEncTarget.code}) from workspace configuration?`
            : ""
        }
        confirmLabel="Delete enclave"
        tone="danger"
        busy={deletingEnc}
        onConfirm={() => void confirmDeleteEnclave()}
        onCancel={() => setDeleteEncTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deletePrvTarget)}
        title="Delete common provider?"
        message={
          deletePrvTarget
            ? `Remove common control provider "${deletePrvTarget.name}" (${deletePrvTarget.code}) from workspace configuration?`
            : ""
        }
        confirmLabel="Delete provider"
        tone="danger"
        busy={deletingPrv}
        onConfirm={() => void confirmDeleteProvider()}
        onCancel={() => setDeletePrvTarget(null)}
      />
    </div>
  );
}
