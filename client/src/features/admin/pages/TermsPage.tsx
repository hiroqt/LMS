import { PageHeader } from "../../../shared/layout/PageHeader";
import { Badge } from "../../../shared/ui/Badge";
import type { AdminTermRow } from "../api/types";
import { DataTable, EmptyRow } from "../components/DataTable";
import { LoadError, Loading } from "../../../shared/components/LoadState";
import { SourceNote } from "../components/SourceNote";
import { StatusBadge } from "../components/StatusBadge";
import { useAdminTerms } from "../hooks/useAdminQueries";

function TermTable({ label, nameHeading, rows }: { label: string; nameHeading: string; rows: AdminTermRow[] }) {
  return (
    <DataTable label={label} head={<tr><th scope="col">{nameHeading}</th><th scope="col">Current</th><th scope="col">Status in ISMS</th><th scope="col">LMS classes</th></tr>}>
      {rows.length === 0 ? (
        <EmptyRow columns={4}>ISMS has none to show.</EmptyRow>
      ) : (
        rows.map((row) => (
          <tr key={row.id}>
            <td className="font-semibold">{row.name}</td>
            <td>{row.isCurrent ? <Badge tone="success">Current</Badge> : "—"}</td>
            <td>{row.active === null ? "—" : <StatusBadge active={row.active} />}</td>
            <td className="tabular-nums">{row.lmsClasses.toLocaleString()}</td>
          </tr>
        ))
      )}
    </DataTable>
  );
}

/** Academic terms (D-105): the school years and semesters ISMS keeps, and which one is open. Read-only. */
export default function TermsPage() {
  const terms = useAdminTerms();

  return (
    <>
      <PageHeader
        title="Academic terms"
        description="School years and semesters are opened and closed in ISMS. The LMS follows the current one: it syncs that term's classes and class lists."
      />
      {terms.isError ? (
        <LoadError error={terms.error} what="The academic terms" onRetry={() => void terms.refetch()} />
      ) : !terms.data ? (
        <Loading label="Loading academic terms" lines={5} />
      ) : (
        <>
          <SourceNote data={terms.data} />
          <section aria-labelledby="current-term" className="flex flex-col gap-1 rounded-card border border-line bg-surface p-5 font-sans text-ink">
            <h2 id="current-term" className="m-0 text-body font-medium text-muted">Current term</h2>
            <p className="m-0 text-section font-semibold">{terms.data.current ?? "ISMS has no open school year"}</p>
          </section>
          <section aria-labelledby="school-years" className="flex flex-col gap-3">
            <h2 id="school-years" className="m-0 font-sans text-section font-semibold text-ink">School years</h2>
            <TermTable label="School years" nameHeading="School year" rows={terms.data.schoolYears} />
          </section>
          <section aria-labelledby="semesters" className="flex flex-col gap-3">
            <h2 id="semesters" className="m-0 font-sans text-section font-semibold text-ink">Semesters</h2>
            <TermTable label="Semesters" nameHeading="Semester" rows={terms.data.semesters} />
          </section>
        </>
      )}
    </>
  );
}
