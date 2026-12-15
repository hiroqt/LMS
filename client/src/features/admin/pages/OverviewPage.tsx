import { Activity, BookOpen, CalendarDays, ChartNoAxesColumn, ClipboardCheck, FileText, GraduationCap, ListChecks, PlugZap, School, Search, UserRound, UsersRound, Zap } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { FocusTile } from "../../../shared/components/FocusTile";
import { IconTile, ListRow, RowList } from "../../../shared/components/ListRow";
import { Panel } from "../../../shared/components/Panel";
import { PanelLink } from "../../../shared/components/PanelLink";
import { SummaryStrip } from "../../../shared/components/SummaryStrip";
import { DashboardHeader } from "../../../shared/layout/DashboardHeader";
import { cn } from "../../../shared/lib/cn";
import { formatFullDate } from "../../../shared/lib/format";
import { greeting } from "../../../shared/lib/greeting";
import { classTones, onFillFocus } from "../../../shared/lib/tones";
import { Badge } from "../../../shared/ui/Badge";
import { Field, Select } from "../../../shared/ui/Field";
import type { AdminDay, IntegrationStatus } from "../api/types";
import { CountBars } from "../components/CountBars";
import { LoadError, Loading } from "../../../shared/components/LoadState";
import { SourceNote } from "../components/SourceNote";
import { useAdminIdentity } from "../hooks/useAdminIdentity";
import { useAdminActivity, useAdminAnalytics, useAdminIntegrations, useAdminSummary } from "../hooks/useAdminQueries";
import { barsOf, totalOf } from "../lib/bars";
import { categoryName, percent, plural, roleName, when } from "../lib/format";
import { adminPaths } from "../paths";

const ranges = [
  [7, "Last 7 days"],
  [30, "Last 30 days"],
] as const;

const statusBadge: Record<IntegrationStatus, { tone: "success" | "warning" | "danger" | "neutral"; label: string }> = {
  ok: { tone: "success", label: "Working" },
  warning: { tone: "warning", label: "Check" },
  down: { tone: "danger", label: "Not working" },
  off: { tone: "neutral", label: "Off" },
};

/** A quick action on the green tile: icon over label, the first one filled white (D-066). */
function ActionTile({ icon, primary = false, onClick, children }: { icon: ReactNode; primary?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-touch flex-col items-start justify-between gap-2 rounded-control border p-3 text-left font-sans text-body font-semibold transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 motion-reduce:transition-none sm:p-4 [&>svg]:size-5",
        primary ? "border-surface bg-surface text-primary-800 hover:bg-primary-50 [&>svg]:text-primary-700" : "border-primary-500 bg-transparent text-white hover:bg-primary-800 [&>svg]:text-primary-200",
        onFillFocus,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/** One learning figure: the number, what it is, and the count behind it. */
function Figure({ value, label, note }: { value: string; label: string; note: string }) {
  return (
    <li className="flex flex-col gap-0.5 rounded-control bg-canvas p-3 font-sans">
      <strong className="text-section font-semibold tabular-nums text-ink">{value}</strong>
      <span className="text-body font-medium text-ink">{label}</span>
      <span className="text-body text-muted">{note}</span>
    </li>
  );
}

const posted = (day: AdminDay) => day.materials + day.coursework + day.announcements;
const system = (day: AdminDay) => day.signIns + day.changes;

/**
 * The Admin dashboard (D-066, D-105): the four totals, then course, student and system activity,
 * learning analytics and integration status. Every number is read from the LMS API; a section
 * that cannot load says so instead of showing a stand-in.
 */
export default function OverviewPage() {
  const navigate = useNavigate();
  const { firstName } = useAdminIdentity();
  const [now] = useState(Date.now);
  const [days, setDays] = useState<number>(7);
  const summary = useAdminSummary();
  const activity = useAdminActivity(days);
  const analytics = useAdminAnalytics();
  const integrations = useAdminIntegrations();

  const totals = summary.data?.totals;
  const users = summary.data?.activeUsers;
  const whole = summary.data?.source === "isms";
  const series = activity.data?.series ?? [];
  const period = days === 7 ? "the last 7 days" : "the last 30 days";
  const value = (count: number | undefined) => (count === undefined ? "—" : count.toLocaleString());

  return (
    <>
      <DashboardHeader
        meta={`${formatFullDate(now)} · ${summary.data ? (summary.data.term ?? "No open term in ISMS") : "Loading the term"}`}
        title={`${greeting(now)}, ${firstName}`}
        controls={
          <Field label="Activity period" className="@3xl:w-56">
            <Select value={days} onChange={(event) => setDays(Number(event.target.value))}>
              {ranges.map(([count, label]) => <option key={count} value={count}>{label}</option>)}
            </Select>
          </Field>
        }
      />
      <SourceNote data={summary.data} />

      <div className="grid grid-cols-1 gap-3 sm:gap-4 @4xl:grid-cols-12">
        <FocusTile id="quick-actions" icon={<Zap />} title="Quick actions" className="@4xl:col-span-5">
          <div role="group" aria-label="Administrative actions" className="grid flex-1 auto-rows-fr grid-cols-2 gap-2">
            <ActionTile primary icon={<Search aria-hidden />} onClick={() => navigate(adminPaths.users())}>Find a person</ActionTile>
            <ActionTile icon={<School aria-hidden />} onClick={() => navigate(adminPaths.courses())}>Open classes</ActionTile>
            <ActionTile icon={<ClipboardCheck aria-hidden />} onClick={() => navigate(adminPaths.audit)}>Read the audit log</ActionTile>
            <ActionTile icon={<FileText aria-hidden />} onClick={() => navigate(adminPaths.reports)}>Download a report</ActionTile>
          </div>
        </FocusTile>
        {summary.isError ? (
          <div className="@4xl:col-span-7"><LoadError error={summary.error} what="The totals" onRetry={() => void summary.refetch()} /></div>
        ) : (
          <SummaryStrip
            className="@4xl:col-span-7"
            label="Totals"
            items={[
              {
                icon: <UsersRound />, tone: classTones[0] ?? "", value: value(totals?.students), label: "Total students",
                note: totals ? (whole ? `${totals.studentsEnrolledThisTerm.toLocaleString()} enrolled this term` : "On LMS class lists this term") : "From ISMS",
                name: `${value(totals?.students)} Total students. View students`, onOpen: () => navigate(adminPaths.users("students")),
              },
              {
                icon: <GraduationCap />, tone: classTones[1] ?? "", value: value(totals?.faculty), label: "Total faculty",
                note: totals ? (whole ? `${totals.teachingThisTerm.toLocaleString()} teaching this term` : "Teaching an LMS class this term") : "From ISMS",
                name: `${value(totals?.faculty)} Total faculty. View staff`, onOpen: () => navigate(adminPaths.users("staff")),
              },
              {
                icon: <School />, tone: classTones[2] ?? "", value: value(totals?.activeCourses), label: "Active courses",
                note: totals ? `${totals.lmsClasses.toLocaleString()} synced to the LMS` : "Classes this term",
                name: `${value(totals?.activeCourses)} Active courses. View classes`, onOpen: () => navigate(adminPaths.courses()),
              },
              {
                icon: <UserRound />, tone: classTones[3] ?? "", value: value(users?.month), label: "Active users",
                note: users ? `In 30 days · ${users.now.toLocaleString()} signed in now` : "Signed in within 30 days",
                name: `${value(users?.month)} Active users. View people who signed in`, onOpen: () => navigate(adminPaths.users("signed-in")),
              },
            ]}
          />
        )}

        {/* Two columns that each stack at their own height (D-106): the wide one has course activity,
            the classes with the lowest hand-in rate, recent activity, then system and student activity;
            the narrow one has integration status and learning analytics. A panel with nothing to show is
            one line, never stretched to its neighbour. */}
        <div className="flex min-w-0 flex-col gap-3 sm:gap-4 @4xl:col-span-8 @4xl:self-start">
          <Panel
            id="course-activity"
            icon={<BookOpen />}
            title="Course activity"
            count={activity.data ? totalOf(series, posted) : undefined}
            description={`Materials, coursework and announcements posted in ${period}.`}
            action={<PanelLink onClick={() => navigate(adminPaths.courses())}>View classes</PanelLink>}
          >
            {activity.isError ? <LoadError error={activity.error} what="Course activity" onRetry={() => void activity.refetch()} /> : !activity.data ? <Loading label="Loading course activity" /> : (
              <>
                <CountBars label={`Items posted, ${period}`} bars={barsOf(series, posted)} unit="items posted" empty={`Nothing was posted in ${period}.`} />
                {activity.data.classes.length > 0 && (
                  <RowList label="Busiest classes">
                    {activity.data.classes.slice(0, 3).map((room) => (
                      <ListRow
                        key={room.classId}
                        lead={<IconTile><BookOpen /></IconTile>}
                        title={room.name}
                        meta={[room.section, room.instructor].filter(Boolean).join(" · ")}
                        trail={<span className="shrink-0 text-right text-body text-muted">{plural(room.newContent, "item")} posted<br />{plural(room.submissions, "submission")}</span>}
                      />
                    ))}
                  </RowList>
                )}
              </>
            )}
          </Panel>

          <Panel
            id="attention-heading"
            icon={<School />}
            title="Classes with the lowest hand-in rate"
            description="Classes with published coursework, lowest first."
          >
            {analytics.isError ? <LoadError error={analytics.error} what="The class figures" onRetry={() => void analytics.refetch()} /> : !analytics.data ? <Loading label="Loading class figures" /> : analytics.data.byClass.length === 0 ? (
              <p className="m-0 text-body text-muted">No class has published coursework yet.</p>
            ) : (
              <RowList label="Classes with the lowest hand-in rate">
                {analytics.data.byClass.slice(0, 5).map((room) => (
                  <ListRow
                    key={room.classId}
                    lead={<IconTile><School /></IconTile>}
                    title={room.name}
                    meta={`${[room.section, room.instructor].filter(Boolean).join(" · ")} · ${plural(room.students, "student")}`}
                    trail={<span className="shrink-0 text-right text-body"><strong className="font-semibold tabular-nums">{percent(room.submissionRate)}</strong> handed in<br /><span className="text-muted">{room.awaitingGrading.toLocaleString()} to grade</span></span>}
                  />
                ))}
              </RowList>
            )}
          </Panel>

          <Panel
            id="recent-heading"
            icon={<CalendarDays />}
            title="Recent activity"
            description="The latest audit records. Who and what, never the content."
            action={<PanelLink onClick={() => navigate(adminPaths.audit)}>Audit logs</PanelLink>}
          >
            {activity.isError ? <LoadError error={activity.error} what="Recent activity" onRetry={() => void activity.refetch()} /> : !activity.data ? <Loading label="Loading recent activity" /> : activity.data.recent.length === 0 ? (
              <p className="m-0 text-body text-muted">Nothing has been recorded yet. Sign-ins and changes appear here as they happen.</p>
            ) : (
              <RowList label="Recent activity">
                {activity.data.recent.slice(0, 5).map((event) => (
                  <ListRow
                    key={event.id}
                    title={event.summary}
                    meta={`${event.actorName} (${roleName(event.actorRole)}) · ${categoryName(event.category)} · ${when(event.at)}`}
                  />
                ))}
              </RowList>
            )}
          </Panel>

          {/* System activity and student activity share equal columns; they stack on narrow screens. */}
          <div className="grid grid-cols-1 gap-3 sm:gap-4 @4xl:grid-cols-2">
            <Panel id="system-activity" icon={<Activity />} title="System activity" count={activity.data ? totalOf(series, system) : undefined} description={`Sign-ins and recorded changes in ${period}.`}>
              {activity.isError ? <LoadError error={activity.error} what="System activity" onRetry={() => void activity.refetch()} /> : !activity.data ? <Loading label="Loading system activity" /> : (
                <>
                  <CountBars label={`Sign-ins and changes, ${period}`} bars={barsOf(series, system)} unit="sign-ins and changes" empty={`No sign-ins or changes were recorded in ${period}.`} />
                  <p className="m-0 text-body text-muted">{plural(totalOf(series, (day) => day.signIns), "sign-in")} · {plural(totalOf(series, (day) => day.changes), "change")}</p>
                </>
              )}
            </Panel>

            <Panel id="student-activity" icon={<ListChecks />} title="Student activity" count={activity.data ? totalOf(series, (day) => day.submissions) : undefined} description={`Work handed in during ${period}.`}>
              {activity.isError ? <LoadError error={activity.error} what="Student activity" onRetry={() => void activity.refetch()} /> : !activity.data ? <Loading label="Loading student activity" /> : (
                <>
                  <CountBars label={`Work handed in, ${period}`} bars={barsOf(series, (day) => day.submissions)} unit="submissions" empty={`No work was handed in during ${period}.`} />
                  <p className="m-0 text-body text-muted">{plural(totalOf(series, (day) => day.comments), "student comment")} · busiest day: {plural(Math.max(0, ...series.map((day) => day.studentsSubmitting)), "student")} handing in</p>
                </>
              )}
            </Panel>
          </div>
        </div>

        {/* Integration status and learning analytics stack in the narrow column, so the column has no
            gap that the wide column's height would leave (D-106). */}
        <div className="flex min-w-0 flex-col gap-3 sm:gap-4 @4xl:col-span-4 @4xl:self-start">
          <Panel id="integration-status" icon={<PlugZap />} title="Integration status" description={integrations.data ? `Checked ${when(integrations.data.checkedAt)}.` : undefined}>
            {integrations.isError ? <LoadError error={integrations.error} what="Integration status" onRetry={() => void integrations.refetch()} /> : !integrations.data ? <Loading label="Checking integrations" lines={5} /> : (
              <ul className="m-0 flex flex-1 list-none flex-col divide-y divide-line p-0">
                {integrations.data.items.map((item) => (
                  <li key={item.key} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
                    <span className="flex items-center justify-between gap-2">
                      <strong className="text-body font-semibold">{item.name}</strong>
                      <Badge tone={statusBadge[item.status].tone}>{statusBadge[item.status].label}</Badge>
                    </span>
                    <span className="text-body text-muted">{item.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            id="learning-analytics"
            icon={<ChartNoAxesColumn />}
            title="Learning analytics"
            description="Published coursework in this term's classes."
            action={<PanelLink onClick={() => navigate(adminPaths.reports)}>Reports</PanelLink>}
          >
            {analytics.isError ? <LoadError error={analytics.error} what="Learning analytics" onRetry={() => void analytics.refetch()} /> : !analytics.data ? <Loading label="Loading learning analytics" lines={4} /> : analytics.data.publishedCoursework === 0 ? (
              <p className="m-0 flex-1 text-body text-muted">No coursework has been published in this term's classes yet, so there is nothing to measure.</p>
            ) : (
              <ul aria-label="Learning figures" className="m-0 grid flex-1 list-none grid-cols-2 gap-2 p-0">
                <Figure value={percent(analytics.data.submissionRate)} label="Handed in" note={`${analytics.data.handedIn.toLocaleString()} of ${analytics.data.expected.toLocaleString()} expected`} />
                <Figure value={percent(analytics.data.onTimeRate)} label="On time" note="Of work with a due date" />
                <Figure value={percent(analytics.data.averageScore)} label="Average score" note={`${analytics.data.graded.toLocaleString()} graded`} />
                <Figure value={analytics.data.awaitingGrading.toLocaleString()} label="Waiting for a grade" note={`Across ${plural(analytics.data.classesWithCoursework, "class", "classes")}`} />
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
