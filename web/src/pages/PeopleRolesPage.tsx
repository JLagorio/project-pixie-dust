import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { ProgramRole, User } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";

export function PeopleRolesPage() {
  const { activeProgramId, activeProgram, users, toast, bump, revision } = useApp();
  const [tab, setTab] = useState<"members" | "matrix">("members");
  const [roles, setRoles] = useState<ProgramRole[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [wsRole, setWsRole] = useState("editor");
  const [title, setTitle] = useState("");

  const [assignUser, setAssignUser] = useState(users[0]?.name || "Ingrid Solberg");
  const [assignRole, setAssignRole] = useState("Assessor (SCA)");

  useEffect(() => {
    void api.listProgramRoles(activeProgramId).then(setRoles);
  }, [activeProgramId, revision]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    try {
      await api.createUser({
        name: name.trim(),
        email: email.trim(),
        workspace_role: wsRole,
        title: title.trim() || "Assurance Specialist",
      });
      setInviteOpen(false);
      setName("");
      setEmail("");
      setTitle("");
      toast(`Invited ${name.trim()}`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.assignProgramRole(activeProgramId, {
        user_name: assignUser,
        rmf_role: assignRole,
      });
      setAssignOpen(false);
      toast(`Assigned ${assignUser} as ${assignRole}`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const userCols: ColumnDef<User>[] = [
    {
      key: "name",
      header: "Member",
      sortValue: (u) => u.name,
      render: (u) => <span className="font-medium text-slate-900">{u.name}</span>,
    },
    {
      key: "email",
      header: "Email",
      nowrap: true,
      sortValue: (u) => u.email,
      render: (u) => <span className="text-xs text-slate-500">{u.email}</span>,
    },
    {
      key: "title",
      header: "Title",
      nowrap: true,
      sortValue: (u) => u.title,
      render: (u) => <span className="text-xs text-slate-800">{u.title}</span>,
    },
    {
      key: "dod8140",
      header: "DoD 8140",
      nowrap: true,
      sortValue: (u) => u.dod_8140_role,
      render: (u) => <span className="text-xs text-slate-500">{u.dod_8140_role}</span>,
    },
    {
      key: "role",
      header: "Workspace role",
      sortValue: (u) => u.workspace_role,
      render: (u) => (
        <div onClick={(e) => e.stopPropagation()} className="w-36">
          <Select
            variant="compact"
            value={u.workspace_role}
            options={["owner", "admin", "editor", "assessor", "viewer"].map((v) => ({
              value: v,
              label: v,
            }))}
            onChange={async (role) => {
              await api.updateUser(u.id, { workspace_role: role });
              toast(`Updated ${u.name} → ${role}`);
              bump();
            }}
          />
        </div>
      ),
    },
    {
      key: "qual",
      header: "8140 Status",
      sortValue: (u) => (u.qualified ? "Qualified" : "Pending"),
      render: (u) => <StatusBadge label={u.qualified ? "Qualified" : "Pending"} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>People &amp; roles</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAssignOpen(true)}
            className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            Assign RMF role
          </button>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Invite member
          </button>
        </div>
      </div>

      {/* Program RMF Role Strip */}
      <section className="rounded-xl border border-[#e3e5e9] bg-white p-4">
        <h2 className="mb-3 text-xs font-semibold text-[#5e6370]">
          RMF roles · {activeProgram?.program.code || activeProgramId} ({roles.length})
        </h2>
        {roles.length === 0 ? (
          <p className="text-xs text-slate-500">No RMF roles assigned yet.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {roles.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#ebedf0] bg-[#fafbfc] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#1f2128]">{r.user_name}</div>
                  <div className="truncate text-[11px] text-[#6e7380]">{r.rmf_role}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.removeProgramRole(r.id);
                    toast(`Removed ${r.user_name}`);
                    bump();
                  }}
                  aria-label={`Remove ${r.user_name}`}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <LineTabs
        ariaLabel="People views"
        tabs={[
          { id: "members" as const, label: "Members", count: users.length },
          { id: "matrix" as const, label: "Permissions matrix" },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "members" ? (
        <DataTable
          rows={users}
          rowKey={(u) => u.id}
          columns={userCols}
          storageKey="workspace-members"
          searchPlaceholder="Search members…"
          searchText={(u) => `${u.name} ${u.email} ${u.title} ${u.workspace_role}`}
          exportName="workspace-members"
          filters={[
            {
              key: "role",
              label: "Role",
              options: ["owner", "admin", "editor", "assessor", "viewer"].map((v) => ({
                value: v,
                label: v,
              })),
              match: (u, v) => u.workspace_role === v,
            },
          ]}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="h-10 px-4 whitespace-nowrap">Capability</th>
                <th className="h-10 px-4 whitespace-nowrap">Owner / Admin</th>
                <th className="h-10 px-4 whitespace-nowrap">Editor (ISSE / ISSO)</th>
                <th className="h-10 px-4 whitespace-nowrap">Assessor (SCA)</th>
                <th className="h-10 px-4 whitespace-nowrap">Viewer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {[
                ["Manage workspace settings, enclaves & SLAs", "Full", "View", "View", "View"],
                ["Edit controls, SCTM, requirements & SSP", "Full", "Edit", "Read-only", "Read-only"],
                ["Upload & review evidence artifacts", "Full", "Upload", "Accept / Reject", "Read-only"],
                ["Approve AI drafts & Package Room shares", "Full", "Approve", "Inspect", "None"],
                ["Sign ATO / Gate determinations & AO risks", "Full", "Propose", "Recommend", "Read-only"],
              ].map(([cap, o, ed, sc, vw]) => (
                <tr key={cap} className="h-[40px] hover:bg-slate-50">
                  <td className="h-[40px] px-4 py-0 whitespace-nowrap font-medium text-slate-900">{cap}</td>
                  <td className="h-[40px] px-4 py-0 whitespace-nowrap font-medium text-emerald-700">{o}</td>
                  <td className="h-[40px] px-4 py-0 whitespace-nowrap">{ed}</td>
                  <td className="h-[40px] px-4 py-0 whitespace-nowrap text-blue-700">{sc}</td>
                  <td className="h-[40px] px-4 py-0 whitespace-nowrap text-slate-500">{vw}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite member"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="invite-member-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Send invitation
            </button>
          </>
        }
      >
        <form id="invite-member-form" onSubmit={handleInvite} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Full name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Vance"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="j.vance@equinox.mil"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Workspace role
              </label>
              <Select
                value={wsRole}
                onChange={setWsRole}
                options={["admin", "editor", "assessor", "viewer"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Security Control Assessor"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign RMF role"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="assign-role-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Assign role
            </button>
          </>
        }
      >
        <form id="assign-role-form" onSubmit={handleAssign} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Member</label>
            <Select
              value={assignUser}
              onChange={setAssignUser}
              options={users.map((u) => ({ value: u.name, label: u.name }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">RMF role</label>
            <Select
              value={assignRole}
              onChange={setAssignRole}
              options={[
                "Authorizing Official (AO)",
                "Lead Assessor (SCA)",
                "Assessor (SCA)",
                "ISSM",
                "ISSO",
                "System Owner (SO)",
                "Security Engineer (ISSE)",
              ].map((v) => ({ value: v, label: v }))}
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
