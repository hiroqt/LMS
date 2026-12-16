import { Download } from "lucide-react";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { Button } from "../../../shared/ui/Button";
import { LoadError, Loading } from "../../../shared/components/LoadState";
import { useAdminReports } from "../hooks/useAdminQueries";
import { useReportDownload } from "../hooks/useReportDownload";
import { plural } from "../lib/format";

/** System reports (D-105): CSV files the LMS API writes from its current records. Each download is audited. */
export default function ReportsPage() {
  const reports = useAdminReports();
  const report = useReportDownload();

  return (
    <>
      <PageHeader
        title="System reports"
        description="Each report is written by the LMS from its current records when you download it. Downloads are recorded in the audit log."
      />
      {reports.isError ? (
        <LoadError error={reports.error} what="The reports" onRetry={() => void reports.refetch()} />
      ) : !reports.data ? (
        <Loading label="Loading reports" lines={4} />
      ) : (
        <ul aria-label="Reports" className="m-0 grid list-none grid-cols-1 gap-4 p-0 @3xl:grid-cols-2">
          {reports.data.items.map((item) => (
            <li key={item.key} className="flex">
              <section aria-labelledby={`report-${item.key}`} className="flex flex-1 flex-col gap-3 rounded-card border border-line bg-surface p-5 font-sans text-ink">
                <div className="flex flex-col gap-1">
                  <h2 id={`report-${item.key}`} className="m-0 text-section font-semibold">{item.name}</h2>
                  <p className="m-0 text-body text-muted">{item.description}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
                  <span className="text-body text-muted">{plural(item.rows, "row")} now</span>
                  <Button
                    variant="secondary"
                    icon={<Download aria-hidden className="size-4" />}
                    aria-label={`Download ${item.name} as CSV`}
                    loading={report.busy === item.key}
                    loadingLabel="Preparing…"
                    disabled={report.busy !== null && report.busy !== item.key}
                    onClick={() => void report.download(item.key, item.name)}
                  >
                    Download CSV
                  </Button>
                </div>
              </section>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
