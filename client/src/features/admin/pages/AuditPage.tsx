import { Download } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { Badge } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { Field, Input, Select } from "../../../shared/ui/Field";
import { DataTable, EmptyRow } from "../components/DataTable";
import { LoadError } from "../../../shared/components/LoadState";
import { Pagination } from "../components/Pagination";
import { Toolbar } from "../components/Toolbar";
import { useAdminAudit } from "../hooks/useAdminQueries";
import { useListState } from "../hooks/useListState";
import { useReportDownload } from "../hooks/useReportDownload";
import { categoryName, pageInfo, PAGE_SIZE, roleName, when } from "../lib/format";

/** Audit logs (D-105): the LMS API's own record of who did what. Metadata only; pagination always shows. */
export default function AuditPage() {
  const list = useListState();
  const [role, setRole] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const audit = useAdminAudit({
    category: list.status || undefined,
    role: role || undefined,
    search: list.search || undefined,
    from: from || undefined,
    to: to || undefined,
    page: list.page,
    pageSize: PAGE_SIZE,
  });
  const report = useReportDownload();
  const total = audit.data?.total ?? 0;
  const filtered = Boolean(list.query) || Boolean(list.status) || Boolean(role) || Boolean(from) || Boolean(to);
  const filter = (apply: () => void) => {
    apply();
    list.setPage(1);
  };
  const clear = () => {
    list.clear();
    setRole("");
    setFrom("");
    setTo("");
  };

  return (
    <>
      <PageHeader
        title="Audit logs"
        description="Who did what, and when, as the LMS recorded it. Metadata only: answers, submission text, comments and feedback are never written here."
        actions={
          <Button
            variant="secondary"
            icon={<Download aria-hidden className="size-4" />}
            loading={report.busy === "audit"}
            loadingLabel="Preparing…"
            onClick={() => void report.download("audit", "Audit log", { from: from || undefined, to: to || undefined })}
          >
            Export audit CSV
          </Button>
        }
      />
      <Toolbar searchLabel="Search audit log" query={list.query} onQuery={list.setQuery} onClear={filtered ? clear : undefined}>
        <Field label="Category">
          <Select value={list.status} onChange={(event) => list.setStatus(event.target.value)}>
            <option value="">All categories</option>
            {(audit.data?.categories ?? []).map((category) => <option key={category} value={category}>{categoryName(category)}</option>)}
          </Select>
        </Field>
        <Field label="Role">
          <Select value={role} onChange={(event) => filter(() => setRole(event.target.value))}>
            <option value="">All roles</option>
            <option value="admin">Admin</option>
            <option value="instructor">Instructor</option>
            <option value="student">Student</option>
          </Select>
        </Field>
        <Field label="From">
          <Input type="date" value={from} max={to || undefined} onChange={(event) => filter(() => setFrom(event.target.value))} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} min={from || undefined} onChange={(event) => filter(() => setTo(event.target.value))} />
        </Field>
      </Toolbar>
      {audit.isError ? (
        <LoadError error={audit.error} what="The audit log" onRetry={() => void audit.refetch()} />
      ) : (
        <>
          <DataTable label="Audit events" head={<tr><th scope="col">Date and time</th><th scope="col">Who</th><th scope="col">Category</th><th scope="col">Action</th><th scope="col">Record</th><th scope="col">Details</th></tr>}>
            {!audit.data ? (
              <EmptyRow columns={6}>Loading the audit log…</EmptyRow>
            ) : audit.data.items.length === 0 ? (
              <EmptyRow columns={6}>{filtered ? "No events match these filters." : "Nothing has been recorded yet."}</EmptyRow>
            ) : (
              audit.data.items.map((event) => (
                <tr key={event.id}>
                  <td className="whitespace-nowrap"><time dateTime={event.at}>{when(event.at)}</time></td>
                  <td>
                    <span className="flex flex-col items-start gap-1">
                      <span>{event.actorName}</span>
                      <Badge>{roleName(event.actorRole)}</Badge>
                    </span>
                  </td>
                  <td>{categoryName(event.category)}</td>
                  <td>{event.action}</td>
                  <td className="font-semibold">{event.target}</td>
                  <td className="text-muted">{event.summary || "—"}</td>
                </tr>
              ))
            )}
          </DataTable>
          <Pagination label="Audit log pages" info={pageInfo(list.page, total)} total={total} pageSize={PAGE_SIZE} onPage={list.setPage} />
        </>
      )}
    </>
  );
}
