import { ArrowRight, BookOpen, CalendarDays, ClipboardCheck, Inbox, Info, Layers, Megaphone } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { DateTile } from "../../../shared/components/DateTile";
import { FocusTile } from "../../../shared/components/FocusTile";
import { InitialsAvatar, ListRow, RowList } from "../../../shared/components/ListRow";
import { Panel } from "../../../shared/components/Panel";
import { PanelLink } from "../../../shared/components/PanelLink";
import { SummaryStrip } from "../../../shared/components/SummaryStrip";
import { DashboardHeader } from "../../../shared/layout/DashboardHeader";
import { cn } from "../../../shared/lib/cn";
import { formatDay, formatFullDate, formatTime } from "../../../shared/lib/format";
import { greeting } from "../../../shared/lib/greeting";
import { classTones, onFillFocus } from "../../../shared/lib/tones";
import { Button } from "../../../shared/ui/Button";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { calendarEntries, subjectOf, yearLevels, yearOf } from "../api/selectors";
import { InstructorClassList } from "../components/InstructorClassList";
import { YearFilter } from "../components/YearFilter";
import { useInstructorSession } from "../hooks/useInstructorSession";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { instructorPaths } from "../paths";
import { MyMeetingsPanel } from "../../meet";

/** How many coming deadlines the Overview lists; the Calendar page has the rest (D-088, D-090, D-104). */
const UPCOMING_DEADLINES = 6;
/** How many of the latest teacher announcements the Overview lists (D-090). */
const ANNOUNCEMENTS = 5;

/**
 * A panel's list that scrolls inside the panel when the Overview is capped to the screen (D-088).
 * `relative` keeps the absolutely positioned `sr-only` text inside it (DateTile's full date):
 * without it that text escapes the clipping and makes the page scroll (L-125).
 */
const panelScroll = "relative -mx-1 min-h-0 flex-1 overflow-y-auto rounded-control px-1 focus-visible:outline-3 focus-visible:outline-focus";

function Overview() {
  const navigate = useNavigate();
  const { store, rooms, queue } = useInstructorWorkspace();
  const { instructorId } = useInstructorSession();
  const [year, setYear] = useState<number | "all">("all");
  const [now] = useState(Date.now);
  const visible = year === "all" ? rooms : rooms.filter((room) => yearOf(room) === year);
  const activeAssessments = store.exams.filter((item) => item.status !== "inactive" && rooms.some((room) => room.id === item.classroomId)).length;
  // One piece of work opens where it is graded (the class page sends it on, D-096); with none
  // chosen, the first class with work waiting opens on To review.
  const openReview = (id?: string) => {
    const item = id ? queue.find((entry) => entry.id === id) : queue[0];
    const room = item?.classroomId ?? rooms[0]?.id;
    if (room) navigate(instructorPaths.classPage(room, "Submissions", { review: id ? item?.id : undefined }));
  };
  const classLabel = (classroomId?: string) => subjectOf(store, rooms.find((room) => room.id === classroomId))?.title ?? "Class";
  const roomIds = new Set(rooms.map((room) => room.id));
  const announcements = (store.announcements ?? []).filter((item) => roomIds.has(item.classroomId) && item.status !== "inactive").sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const next = queue[0];
  // Class deadlines from today on. ISMS sends no school calendar, so there are no school dates (D-104).
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const upcoming = calendarEntries(store, rooms).filter((item) => item.date.getTime() >= startOfToday).slice(0, UPCOMING_DEADLINES);

  return (
    // A bento grid (D-026, D-066). On wide screens it is capped to the screen's height so the whole
    // Overview shows without scrolling: the focus row keeps its size and the panels below share
    // the rest, each list scrolling inside its panel when it is longer (D-088).
    <div className="grid grid-cols-1 gap-3 sm:gap-4 @4xl:max-h-[max(28rem,calc(100dvh-14rem))] @4xl:grid-cols-12 @4xl:grid-rows-[auto_minmax(0,1fr)]">
      {/* Compact (D-090): tight padding, so the top row is only as tall as its content. */}
      <FocusTile id="review-queue" icon={<Inbox />} title="Review queue" className="gap-2 p-4 @4xl:col-span-4 sm:p-4">
        {/* The status sits right under the heading, the button under it (D-090). */}
        <div className="flex flex-col items-start gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            {queue.length ? (
              <>
                <p className="m-0 flex flex-wrap items-baseline gap-x-2">
                  <strong className="text-display font-semibold tabular-nums">{queue.length}</strong>
                  <span className="text-card-title font-semibold">{queue.length === 1 ? "submission is waiting for a grade" : "submissions are waiting for a grade"}</span>
                </p>
                {next && <p className="m-0 text-body text-primary-100">Next: {next.student?.firstName ?? "Student"} {next.student?.lastName ?? ""} · {next.title}</p>}
              </>
            ) : (
              <p className="m-0 text-card-title font-semibold">Your review queue is clear.</p>
            )}
          </div>
          {/* Opens a class's Submissions, so it needs a class to open. */}
          {rooms.length > 0 && <Button variant="secondary" className={onFillFocus} onClick={() => openReview()}>Review student work<ArrowRight aria-hidden className="size-4" /></Button>}
        </div>
      </FocusTile>
      {/*
        Beside the Review queue (D-090). h-0 + min-h-full: the panel takes the row's height without
        setting it, so a long list scrolls here instead of making the top row taller.
      */}
      <Panel
        id="teacher-announcements"
        className="min-h-0 gap-2 p-4 @4xl:col-span-5 @4xl:h-0 @4xl:min-h-full sm:p-4"
        icon={<Megaphone />}
        title="Teacher announcements"
        count={announcements.length}
      >
        {announcements.length ? (
          <RowList className={panelScroll}>
            {announcements.slice(0, ANNOUNCEMENTS).map((item) => (
              <ListRow
                key={item.id}
                className="[&>*]:py-2"
                onOpen={() => navigate(instructorPaths.classPage(item.classroomId, "Announcements"))}
                title={item.title}
                meta={`${classLabel(item.classroomId)} · ${formatDay(item.createdAt)}`}
              />
            ))}
          </RowList>
        ) : (
          <p className="m-0 rounded-card border border-dashed border-line-strong px-3 py-2 text-body text-muted">No class announcements yet. Post one from a class’s Stream.</p>
        )}
      </Panel>
      {/* Stacked, each one short line with its number centered on the right, so the card has no blank space (D-090). */}
      <SummaryStrip
        className="grid-cols-1 @4xl:col-span-3"
        size="compact"
        label="Summary"
        items={[
          // Cells are narrow on small phones, so each has a short label from its full one (L-105).
          { icon: <Inbox />, tone: classTones[1], value: queue.length, label: "Awaiting review", shortLabel: "Review", note: queue.length ? "Submitted work without a grade" : "Nothing to grade", onOpen: queue.length ? () => openReview() : undefined },
          { icon: <ClipboardCheck />, tone: classTones[2], value: activeAssessments, label: "Active assessments", shortLabel: "Assessments", note: `Across ${rooms.length} ${rooms.length === 1 ? "classroom" : "classrooms"}` },
        ]}
      />

      {/* Three equal columns under the focus row: classes | meetings and review | calendar. */}
      {/* No "All classrooms" link (D-090): My classes is reached from a class page's breadcrumb. */}
      <Panel id="classes-in-progress" className="min-h-0 @4xl:col-span-4" icon={<Layers />} title="Classes in progress">
        {rooms.length ? (
          <>
            <YearFilter levels={yearLevels(rooms)} selected={year} onSelect={setYear} />
            {/* The cards are buttons, so Tab reaches and scrolls to each one; the wrapper needs no focus. */}
            <div className={cn(panelScroll, "flex flex-col py-1")}>
              <InstructorClassList tile store={store} rooms={visible} onOpen={(room) => navigate(instructorPaths.classPage(room.id))} />
            </div>
          </>
        ) : (
          <EmptyState className="flex-1 justify-center" icon={<BookOpen />} title="No classes yet" description="Your classes for this term appear here." />
        )}
      </Panel>
      <div className="flex min-h-0 min-w-0 flex-col gap-3 sm:gap-4 @4xl:col-span-4">
        <MyMeetingsPanel
          className="max-h-[50%] min-h-0 shrink-0"
          listClassName={panelScroll}
          viewer={{ id: instructorId, role: "instructor" }}
          onJoin={(item) => navigate(instructorPaths.meeting(item.meeting.classId, item.meeting.id))}
          onOpenClass={(item) => navigate(instructorPaths.classPage(item.meeting.classId, "Meetings"))}
        />
        <Panel
          id="needs-review"
          className="min-h-0 flex-1"
          icon={<Inbox />}
          title="Needs your review"
          count={queue.length}
        >
          {queue.length ? (
            <RowList className={panelScroll}>
              {queue.slice(0, 3).map((item) => (
                <ListRow
                  key={item.id}
                  onOpen={() => openReview(item.id)}
                  chevron={false}
                  lead={<InitialsAvatar firstName={item.student?.firstName} lastName={item.student?.lastName} />}
                  title={`${item.student?.firstName ?? "Student"} ${item.student?.lastName ?? ""}`.trim()}
                  meta={`${item.title} · ${item.kind === "activity" ? "Assignment" : "Assessment"}`}
                  trail={<span className="shrink-0 text-body font-semibold text-primary-700">Review</span>}
                />
              ))}
            </RowList>
          ) : (
            <EmptyState className="flex-1 justify-center" icon={<ClipboardCheck />} title="Your review queue is clear" description="New work will appear here after students submit." />
          )}
        </Panel>
      </div>
      <Panel
        id="upcoming-deadlines"
        className="min-h-0 @4xl:col-span-4"
        icon={<CalendarDays />}
        title="Upcoming deadlines"
        description="Published work in your classes"
        action={<PanelLink onClick={() => navigate(instructorPaths.calendar())}>Calendar</PanelLink>}
      >
        {upcoming.length ? (
          // Each deadline opens its class's Classwork (D-104).
          <RowList label="Upcoming deadlines" className={panelScroll}>
            {upcoming.map((item) => (
              <ListRow
                key={item.id}
                lead={<DateTile date={item.date} />}
                title={item.title}
                meta={`${classLabel(item.classroomId)} · ${item.category} · due ${formatTime(item.date)}`}
                onOpen={() => item.classroomId && navigate(instructorPaths.classPage(item.classroomId, "Classwork"))}
              />
            ))}
          </RowList>
        ) : (
          <p className="m-0 rounded-card border border-dashed border-line-strong p-4 text-body text-muted">No deadlines are coming up. Work you publish with a due date appears here.</p>
        )}
      </Panel>
    </div>
  );
}

/**
 * The Instructor dashboard: one Overview, with no News view (D-090). With no classes it keeps its
 * panels, each with its own empty state, under a note on where classes come from (D-104).
 */
export default function OverviewPage() {
  const [now] = useState(Date.now);
  // The ISMS term name of the instructor's classes; no week number, since ISMS sends no term dates (D-104).
  const { instructors, instructor, rooms, term } = useInstructorWorkspace();
  const { setInstructorId } = useInstructorSession();

  return (
    <>
      <DashboardHeader
        meta={<>{formatFullDate(now)}{term && <> · {term}</>}</>}
        title={`${greeting(now)}, ${instructor.firstName}`}
        controls={
          instructors.length > 1 && (
            <label className="flex flex-col gap-1 font-sans text-body text-muted">
              Viewing instructor
              <select
                aria-label="Choose demo instructor"
                value={instructor.id}
                onChange={(event) => setInstructorId(event.target.value)}
                className="min-h-touch rounded-control border border-line-strong bg-surface px-3 text-body-lg text-ink focus-visible:outline-3 focus-visible:outline-focus"
              >
                {instructors.map((item) => <option key={item.id} value={item.id}>{item.firstName} {item.lastName}</option>)}
              </select>
            </label>
          )
        }
      />
      {!rooms.length && (
        <p role="status" className="m-0 mb-3 flex items-start gap-3 rounded-card border border-line-strong bg-surface p-4 font-sans text-body text-ink sm:mb-4">
          <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-primary-700" />
          <span className="flex flex-col gap-0.5">
            <strong className="font-semibold">No classes are assigned to you this term</strong>
            <span className="text-muted">Classes come from ISMS. Once the registrar schedules a class for you, it appears here within about 15 minutes.</span>
          </span>
        </p>
      )}
      <Overview />
    </>
  );
}
