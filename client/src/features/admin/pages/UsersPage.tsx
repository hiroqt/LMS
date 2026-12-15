import { PageHeader } from "../../../shared/layout/PageHeader";
import { Badge } from "../../../shared/ui/Badge";
import { Field, Select } from "../../../shared/ui/Field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../shared/ui/Tabs";
import type { UserKind } from "../api/types";
import { DataTable, EmptyRow } from "../components/DataTable";
import { LoadError } from "../../../shared/components/LoadState";
import { Pagination } from "../components/Pagination";
import { SourceNote } from "../components/SourceNote";
import { StatusBadge } from "../components/StatusBadge";
import { Toolbar } from "../components/Toolbar";
import { useAdminUsers } from "../hooks/useAdminQueries";
import { useListState } from "../hooks/useListState";
import { useSearchParam } from "../hooks/useSearchParam";
import { pageInfo, PAGE_SIZE, roleName, when } from "../lib/format";
import type { UserTab } from "../paths";

const tabs: { id: UserTab; label: string; search: string; table: string }[] = [
  { id: "students", label: "Students", search: "Search students", table: "Students" },
  { id: "staff", label: "Staff", search: "Search staff", table: "Staff" },
  { id: "signed-in", label: "Signed in to the LMS", search: "Search people who signed in", table: "People who signed in" },
];

/** One directory: search and a filter above the records, pagination below (the directory pattern in AGENTS.md). */
function Directory({ kind }: { kind: UserKind }) {
  const tab = tabs.find((item) => item.id === kind) ?? tabs[0]!;
  const list = useListState();
  const signedIn = kind === "signed-in";
  const users = useAdminUsers(kind, {
    search: list.search || undefined,
    page: list.page,
    pageSize: PAGE_SIZE,
    ...(signedIn ? { role: list.status || undefined } : { status: list.status || undefined }),
  });
  const total = users.data?.total ?? 0;
  const filtered = Boolean(list.query) || Boolean(list.status);
  const columns = signedIn ? 5 : kind === "staff" ? 6 : 5;

  return (
    <div className="flex flex-col gap-4">
      <SourceNote data={users.data} />
      <Toolbar searchLabel={tab.search} query={list.query} onQuery={list.setQuery} onClear={filtered ? list.clear : undefined}>
        {signedIn ? (
          <Field label="LMS role">
            <Select value={list.status} onChange={(event) => list.setStatus(event.target.value)}>
              <option value="">All roles</option>
              <option value="student">Student</option>
              <option value="instructor">Instructor</option>
              <option value="admin">Admin</option>
            </Select>
          </Field>
        ) : (
          <Field label="Status in ISMS">
            <Select value={list.status} onChange={(event) => list.setStatus(event.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
        )}
      </Toolbar>
      {users.isError ? (
        <LoadError error={users.error} what={tab.table} onRetry={() => void users.refetch()} />
      ) : (
        <>
          <DataTable
            label={tab.table}
            head={
              signedIn ? (
                <tr><th scope="col">Name</th><th scope="col">LMS role</th><th scope="col">Sign-ins</th><th scope="col">Last sign-in</th><th scope="col">Last seen</th></tr>
              ) : kind === "staff" ? (
                <tr><th scope="col">Name</th><th scope="col">Employee no.</th><th scope="col">Position</th><th scope="col">Teaching</th><th scope="col">Status</th><th scope="col">Last seen in the LMS</th></tr>
              ) : (
                <tr><th scope="col">Name</th><th scope="col">Student no.</th><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Last seen in the LMS</th></tr>
              )
            }
          >
            {!users.data ? (
              <EmptyRow columns={columns}>Loading {tab.table.toLowerCase()}…</EmptyRow>
            ) : users.data.items.length === 0 ? (
              <EmptyRow columns={columns}>{filtered ? "No one matches this search." : signedIn ? "No one has signed in to the LMS yet." : "ISMS has no records to show here."}</EmptyRow>
            ) : signedIn ? (
              users.data.items.map((user) => (
                <tr key={`${user.kind}-${user.id}`}>
                  <td className="font-semibold">{user.name}</td>
                  <td><Badge tone="brand">{roleName(user.kind)}</Badge></td>
                  <td className="tabular-nums">{user.signIns.toLocaleString()}</td>
                  <td className="whitespace-nowrap">{when(user.lastSignInAt)}</td>
                  <td className="whitespace-nowrap">{when(user.lastSeenAt)}</td>
                </tr>
              ))
            ) : kind === "staff" ? (
              users.data.items.map((user) => (
                <tr key={user.id}>
                  <td>
                    <span className="flex flex-col"><span className="font-semibold">{user.name}</span>{user.email && <span className="text-muted">{user.email}</span>}</span>
                  </td>
                  <td>{user.number ?? "—"}</td>
                  <td>
                    <span className="flex flex-col"><span>{user.position ?? "—"}</span>{user.department && <span className="text-muted">{user.department}</span>}</span>
                  </td>
                  <td>{user.teaching ? <Badge tone="brand">Teaching this term</Badge> : user.faculty ? <Badge>Faculty</Badge> : "—"}</td>
                  <td><StatusBadge active={user.active} /></td>
                  <td className="whitespace-nowrap">{when(user.lastSeenAt, "Not yet")}</td>
                </tr>
              ))
            ) : (
              users.data.items.map((user) => (
                <tr key={user.id}>
                  <td className="font-semibold">{user.name}</td>
                  <td>{user.number ?? "—"}</td>
                  <td>{user.email ?? "—"}</td>
                  <td><StatusBadge active={user.active} /></td>
                  <td className="whitespace-nowrap">{when(user.lastSeenAt, "Not yet")}</td>
                </tr>
              ))
            )}
          </DataTable>
          <Pagination label={`${tab.table} pages`} info={pageInfo(list.page, total)} total={total} pageSize={PAGE_SIZE} onPage={list.setPage} />
        </>
      )}
    </div>
  );
}

/** User management (D-105): the people ISMS has, and who has signed in to the LMS. Read-only: people are managed in ISMS. */
export default function UsersPage() {
  const [typeParam, setType] = useSearchParam("type");
  const tab: UserTab = typeParam === "staff" || typeParam === "signed-in" ? typeParam : "students";

  return (
    <>
      <PageHeader
        title="User management"
        description="Students and staff come from ISMS, where their records and accounts are managed. The LMS adds when each person last signed in."
      />
      <Tabs value={tab} onValueChange={(value) => setType(value === "students" ? undefined : value)}>
        <TabsList aria-label="People">
          {tabs.map((item) => <TabsTrigger key={item.id} value={item.id}>{item.label}</TabsTrigger>)}
        </TabsList>
        {tabs.map((item) => (
          <TabsContent key={item.id} value={item.id}>
            {/* Keyed by tab, so each directory starts from its own search and page one. */}
            {tab === item.id && <Directory key={item.id} kind={item.id} />}
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
