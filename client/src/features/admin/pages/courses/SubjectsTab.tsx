import { Field, Select } from "../../../../shared/ui/Field";
import { DataTable, EmptyRow } from "../../components/DataTable";
import { LoadError } from "../../../../shared/components/LoadState";
import { Pagination } from "../../components/Pagination";
import { SourceNote } from "../../components/SourceNote";
import { StatusBadge } from "../../components/StatusBadge";
import { Toolbar } from "../../components/Toolbar";
import { useAdminSubjects } from "../../hooks/useAdminQueries";
import { useListState } from "../../hooks/useListState";
import { pageInfo, PAGE_SIZE } from "../../lib/format";

/** Subjects: the ISMS subject catalog, with how many LMS classes offer each this term. */
export function SubjectsTab() {
  const list = useListState();
  const subjects = useAdminSubjects({ search: list.search || undefined, status: list.status || undefined, page: list.page, pageSize: PAGE_SIZE });
  const total = subjects.data?.total ?? 0;
  const filtered = Boolean(list.query) || Boolean(list.status);

  return (
    <div className="flex flex-col gap-4">
      <SourceNote data={subjects.data} />
      <Toolbar searchLabel="Search subjects" query={list.query} onQuery={list.setQuery} onClear={filtered ? list.clear : undefined}>
        <Field label="Status in ISMS">
          <Select value={list.status} onChange={(event) => list.setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </Field>
      </Toolbar>
      {subjects.isError ? (
        <LoadError error={subjects.error} what="The subjects" onRetry={() => void subjects.refetch()} />
      ) : (
        <>
          <DataTable label="Subjects" head={<tr><th scope="col">Code</th><th scope="col">Subject</th><th scope="col">Units</th><th scope="col">Status</th><th scope="col">LMS classes this term</th></tr>}>
            {!subjects.data ? (
              <EmptyRow columns={5}>Loading subjects…</EmptyRow>
            ) : subjects.data.items.length === 0 ? (
              <EmptyRow columns={5}>{filtered ? "No subject matches this search." : "ISMS has no subjects to show here."}</EmptyRow>
            ) : (
              subjects.data.items.map((subject) => (
                <tr key={subject.id}>
                  <td className="font-semibold whitespace-nowrap">{subject.code ?? "—"}</td>
                  <td>{subject.name}</td>
                  <td className="tabular-nums">{subject.units ?? "—"}</td>
                  <td><StatusBadge active={subject.active} /></td>
                  <td className="tabular-nums">{subject.lmsClasses.toLocaleString()}</td>
                </tr>
              ))
            )}
          </DataTable>
          <Pagination label="Subject pages" info={pageInfo(list.page, total)} total={total} pageSize={PAGE_SIZE} onPage={list.setPage} />
        </>
      )}
    </div>
  );
}
