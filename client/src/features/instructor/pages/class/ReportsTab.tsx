import { BarChart3, CalendarCheck, ClipboardCheck, Download, Printer, TriangleAlert, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { saveBlob } from "../../../../shared/api/assignments";
import { describeApiError } from "../../../../shared/api/http";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { SummaryStrip } from "../../../../shared/components/SummaryStrip";
import { formatDay } from "../../../../shared/lib/format";
import { classTones } from "../../../../shared/lib/tones";
import { Button } from "../../../../shared/ui/Button";
import { Card } from "../../../../shared/ui/Card";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { Field, Select } from "../../../../shared/ui/Field";
import { Skeleton, SkeletonGroup } from "../../../../shared/ui/Skeleton";
import {
  handedInRate, monthLabel, percent, reportCsv, reportFileName, riskReasons, SPREAD_BANDS, workTypeLabel,
  type ClassReport, type ClassReportSummary,
} from "../../api/reports";
import { PercentBars, SpreadColumns } from "../../components/reports/Bars";
import { ReportTable } from "../../components/reports/ReportTable";
import { useClassReport, useClassReports } from "../../hooks/useClassReport";
import type { ClassTabProps } from "./shared";

const due = (value: string | null) => (value ? formatDay(value) : "No due date");

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-5 print:break-inside-avoid-page print:border-0 print:p-0">
      <div className="flex flex-col gap-1">
        <h3 id={id} className="m-0 font-sans text-card-title font-semibold">{title}</h3>
        {description && <p className="m-0 text-body text-muted">{description}</p>}
      </div>
      {children}
    </Card>
  );
}

/**
 * The class's report (D-078), for its instructor: scores per assessment, completion, students at
 * risk, attendance, and the instructor's other sections beside this one. The server works every
 * number out; this tab only shows them. Where a student stands is the "standing so far" (D-110):
 * the official grade's weights over the parts that have scores. It is not a grade, so it is never
 * shown without "so far". Prints without the app around it.
 */
export function ReportsTab({ room, subject, goTab }: ClassTabProps) {
  const report = useClassReport(room.id);
  const className = [subject?.code, subject?.title, room.section].filter(Boolean).join(" · ");

  if (report.isPending) {
    return (
      <SkeletonGroup label="Loading the class report" className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </SkeletonGroup>
    );
  }
  if (report.isError || !report.data) {
    const { title, detail } = describeApiError(report.error);
    return <EmptyState icon={<BarChart3 />} title={title} description={detail} action={<Button variant="secondary" onClick={() => void report.refetch()}>Try again</Button>} />;
  }
  return <Report data={report.data} className={className} roomId={room.id} onOpenGrading={() => goTab("Classwork", { view: "grading" })} />;
}

function Report({ data, className, roomId, onOpenGrading }: { data: ClassReport; className: string; roomId: string; onOpenGrading: () => void }) {
  const s = data.summary;
  const passing = data.passingGrade;
  const graded = data.work.filter((w) => w.graded > 0);
  const [spreadOf, setSpreadOf] = useState<number | undefined>(graded[0]?.id);
  const shown = data.work.find((w) => w.id === spreadOf) ?? graded[0];
  const atRisk = data.students.filter((st) => st.reasons.length > 0);
  const lowAttendance = data.students.filter((st) => st.attendance !== null && st.attendance < 80);

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading
        title="Class report"
        description={`${className}. Passing grade ${passing}, set by the school. Scores count as in the Gradebook: late penalties applied, excused work left out.`}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="secondary" icon={<Download aria-hidden className="size-4" />} onClick={() => saveBlob(new Blob([reportCsv(data, className)], { type: "text/csv;charset=utf-8" }), reportFileName(className, new Date()))}>
              Download CSV
            </Button>
            <Button variant="secondary" icon={<Printer aria-hidden className="size-4" />} onClick={() => window.print()}>Print or save as PDF</Button>
          </div>
        }
      />

      {data.unplacedWork > 0 && (
        <div role="note" className="flex flex-col items-start gap-3 rounded-card border border-warning/30 bg-warning-soft p-3 text-body text-warning sm:flex-row sm:items-center sm:justify-between">
          <p className="m-0 flex items-start gap-2">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {data.unplacedWork} {data.unplacedWork === 1 ? "piece of work has" : "pieces of work have"} no grading period or component. Work with no component is left out of the standing so far.
          </p>
          <Button variant="secondary" className="shrink-0 print:hidden" onClick={onOpenGrading}>Open Classwork, Grading</Button>
        </div>
      )}

      <SummaryStrip
        label="Class summary"
        items={[
          { icon: <Users />, tone: classTones[0]!, value: percent(s.average), label: "Class standing so far", note: `${s.students} students · ${percent(s.passRate)} at ${passing} or above` },
          { icon: <ClipboardCheck />, tone: classTones[1]!, value: percent(s.completion), label: "Work handed in", note: "Of the work due so far" },
          { icon: <CalendarCheck />, tone: classTones[2]!, value: percent(s.attendanceRate), label: "Attendance", note: data.attendance.length ? `${data.attendance.length} months recorded` : "Not recorded yet" },
          { icon: <TriangleAlert />, tone: classTones[3]!, value: s.atRisk, label: "Students at risk", note: `Below ${passing} so far, 2+ missing, or under 80% attendance` },
        ]}
      />

      <Section id="report-scores" title="Scores per assessment" description={`Each student's score that counts, in percent of the points. Pass rate is the share of graded students at ${passing}% or above.`}>
        {data.work.length === 0 ? (
          <p className="m-0 text-body text-muted">No published work yet.</p>
        ) : (
          <>
            <ReportTable
              caption="Scores per assessment"
              head={["Work", "Due", "Graded", "Average", "Median", "Highest", "Lowest", "Pass rate"]}
              rows={data.work.map((w) => ({
                key: String(w.id),
                name: <>{w.title} <span className="font-normal text-muted">· {workTypeLabel(w.type)}{w.closed ? " · Closed" : ""}</span></>,
                cells: [due(w.dueAt), w.graded, percent(w.average), percent(w.median), percent(w.highest), percent(w.lowest), percent(w.passRate)],
              }))}
            />
            {shown ? (
              <div className="flex flex-col gap-3">
                <Field label="Show how the scores spread for" className="max-w-md print:hidden">
                  <Select value={shown.id} onChange={(event) => setSpreadOf(Number(event.target.value))}>
                    {graded.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
                  </Select>
                </Field>
                <p className="m-0 text-body font-semibold">How the scores of {shown.title} spread ({shown.graded} graded)</p>
                {/* The chart and its numbers side by side when there is room. */}
                <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                  <div className="flex flex-col gap-1">
                    <SpreadColumns counts={shown.spread} bands={SPREAD_BANDS} />
                    <div aria-hidden className="flex justify-between text-body text-muted"><span>0%</span><span>100%</span></div>
                  </div>
                  <ReportTable
                    caption={`How the scores of ${shown.title} spread`}
                    head={["Score", "Students"]}
                    rows={SPREAD_BANDS.map((band, i) => ({ key: band, name: band, cells: [shown.spread[i] ?? 0] }))}
                  />
                </div>
              </div>
            ) : (
              <p className="m-0 text-body text-muted">Nothing is graded yet, so there is no spread to show.</p>
            )}
          </>
        )}
      </Section>

      <Section id="report-completion" title="Completion" description="Who handed in each piece of work. Late is work handed in after the student's due date.">
        {data.work.length === 0 ? (
          <p className="m-0 text-body text-muted">No published work yet.</p>
        ) : (
          <>
            <PercentBars items={data.work.map((w) => ({ key: String(w.id), label: w.title, value: handedInRate(w) }))} />
            <ReportTable
              caption="Completion"
              head={["Work", "Turned in", "Late", "Missing", "To grade", "Excused", "Not due yet"]}
              rows={data.work.map((w) => ({ key: String(w.id), name: w.title, cells: [w.turnedIn, w.late, w.missing, w.toGrade, w.excused, w.notDue] }))}
            />
          </>
        )}
      </Section>

      <Section id="report-risk" title={`Students at risk (${atRisk.length})`} description={`Standing so far below ${passing}, 2 or more missing works, or attendance under 80%. The standing so far is the official weights over the parts that have scores. It is not a grade.`}>
        {atRisk.length === 0 ? (
          <p className="m-0 text-body text-muted">No student is at risk.</p>
        ) : (
          <ul aria-labelledby="report-risk" className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {atRisk.map((st) => (
              <li key={st.studentId} className="flex flex-col gap-0.5 py-2">
                <span className="font-semibold">{st.name}</span>
                <span className="text-body text-muted">{riskReasons(st, passing).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="report-attendance" title="Attendance" description="Days present over school days, from the Attendance tab.">
        {data.attendance.length === 0 ? (
          <p className="m-0 text-body text-muted">No attendance recorded yet.</p>
        ) : (
          <>
            <PercentBars items={data.attendance.map((m) => ({ key: `${m.year}-${m.month}`, label: monthLabel(m), value: m.rate }))} />
            <ReportTable
              caption="Attendance per month"
              head={["Month", "School days", "Students recorded", "Attendance"]}
              rows={data.attendance.map((m) => ({ key: `${m.year}-${m.month}`, name: monthLabel(m), cells: [m.schoolDays, m.recorded, percent(m.rate)] }))}
            />
            <p className="m-0 text-body">
              {lowAttendance.length === 0 ? "No student is under 80%." : `Under 80%: ${lowAttendance.map((st) => `${st.name} (${percent(st.attendance)})`).join(", ")}.`}
            </p>
          </>
        )}
      </Section>

      <CompareSections roomId={roomId} />
    </div>
  );
}

function CompareSections({ roomId }: { roomId: string }) {
  const reports = useClassReports();
  const name = (c: ClassReportSummary) => [c.subjectCode, c.subjectName, c.sectionName].filter(Boolean).join(" · ");
  return (
    <Section id="report-compare" title="Compare with my other sections" description="Your current classes side by side.">
      {reports.isPending ? (
        <p role="status" className="m-0 text-body text-muted">Loading your classes…</p>
      ) : reports.isError || !reports.data ? (
        <p className="m-0 text-body text-muted">{describeApiError(reports.error).title}</p>
      ) : reports.data.length < 2 ? (
        <p className="m-0 text-body text-muted">You teach one class this term, so there is nothing to compare.</p>
      ) : (
        <>
          <p className="m-0 text-body font-semibold">Class standing so far</p>
          <PercentBars highlight={roomId} items={reports.data.map((c) => ({ key: c.classId, label: c.sectionName ?? name(c), value: c.summary.average }))} />
          <ReportTable
            caption="Your classes side by side"
            head={["Class", "Students", "Standing so far", `At ${reports.data[0]!.passingGrade} or above`, "Work handed in", "Attendance", "At risk"]}
            rows={reports.data.map((c) => ({
              key: c.classId,
              name: <>{name(c)}{c.classId === roomId && <span className="font-normal text-muted"> (this class)</span>}</>,
              cells: [c.summary.students, percent(c.summary.average), percent(c.summary.passRate), percent(c.summary.completion), percent(c.summary.attendanceRate), c.summary.atRisk],
            }))}
          />
        </>
      )}
    </Section>
  );
}
