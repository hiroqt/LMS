import { Cake } from "lucide-react";
import { useState } from "react";
import { DateTile } from "../../../shared/components/DateTile";
import { ListRow, RowList } from "../../../shared/components/ListRow";
import { LoadError, Loading } from "../../../shared/components/LoadState";
import { Panel } from "../../../shared/components/Panel";
import { StaleNote } from "../../../shared/components/schoolNews/StaleNote";
import { dayOf, isSameDay } from "../../../shared/api/schoolNews";
import { useBirthdays } from "../../../shared/hooks/useSchoolNews";
import { formatDay } from "../../../shared/lib/format";
import { Badge } from "../../../shared/ui/Badge";
import { useInstructorSession } from "../hooks/useInstructorSession";

/** Employees of the instructor's branch with a birthday this week, from ISMS (D-107). Never shown to students. */
export function BirthdaysPanel({ className }: { className?: string }) {
  const { instructorId } = useInstructorSession();
  const week = useBirthdays({ id: instructorId, role: "instructor" });
  const { weekStart, weekEnd, items = [], available } = week.data ?? {};
  const [today] = useState(() => new Date());

  let body;
  if (week.isPending) body = <Loading label="Loading birthdays" />;
  else if (week.isError) body = <LoadError error={week.error} what="Birthdays" onRetry={() => void week.refetch()} />;
  else if (!items.length) {
    body = <p className="m-0 text-body text-muted">{available ? "No birthdays in your branch this week." : "This LMS is not connected to the school’s birthdays in ISMS."}</p>;
  } else {
    body = (
      <RowList label="Birthdays this week">
        {items.map((person, index) => (
          <ListRow
            key={`${person.date}-${person.name}-${index}`}
            lead={<DateTile date={dayOf(person.date)} />}
            title={person.name}
            meta={[person.position, person.department].filter(Boolean).join(" · ") || undefined}
            trail={isSameDay(dayOf(person.date), today) ? <Badge tone="brand">Today</Badge> : undefined}
          />
        ))}
      </RowList>
    );
  }

  return (
    <Panel
      id="birthdays"
      icon={<Cake />}
      title="Birthdays this week"
      description={weekStart && weekEnd ? `${formatDay(dayOf(weekStart))} to ${formatDay(dayOf(weekEnd))}` : undefined}
      className={className}
    >
      <StaleNote data={week.data} />
      {body}
    </Panel>
  );
}
