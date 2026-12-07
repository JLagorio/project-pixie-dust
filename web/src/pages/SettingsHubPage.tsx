import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type {
  CommonProviderRecord,
  DeadlinesConfig,
  EnclaveRecord,
  NotificationsConfig,
} from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { EditableNumber, EditableSelect, EditableSwitch, EditableText } from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";

type SettingsTab = "deadlines" | "notifications" | "enclaves" | "providers";

export function SettingsHubPage({ initialTab = "deadlines" }: { initialTab?: SettingsTab }) {
  const { revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<SettingsTab>(initialTab);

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

  const [encOpen, setEncOpen] = useState(false);
  const [encCode, setEncCode] = useState("");
  const [encName, setEncName] = useState("");
  const [encClass, setEncClass] = useState("CUI");
  const [encBanner, setEncBanner] = useState("CUI // SP-CTI");
  const [encIl, setEncIl] = useState("IL5");
  const [encHost, setEncHost] = useState("Mission Compute");

  const [prvOpen, setPrvOpen] = useState(false);
  const [prvCode, setPrvCode] = useState("");
  const [prvName, setPrvName] = useState("");
  const [prvType, setPrvType] = useState("Host Enclave");
  const [prvCtls, setPrvCtls] = useState("PE-3, PE-6, SC-7(5)");
  const [prvExpires, setPrvExpires] = useState("2028-06-30");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.getDeadlines(),
      api.getNotifications(),
      api.listEnclaves(),
      api.listProviders(),
    ])
      .then(([d, n, e, p]) => {
        setDeadlines(d);
        setNotifs(n);
        setEnclaves(e);
        setProviders(p);
      })
      .catch(() => {});
  }, [revision]);

  const switchTab = (next: SettingsTab) => {
    setTab(next);
    navigate(`/settings/${next}`);
  };

  const updateDeadlinesPatch = async (patch: Partial<DeadlinesConfig>, msg = "SLA cadence updated") => {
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

  const updateNotificationsPatch = async (patch: Partial<NotificationsConfig>, msg = "Notification rule updated") => {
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

  const createEnclave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createEnclave({
        code: encCode,
        name: encName,
        classification: encClass,
        marking_banner: encBanner,
        impact_level: encIl,
        host_env: encHost,
      });
      setEncOpen(false);
      setEncCode("");
      setEncName("");
      bump();
      toast(`Created enclave ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const createProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ctls = prvCtls.split(",").map((s) => s.trim()).filter(Boolean);
      const created = await api.createProvider({
        code: prvCode,
        name: prvName,
        provider_type: prvType,
        inherited_controls: ctls,
        ato_expires: prvExpires,
      });
      setPrvOpen(false);
      setPrvCode("");
      setPrvName("");
      bump();
      toast(`Registered common provider ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const encCols: ColumnDef<EnclaveRecord>[] = [
    {
      key: "name",
      header: "Enclave",
      sortValue: (e) => e.name,
      render: (e) => <span className="font-semibold text-slate-900">{e.name}</span>,
    },
    {
      key: "host",
      header: "Host",
      nowrap: true,
      sortValue: (e) => e.host_env,
      render: (e) => <span className="text-xs text-slate-600">{e.host_env}</span>,
    },
    { key: "il", header: "Impact Level", nowrap: true, sortValue: (e) => e.impact_level, render: (e) => <StatusBadge label={e.impact_level} /> },
    {
      key: "banner",
      header: "Marking banner",
      nowrap: true,
      render: (e) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-amber-800">
          {e.marking_banner}
        </span>
      ),
    },
    { key: "status", header: "Status", nowrap: true, sortValue: (e) => e.status, render: (e) => <StatusBadge label={e.status} /> },
  ];

  const prvCols: ColumnDef<CommonProviderRecord>[] = [
    {
      key: "name",
      header: "Common Control Provider",
      sortValue: (p) => p.name,
      render: (p) => <span className="font-semibold text-slate-900">{p.name}</span>,
    },
    {
      key: "type",
      header: "Provider type",
      nowrap: true,
      sortValue: (p) => p.provider_type,
      render: (p) => <span className="text-xs text-slate-600">{p.provider_type}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (p) => p.owner,
      render: (p) => <span className="text-xs text-slate-700">{p.owner}</span>,
    },
    {
      key: "ctls",
      header: "Inherited controls",
      render: (p) => (
        <span className="font-mono text-xs text-slate-700">
          {p.inherited_controls.join(", ") || "—"}
        </span>
      ),
    },
    { key: "exp", header: "ATO expires", nowrap: true, sortValue: (p) => p.ato_expires, render: (p) => <span className="num whitespace-nowrap text-xs text-slate-700">{p.ato_expires}</span> },
    { key: "status", header: "Status", nowrap: true, sortValue: (p) => p.status, render: (p) => <StatusBadge label={p.status} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Workspace settings</h1>
        {tab === "enclaves" && (
          <button
            type="button"
            onClick={() => setEncOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add enclave
          </button>
        )}
        {tab === "providers" && (
          <button
            type="button"
            onClick={() => setPrvOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add provider
          </button>
        )}
      </div>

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

      {tab === "deadlines" && (
        <div className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">SLA &amp; renewal windows</h2>
            <p className="text-xs text-slate-500">Click any value to edit · Saves immediately</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Critical / CAT I SLA</div>
              <EditableNumber min={1} value={deadlines.critical_days} suffix="days" ariaLabel="Critical SLA days" onSave={(v) => updateDeadlinesPatch({ critical_days: v })} />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">High Finding SLA</div>
              <EditableNumber min={1} value={deadlines.high_days} suffix="days" ariaLabel="High SLA days" onSave={(v) => updateDeadlinesPatch({ high_days: v })} />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Moderate / CAT II SLA</div>
              <EditableNumber min={1} value={deadlines.moderate_days} suffix="days" ariaLabel="Moderate SLA days" onSave={(v) => updateDeadlinesPatch({ moderate_days: v })} />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Low / CAT III SLA</div>
              <EditableNumber min={1} value={deadlines.low_days} suffix="days" ariaLabel="Low SLA days" onSave={(v) => updateDeadlinesPatch({ low_days: v })} />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Evidence renewal cadence</div>
              <EditableNumber min={30} value={deadlines.evidence_renewal_days} suffix="days" ariaLabel="Evidence renewal days" onSave={(v) => updateDeadlinesPatch({ evidence_renewal_days: v })} />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">ATO renewal lead notice</div>
              <EditableNumber min={15} value={deadlines.ato_lead_days} suffix="days" ariaLabel="ATO lead notice days" onSave={(v) => updateDeadlinesPatch({ ato_lead_days: v })} />
            </div>
          </div>
        </div>
      )}

      {tab === "notifications" && (
        <div className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Alert &amp; digest routing</h2>
              <p className="text-xs text-slate-500">Changes save automatically on click or blur</p>
            </div>
            <button type="button" onClick={() => toast(`Dispatched test digest to ${notifs.channel_email}`)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
              Send test alert
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Digest cadence</div>
              <EditableSelect
                ariaLabel="Digest cadence"
                value={notifs.digest_frequency}
                onSave={(v) => updateNotificationsPatch({ digest_frequency: v })}
                options={["Real-time alerts", "Daily morning brief", "Weekly Monday rollup"].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-500">Distribution mailbox</div>
              <EditableText
                value={notifs.channel_email}
                ariaLabel="Distribution mailbox"
                onSave={(v) => updateNotificationsPatch({ channel_email: v })}
              />
            </div>
          </div>
          <div className="divide-y divide-slate-100 pt-1">
            {[
              { key: "review_alerts" as const, label: "Notify when evidence or gate reviews enter queue" },
              { key: "sla_warnings" as const, label: "Alert 7 days before Critical / High POA&M SLA expiration" },
              { key: "sia_alerts" as const, label: "Alert ISSM on new Security Impact Analysis (SIA) deltas" },
              { key: "ai_approval_alerts" as const, label: "Alert owners when AI agents draft new SSP/control proposals" },
            ].map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-sm text-slate-700">{row.label}</span>
                <EditableSwitch
                  checked={notifs[row.key]}
                  ariaLabel={row.label}
                  onSave={(checked) => updateNotificationsPatch({ [row.key]: checked })}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "enclaves" && (
        <DataTable rows={enclaves} columns={encCols} rowKey={(e) => e.id} searchText={(e) => `${e.code} ${e.name} ${e.marking_banner}`} emptyTitle="No enclaves configured" />
      )}

      {tab === "providers" && (
        <DataTable rows={providers} columns={prvCols} rowKey={(p) => p.id} searchText={(p) => `${p.code} ${p.name} ${p.provider_type}`} emptyTitle="No common providers" />
      )}

      <Dialog
        open={encOpen}
        onClose={() => setEncOpen(false)}
        title="Add classification enclave"
        footer={
          <>
            <button type="button" onClick={() => setEncOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="enc-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Create enclave</button>
          </>
        }
      >
        <form id="enc-form" onSubmit={createEnclave} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={encCode} onChange={(e) => setEncCode(e.target.value)} placeholder="ENC-RANGE-IL5" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Impact level</label>
              <Select value={encIl} onChange={setEncIl} options={["IL2", "IL4", "IL5", "IL6"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Name</label>
            <input type="text" required value={encName} onChange={(e) => setEncName(e.target.value)} placeholder="Flight Test Telemetry Enclave" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Classification</label>
              <Select value={encClass} onChange={setEncClass} options={["CUI", "CUI / Mission Critical", "SECRET"].map((v) => ({ value: v, label: v }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Marking banner</label>
              <input type="text" value={encBanner} onChange={(e) => setEncBanner(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Host environment</label>
            <input type="text" value={encHost} onChange={(e) => setEncHost(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={prvOpen}
        onClose={() => setPrvOpen(false)}
        title="Register common control provider"
        footer={
          <>
            <button type="button" onClick={() => setPrvOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="prv-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Register provider</button>
          </>
        }
      >
        <form id="prv-form" onSubmit={createProvider} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={prvCode} onChange={(e) => setPrvCode(e.target.value)} placeholder="PRV-CLOUDONE" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Type</label>
              <Select value={prvType} onChange={setPrvType} options={["Host Enclave", "Shared Identity", "CSSP / Monitoring", "Platform Cloud"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Provider name</label>
            <input type="text" required value={prvName} onChange={(e) => setPrvName(e.target.value)} placeholder="CloudOne IL5 Managed Landing Zone" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Inherited controls (comma-separated)</label>
            <input type="text" value={prvCtls} onChange={(e) => setPrvCtls(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">ATO expiration date</label>
            <DatePicker value={prvExpires} onChange={setPrvExpires} ariaLabel="Provider ATO expiration" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
