import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { academicEvents } from "../../../data.js";
import { DateTile } from "../../../shared/components/DateTile";
import { ListRow, RowList } from "../../../shared/components/ListRow";
import { MonthGrid } from "../../../shared/components/MonthGrid";
import { SectionHeading } from "../../../shared/components/SectionHeading";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { inMonth } from "../../../shared/lib/calendar";
import { formatMonth, formatTime } from "../../../shared/lib/format";
import type { SchoolEvent } from "../../../shared/lib/schoolNews";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { IconButton } from "../../../shared/ui/IconButton";
import { calendarEntries, subjectOf } from "../api/selectors";
import { useGuardedNavigate } from "../hooks/useGuardedNavigate";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { instructorPaths, monthParam } from "../paths";

const events = academicEvents as SchoolEvent[];

/** The month in `?month=YYYY-MM`, or the current month when it is missing or not a month. */
function monthFrom(value: string | null, now: number): Date {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  const month = match ? Number(match[2]) - 1 : -1;
  if (match && month >= 0 && month <= 11) return new Date(Number(match[1]), month, 1);
  const today = new Date(now);
  return new Date(today.getFullYear(), today.getMonth(), 1);
}

/**
 * The instructor's academic calendar (D-088): a whole month of school dates and the deadlines in
 * their classes, beside that month's list. The Overview shows only the next few dates and links here.
 */
export default function CalendarPage() {
  const navigate = useGuardedNavigate();
  const [params, setParams] = useSearchParams();
  const { store, rooms } = useInstructorWorkspace();
  const [now] = useState(Date.now);
  const month = monthFrom(params.get("month"), now);
  const current = monthFrom(null, now);
  const isCurrent = month.getTime() === current.getTime();
  const entries = inMonth(calendarEntries(store, rooms, events), month);
  const deadlines = entries.filter((item) => item.kind === "deadline").length;

  const showMonth = (next: Date) => {
    const query = new URLSearchParams(params);
    if (next.getTime() === current.getTime()) query.delete("month");
    else query.set("month", monthParam(next));
    setParams(query, { replace: true });
  };
  const classLabel = (classroomId?: string) => {
    const room = rooms.find((item) => item.id === classroomId);
    return subjectOf(store, room)?.title ?? "Class";
  };

  return (
    <>
      <PageHeader
        title="Academic calendar"
        description="School dates and the deadlines in your classes, a month at a time."
        actions={
          <>
            {!isCurrent && <Button variant="secondary" onClick={() => showMonth(current)}>This month</Button>}
            <div role="group" aria-label="Calendar month navigation" className="flex items-center gap-1 rounded-card border border-line bg-surface p-1">
              <IconButton label="Previous month" onClick={() => showMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft /></IconButton>
              <strong aria-live="polite" className="min-w-36 text-center font-sans text-body font-semibold">{formatMonth(month)}</strong>
              <IconButton label="Next month" onClick={() => showMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight /></IconButton>
            </div>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-6">
        <Card className="p-3 sm:p-4">
          <MonthGrid month={month} entries={entries} now={now} label={`${formatMonth(month)} academic calendar`} size="full" />
        </Card>
        <section aria-labelledby="calendar-agenda" className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4 font-sans text-ink sm:p-5">
          <SectionHeading
            id="calendar-agenda"
            icon={<CalendarDays />}
            title={formatMonth(month)}
            description={`${entries.length - deadlines} academic ${entries.length - deadlines === 1 ? "date" : "dates"} · ${deadlines} class ${deadlines === 1 ? "deadline" : "deadlines"}`}
          />
          {entries.length ? (
            // Deadlines open their class's Classwork; school dates are read-only (C-015).
            <RowList>
              {entries.map((item) =>
                item.kind === "deadline" ? (
                  <ListRow
                    key={item.id}
                    lead={<DateTile date={item.date} />}
                    title={item.title}
                    meta={`${classLabel(item.classroomId)} · ${item.category} · due ${formatTime(item.date)}`}
                    onOpen={() => item.classroomId && navigate(instructorPaths.classPage(item.classroomId, "Classwork"))}
                  />
                ) : (
                  <ListRow key={item.id} lead={<DateTile date={item.date} />} title={item.title} meta={`${item.category} · Academic date`} />
                ),
              )}
            </RowList>
          ) : (
            <p className="m-0 rounded-card border border-dashed border-line-strong p-4 text-body text-muted">Nothing is scheduled in {formatMonth(month)}.</p>
          )}
        </section>
      </div>
    </>
  );
}
