import React, { useEffect, useState } from "react";
import { AlertCircle, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { RMF_ROLES, toSelectOptions } from "../lib/vocabulary";
import type { ProgramRole, User } from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function PeopleRolesPage() {
  const { activeProgramId, activeProgram, users, actor, toast, bump, revision } = useApp();
  const [tab, setTab] = useState<"members" | "matrix">("members");
  const [roles, setRoles] = useState<ProgramRole[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [wsRole, setWsRole] = useState("editor");
  const [title, setTitle] = useState("");

  const [assignUser, setAssignUser] = useState(users[0]?.name || "Ingrid Solberg");
  const [assignRole, setAssignRole] = useState<string>(RMF_ROLES[2]);

  const [deleteUserTarget, setDeleteUserTarget] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRolesLoading(true);
    setRolesError(null);
    api
      .listProgramRoles(activeProgramId)
      .then((res) => {
        if (!cancelled) setRoles(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setRolesError(err instanceof Error ? err.message : "Failed to load program RMF roles");
        }
      })
      .finally(() => {
        if (!cancelled) setRolesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  useEffect(() => {
    if (users.length > 0 && !users.some((u) => u.name === assignUser)) {
      setAssignUser(users[0].name);
    }
  }, [users, assignUser]);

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

  const confirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setDeletingUser(true);
    try {
      await api.deleteUser(deleteUserTarget.id);
      toast(`Removed member ${deleteUserTarget.name}`);
      setDeleteUserTarget(null);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to remove member", "error");
    } finally {
      setDeletingUser(false);
    }
  };

  const userCols: ColumnDef<User>[] = [
    {
      key: "name",
      header: "Member",
      sortValue: (u) => u.name,
      render: (u) => <span className="font-medium text-foreground">{u.name}</span>,
    },
    {
      key: "email",
      header: "Email",
      nowrap: true,
      sortValue: (u) => u.email,
      render: (u) => <span className="text-xs text-muted-foreground">{u.email}</span>,
    },
    {
      key: "title",
      header: "Title",
      nowrap: true,
      sortValue: (u) => u.title,
      render: (u) => <span className="text-xs text-foreground">{u.title}</span>,
    },
    {
      key: "dod8140",
      header: "DoD 8140",
      nowrap: true,
      sortValue: (u) => u.dod_8140_role,
      render: (u) => <span className="text-xs text-muted-foreground">{u.dod_8140_role}</span>,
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
              try {
                await api.updateUser(u.id, { workspace_role: role });
                toast(`Updated ${u.name} → ${role}`);
                bump();
              } catch (err) {
                toast(err instanceof Error ? err.message : "Failed to update role", "error");
              }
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
    {
      key: "actions",
      header: "",
      align: "right",
      nowrap: true,
      hideable: false,
      render: (u) =>
        u.name === actor ? null : (
          <RowActionsMenu
            ariaLabel={`Actions for ${u.name}`}
            items={[
              {
                label: "Remove member",
                icon: <Trash2 className="h-3.5 w-3.5" />,
                danger: true,
                onClick: () => setDeleteUserTarget(u),
              },
            ]}
          />
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>People &amp; roles</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setAssignOpen(true)}>
            Assign RMF role
          </Button>
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Invite member
          </Button>
        </div>
      </div>

      {rolesError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load RMF roles</AlertTitle>
          <AlertDescription>{rolesError}</AlertDescription>
        </Alert>
      )}

      {/* Program RMF Role Strip */}
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-xs font-semibold text-muted-foreground">
            RMF roles · {activeProgram?.program.code || activeProgramId} ({roles.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4">
          {rolesLoading && roles.length === 0 ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-lg" />
              ))}
            </div>
          ) : roles.length === 0 ? (
            <p className="text-xs text-muted-foreground">No RMF roles assigned yet.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {roles.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-foreground">{r.user_name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{r.rmf_role}</div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={async () => {
                      try {
                        await api.removeProgramRole(r.id);
                        toast(`Removed ${r.user_name}`);
                        bump();
                      } catch (err) {
                        toast(err instanceof Error ? err.message : "Failed to remove role", "error");
                      }
                    }}
                    aria-label={`Remove ${r.user_name}`}
                    className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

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
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="border-b border-border px-5 py-4">
            <CardTitle className="text-sm">Workspace role &amp; capability matrix</CardTitle>
            <CardDescription className="text-xs">
              Role definitions guide workflow assignments and review sign-offs across programs and the Review Queue.
            </CardDescription>
          </CardHeader>
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableHead className="px-4 font-semibold uppercase tracking-wide text-muted-foreground">
                  Capability
                </TableHead>
                <TableHead className="px-4 font-semibold uppercase tracking-wide text-muted-foreground">
                  Owner / Admin
                </TableHead>
                <TableHead className="px-4 font-semibold uppercase tracking-wide text-muted-foreground">
                  Editor (ISSE / ISSO)
                </TableHead>
                <TableHead className="px-4 font-semibold uppercase tracking-wide text-muted-foreground">
                  Assessor (SCA)
                </TableHead>
                <TableHead className="px-4 font-semibold uppercase tracking-wide text-muted-foreground">
                  Viewer
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                ["Manage workspace settings, enclaves & SLAs", "Full", "View", "View", "View"],
                ["Edit controls, SCTM, requirements & SSP", "Full", "Edit", "Read-only", "Read-only"],
                ["Upload & review evidence artifacts", "Full", "Upload", "Accept / Reject", "Read-only"],
                ["Approve AI drafts & Package Room shares", "Full", "Approve", "Inspect", "None"],
                ["Sign ATO / Gate determinations & AO risks", "Full", "Propose", "Recommend", "Read-only"],
              ].map(([cap, o, ed, sc, vw]) => (
                <TableRow key={cap} className="h-10">
                  <TableCell className="px-4 py-0 font-medium text-foreground">{cap}</TableCell>
                  <TableCell className="px-4 py-0 font-medium text-success">{o}</TableCell>
                  <TableCell className="px-4 py-0 text-foreground">{ed}</TableCell>
                  <TableCell className="px-4 py-0 font-medium text-primary">{sc}</TableCell>
                  <TableCell className="px-4 py-0 text-muted-foreground">{vw}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite member"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="invite-member-form">
              Send invitation
            </Button>
          </>
        }
      >
        <form id="invite-member-form" onSubmit={handleInvite} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="invite-name" className="text-xs">Full name</Label>
              <Input
                id="invite-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Vance"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-email" className="text-xs">Email</Label>
              <Input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="j.vance@equinox.mil"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Workspace role</Label>
              <Select
                value={wsRole}
                onChange={setWsRole}
                options={["admin", "editor", "assessor", "viewer"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-title" className="text-xs">Title</Label>
              <Input
                id="invite-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Security Control Assessor"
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
            <Button type="button" variant="outline" size="sm" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="assign-role-form">
              Assign role
            </Button>
          </>
        }
      >
        <form id="assign-role-form" onSubmit={handleAssign} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Member</Label>
            <Select
              value={assignUser}
              onChange={setAssignUser}
              options={users.map((u) => ({ value: u.name, label: u.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">RMF role</Label>
            <Select
              value={assignRole}
              onChange={setAssignRole}
              options={toSelectOptions(RMF_ROLES)}
            />
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        title="Remove workspace member?"
        message={
          deleteUserTarget
            ? `Remove ${deleteUserTarget.name} (${deleteUserTarget.email}) from workspace members?`
            : ""
        }
        confirmLabel="Remove member"
        tone="danger"
        busy={deletingUser}
        onConfirm={() => void confirmDeleteUser()}
        onCancel={() => setDeleteUserTarget(null)}
      />
    </div>
  );
}
