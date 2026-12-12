"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDownIcon, BotIcon, MoreHorizontalIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { RoleBadge } from "@/components/shared/role-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/time";
import { canManageMember, roleLabels } from "@/server/authz/policy";
import type { WorkspaceRole } from "@/server/db/schema/workspace";
import type { ActionResult } from "@/server/errors";
import { manageMemberAction } from "@/server/members/actions";

export type MemberTableRow = {
  memberId: string;
  name: string;
  username: string | null;
  title: string | null;
  avatarKey: string | null;
  role: WorkspaceRole;
  status: "active" | "disabled";
  memberType: string;
  joinedAt: Date;
  teams: { id: string; name: string }[];
};

const ROLES: WorkspaceRole[] = ["owner", "admin", "team_lead", "member", "read_only"];

type Pending = { op: "disable" | "remove"; row: MemberTableRow } | null;

export function MembersTable({
  slug,
  rows,
  actor,
  canManage,
  dates,
}: {
  slug: string;
  rows: MemberTableRow[];
  actor: { role: WorkspaceRole; memberId: string };
  canManage: boolean;
  dates: { format: string; timeZone: string };
}) {
  const [state, action, busy] = useActionState<ActionResult, FormData>(manageMemberAction, {});
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [confirm, setConfirm] = useState<Pending>(null);
  const columnFilters = useMemo(() => [{ id: "role", value: roleFilter }], [roleFilter]);

  useEffect(() => {
    if (state.ok) toast.success("Member updated");
    if (state.error) toast.error(state.error);
  }, [state]);

  // Row controls submit one hidden form, so each change runs as a regular form action.
  const formRef = useRef<HTMLFormElement>(null);
  const submit = (memberId: string, op: string, role?: string) => {
    const f = formRef.current;
    if (!f) return;
    const set = (name: string, value: string) => ((f.elements.namedItem(name) as HTMLInputElement).value = value);
    set("memberId", memberId);
    set("op", op);
    set("role", role ?? "");
    f.requestSubmit();
  };

  const columns = useMemo<ColumnDef<MemberTableRow>[]>(
    () => [
      {
        id: "name",
        accessorFn: (r) => `${r.name} ${r.username ?? ""} ${r.title ?? ""}`,
        sortingFn: (a, b) => a.original.name.localeCompare(b.original.name),
        header: ({ column }) => (
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Person
            <ArrowUpDownIcon data-icon="inline-end" />
          </Button>
        ),
        cell: ({ row: { original: r } }) => (
          <div className="flex items-center gap-3">
            <MemberAvatar name={r.name} avatarKey={r.avatarKey} />
            <div className="flex min-w-0 flex-col">
              <span className="flex items-center gap-2">
                {r.username && r.status === "active" ? (
                  <Link href={`/w/${slug}/people/${r.username}`} className="truncate font-medium underline-offset-4 hover:underline">
                    {r.name}
                  </Link>
                ) : (
                  <span className="truncate font-medium">{r.name}</span>
                )}
                {r.memberType === "agent" ? (
                  <Badge variant="agent">
                    <BotIcon data-icon="inline-start" aria-hidden />
                    Agent
                  </Badge>
                ) : null}
                {r.memberId === actor.memberId ? <Badge variant="muted">You</Badge> : null}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {r.username ? `@${r.username}` : ""}
                {r.title ? ` · ${r.title}` : ""}
              </span>
            </div>
          </div>
        ),
      },
      {
        id: "role",
        accessorKey: "role",
        filterFn: (row, _id, value: string) => !value || row.original.role === value,
        header: "Role",
        cell: ({ row: { original: r } }) => {
          const options = ROLES.filter((role) => role === r.role || canManageMember(actor, r, role));
          if (!canManage || options.length <= 1) return <RoleBadge role={r.role} />;
          return (
            <NativeSelect
              size="sm"
              aria-label={`Role for ${r.name}`}
              value={r.role}
              disabled={busy}
              onChange={(e) => submit(r.memberId, "role", e.currentTarget.value)}
            >
              {options.map((role) => (
                <NativeSelectOption key={role} value={role}>
                  {roleLabels[role]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          );
        },
      },
      {
        id: "teams",
        header: "Teams",
        enableSorting: false,
        cell: ({ row: { original: r } }) =>
          r.teams.length ? (
            <span className="flex flex-wrap gap-1">
              {r.teams.map((t) => (
                <Badge key={t.id} variant="muted">
                  {t.name}
                </Badge>
              ))}
            </span>
          ) : (
            <span className="text-muted-foreground">None</span>
          ),
      },
      {
        id: "joined",
        accessorFn: (r) => new Date(r.joinedAt).getTime(),
        header: ({ column }) => (
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Joined
            <ArrowUpDownIcon data-icon="inline-end" />
          </Button>
        ),
        cell: ({ row: { original: r } }) => (
          <time dateTime={new Date(r.joinedAt).toISOString()} className="text-sm whitespace-nowrap">
            {formatDate(r.joinedAt, dates.format, dates.timeZone)}
          </time>
        ),
      },
      {
        id: "status",
        accessorKey: "status",
        header: "Status",
        cell: ({ row: { original: r } }) => (r.status === "active" ? <Badge variant="success">Active</Badge> : <Badge variant="muted">Disabled</Badge>),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row: { original: r } }) => {
          if (!canManage || !canManageMember(actor, r, null)) return null;
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Manage ${r.name}`} disabled={busy}>
                  <MoreHorizontalIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {r.status === "active" ? (
                  <DropdownMenuItem onSelect={() => setConfirm({ op: "disable", row: r })}>Turn off access</DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => submit(r.memberId, "enable")}>Turn access back on</DropdownMenuItem>
                )}
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ op: "remove", row: r })}>
                  Remove from workspace
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [slug, actor, canManage, busy, dates.format, dates.timeZone],
  );

  // TanStack Table v8 isn't React Compiler-safe; the compiler skips memoizing this component, which is fine here.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    // State objects must be stable: a fresh array each render makes the table reset and re-render
    // forever, which kept React transitions (and the action's pending state) from ever committing.
    state: { sorting, globalFilter: query, columnFilters },
    autoResetAll: false,
    onSortingChange: setSorting,
    globalFilterFn: (row, _id, value: string) => row.getValue<string>("name").toLowerCase().includes(value.toLowerCase()),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const shown = table.getRowModel().rows;

  return (
    <div className="flex flex-col gap-4">
      <form ref={formRef} action={action} hidden>
        <input type="hidden" name="workspace" value={slug} />
        <input type="hidden" name="memberId" />
        <input type="hidden" name="op" />
        <input type="hidden" name="role" />
      </form>
      <div className="flex flex-col gap-2 sm:flex-row">
        <InputGroup className="sm:max-w-xs">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput aria-label="Search members" placeholder="Search name, username, title" value={query} onChange={(e) => setQuery(e.target.value)} />
        </InputGroup>
        <NativeSelect aria-label="Filter by role" value={roleFilter} onChange={(e) => setRoleFilter(e.currentTarget.value)}>
          <NativeSelectOption value="">All roles</NativeSelectOption>
          {ROLES.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {roleLabels[r]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h) => (
                  <TableHead key={h.id} aria-sort={h.column.getIsSorted() === "asc" ? "ascending" : h.column.getIsSorted() === "desc" ? "descending" : undefined}>
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {shown.length ? (
              shown.map((row) => (
                <TableRow key={row.id} data-state={row.original.status === "disabled" ? "disabled" : undefined} className="data-[state=disabled]:opacity-70">
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-20 text-center text-muted-foreground">
                  Nobody matches. Try another search or role.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {shown.length} of {rows.length}.
      </p>
      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.op === "remove" ? `Remove ${confirm.row.name}?` : `Turn off access for ${confirm?.row.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.op === "remove"
                ? "They leave every team here and need a new invite to come back. Their account and other workspaces aren't affected."
                : "They can't open this workspace until you turn access back on. Their teams and history stay."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirm) submit(confirm.row.memberId, confirm.op);
                setConfirm(null);
              }}
            >
              {confirm?.op === "remove" ? "Remove" : "Turn off access"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
