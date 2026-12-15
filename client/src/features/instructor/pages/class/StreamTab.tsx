import { ArrowRight, BookOpen, CalendarDays, ClipboardList, FileText } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../../shared/ui/Button";
import { Card } from "../../../../shared/ui/Card";
import { classWork, publishedWork } from "../../api/selectors";
import { AnnouncementsTab } from "./AnnouncementsTab";
import { dueLabel } from "./classUtils";
import type { ClassTabProps } from "./shared";

/**
 * The class's stream (D-084): its announcements and the form to post one, then recent work and
 * materials, with what is coming up and the class's details beside them.
 */
export function StreamTab(props: ClassTabProps & { compose?: boolean }) {
  const { room, subject, content, goTab, compose = false } = props;
  const [now] = useState(Date.now);
  const work = classWork(content);
  const upcoming = publishedWork(content).filter((item) => item.dueAt && new Date(item.dueAt).getTime() >= now).slice(0, 4);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        {/* Create › Announcement opens the form; closing it drops the request from the URL. */}
        <AnnouncementsTab {...props} key={compose ? "compose" : "stream"} startOpen={compose} onClosed={compose ? () => goTab("Stream") : undefined} />
        {work.slice(0, 3).map((item) => (
          <Card key={item.id} className="flex items-start gap-3 p-4">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-accent-100 text-accent-700"><ClipboardList className="size-5" /></span>
            <div className="flex flex-1 flex-col gap-1">
              <strong className="text-body font-semibold">{item.kind}{item.draft ? " · Draft" : ""} · {item.title}</strong>
              <span className="text-body text-muted">{dueLabel(item.dueAt)} · {item.points} points</span>
              <Button variant="ghost" className="-ml-4 self-start" onClick={() => goTab("Classwork")}>View classwork<ArrowRight aria-hidden className="size-4" /></Button>
            </div>
          </Card>
        ))}
        {content.materials.slice(0, 2).map((item) => (
          <Card key={item.id} className="flex items-start gap-3 p-4">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-info-soft text-info"><FileText className="size-5" /></span>
            <div className="flex flex-1 flex-col gap-1">
              <strong className="text-body font-semibold">Material · {item.title}</strong>
              <span className="text-body text-muted">{item.kind ?? "Class material"}</span>
              <Button variant="ghost" className="-ml-4 self-start" onClick={() => goTab("Modules")}>View modules<ArrowRight aria-hidden className="size-4" /></Button>
            </div>
          </Card>
        ))}
      </div>
      <aside aria-label="Class information" className="flex flex-col gap-4">
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="m-0 flex items-center gap-2 font-sans text-card-title font-semibold"><CalendarDays aria-hidden className="size-4 text-primary-700" />Upcoming</h2>
          {upcoming.length ? (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {upcoming.map((item) => (
                <li key={item.id} className="flex flex-col rounded-control px-2 py-1.5">
                  <span className="text-body font-medium">{item.title}</span>
                  <span className="text-body text-muted">Due {dueLabel(item.dueAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-body text-muted">Nothing due soon.</p>
          )}
          <Button variant="ghost" className="self-start" onClick={() => goTab("Classwork")}>View classwork<ArrowRight aria-hidden className="size-4" /></Button>
        </Card>
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="m-0 flex items-center gap-2 font-sans text-card-title font-semibold"><BookOpen aria-hidden className="size-4 text-primary-700" />About this class</h2>
          <p className="m-0 text-body">{subject?.description ?? "Course information and resources for this classroom."}</p>
          <p className="m-0 text-body text-muted">{content.students.length} students{room.term ? ` · ${room.term}` : ""}</p>
          {room.schedule && <p className="m-0 text-body text-muted">Schedule <strong className="font-semibold text-ink">{room.schedule}</strong></p>}
          {room.source === "isms" && <p className="m-0 text-body text-muted">This class and its class list come from ISMS.</p>}
          {room.enrollmentCode && <p className="m-0 text-body text-muted">Class code <strong className="font-semibold text-ink">{room.enrollmentCode}</strong></p>}
        </Card>
      </aside>
    </div>
  );
}
