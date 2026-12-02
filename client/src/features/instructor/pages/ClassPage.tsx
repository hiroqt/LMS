import { ClipboardList, Copy, Inbox, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { CourseHeader } from "../../../shared/components/CourseHeader";
import { Button } from "../../../shared/ui/Button";
import { SegmentedControl } from "../../../shared/ui/SegmentedControl";
import { Tabs, TabsContent } from "../../../shared/ui/Tabs";
import { useToast } from "../../../shared/ui/toast/useToast";
import { LiveMeetingBanner, MeetingsTab, StartMeetingButton, type Meeting } from "../../meet";
import { useInstructorSession } from "../hooks/useInstructorSession";
import { classContent, classMark, classWork, publishedWork, subjectOf, yearOf } from "../api/selectors";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { instructorPaths, isClassTab, isContentType, placeOf, sectionFromSlug, sectionSlug, type ClassPlace, type ClassTab, type ClassworkView, type ContentType, type CreateKind, type PeopleView } from "../paths";
import { ClassNav } from "./class/ClassNav";
import { ReportsTab } from "./class/ReportsTab";
import { AttendanceTab } from "./class/AttendanceTab";
import { ClassworkTab } from "./class/ClassworkTab";
import { CreateContentTab } from "./class/CreateContentTab";
import { MaterialsTab } from "./class/MaterialsTab";
import { ModulesTab } from "./class/ModulesTab";
import { PeopleTab } from "./class/PeopleTab";
import { StreamTab } from "./class/StreamTab";
import { SubmissionsTab } from "./class/SubmissionsTab";

const samePlace = (a: ClassPlace, b: ClassPlace) => a.section === b.section && a.view === b.view;

const CLASSWORK_OPTIONS: Array<{ value: Exclude<ClassworkView, "create">; label: string }> = [
  { value: "work", label: "Coursework" },
  { value: "materials", label: "Materials" },
  { value: "modules", label: "Modules" },
];
const PEOPLE_OPTIONS: Array<{ value: PeopleView; label: string }> = [
  { value: "list", label: "Class list" },
  { value: "attendance", label: "Attendance" },
];

export default function ClassPage() {
  const { classId = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { store, instructor, rooms, queue } = useInstructorWorkspace();
  const { instructorId } = useInstructorSession();
  // A tab from before D-084 (?tab=Materials) lands on its new section and view.
  const requested = params.get("tab");
  const urlPlace = placeOf(isClassTab(requested) ? requested : "Stream", params.get("view"));
  // Show the chosen section at once; the URL follows. Router navigations render in a
  // transition, which made tab switches lag behind the click.
  const [pending, setPending] = useState<ClassPlace | null>(null);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- clears the optimistic place once the URL catches up
    if (pending && samePlace(pending, urlPlace)) setPending(null);
  }, [pending, urlPlace]);
  const index = rooms.findIndex((item) => item.id === classId);
  const room = rooms[index];
  if (!room) return <Navigate to={instructorPaths.classes()} replace />;

  const place = pending ?? urlPlace;
  const create = params.get("create");
  const review = params.get("review") ?? undefined;
  const goTab = (next: ClassTab, extra: { review?: string; create?: ContentType; view?: ClassworkView | PeopleView; compose?: boolean } = {}) => {
    setPending(placeOf(next, extra.view));
    navigate(instructorPaths.classPage(room.id, next, extra), { replace: true });
  };
  const onCreate = (kind: CreateKind) => {
    if (kind === "material") goTab("Create content", { create: "material" });
    else if (kind === "assignment") navigate(instructorPaths.assignmentNew(room.id));
    else if (kind === "assessment") navigate(instructorPaths.assessmentNew(room.id));
    else if (kind === "announcement") goTab("Stream", { compose: true });
    else navigate(instructorPaths.rubrics(room.id));
  };

  const subject = subjectOf(store, room);
  const content = classContent(store, room.id);
  const submissions = queue.filter((item) => item.classroomId === room.id);
  const workCount = classWork(content).length;
  const props = { store, room, subject, instructor, content, goTab };
  const viewer = { id: instructorId, role: "instructor" as const };
  const openMeeting = (meeting: Meeting) => navigate(instructorPaths.meeting(room.id, meeting.id));

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.enrollmentCode ?? "");
      toast.show({ title: "Class code copied", description: room.enrollmentCode });
    } catch {
      toast.show({ title: "Could not copy", description: `The class code is ${room.enrollmentCode}.` });
    }
  };

  return (
    <>
      <CourseHeader
        compact
        code={classMark(subject)}
        section={room.section}
        term={room.term ?? "Fall 2026"}
        title={subject?.title ?? "Classroom"}
        subject={`Year ${yearOf(room)}`}
        breadcrumbLabel="My classes"
        onBreadcrumb={() => navigate(instructorPaths.classes())}
        facts={[
          { label: "Enrolled", value: `${content.students.length} students`, icon: <UsersRound /> },
          { label: "Coursework", value: `${workCount} coursework`, icon: <ClipboardList /> },
          { label: "Awaiting review", value: `${submissions.length} to review`, icon: <Inbox /> },
        ]}
        actions={
          <>
            <StartMeetingButton viewer={viewer} classId={room.id} onOpen={openMeeting} />
            {room.enrollmentCode && (
              <Button variant="secondary" onClick={copyCode} icon={<Copy aria-hidden className="size-4" />}>
                <span className="sr-only">Copy class code </span>{room.enrollmentCode}
              </Button>
            )}
          </>
        }
      />
      <LiveMeetingBanner viewer={viewer} classId={room.id} onOpen={openMeeting} />

      {/* Six sections (D-084): tabs where they fit, a "Go to" menu where they don't, and Create. */}
      <Tabs value={sectionSlug(place.section)} onValueChange={(value) => goTab(sectionFromSlug(value))}>
        <ClassNav section={place.section} counts={{ "To review": submissions.length }} onGo={(next) => goTab(next)} onCreate={onCreate} />
        <TabsContent value={sectionSlug("Stream")}><StreamTab {...props} compose={params.get("compose") === "announcement"} /></TabsContent>
        <TabsContent value={sectionSlug("Classwork")}>
          <div className="flex flex-col gap-4">
            {place.view !== "create" && (
              <SegmentedControl label="Classwork view" value={place.view as Exclude<ClassworkView, "create">} options={CLASSWORK_OPTIONS} onChange={(view) => goTab("Classwork", { view })} className="self-start print:hidden" />
            )}
            {place.view === "materials" ? <MaterialsTab {...props} />
              : place.view === "modules" ? <ModulesTab {...props} />
              : place.view === "create" ? <CreateContentTab {...props} open={isContentType(create) ? create : undefined} />
              : <ClassworkTab {...props} />}
          </div>
        </TabsContent>
        <TabsContent value={sectionSlug("To review")}>
          <SubmissionsTab
            items={submissions}
            selectedId={review}
            instructor={instructor}
            onSelect={(id) => goTab("To review", { review: id })}
            store={store}
            work={publishedWork(content)}
            students={content.students}
            classroomId={room.id}
          />
        </TabsContent>
        <TabsContent value={sectionSlug("People")}>
          <div className="flex flex-col gap-4">
            <SegmentedControl label="People view" value={place.view as PeopleView} options={PEOPLE_OPTIONS} onChange={(view) => goTab("People", { view })} className="self-start print:hidden" />
            {place.view === "attendance" ? <AttendanceTab {...props} /> : <PeopleTab {...props} />}
          </div>
        </TabsContent>
        <TabsContent value={sectionSlug("Meetings")}>
          <MeetingsTab viewer={viewer} classId={room.id} onOpen={openMeeting} onDetails={(meeting) => navigate(instructorPaths.meetingDetails(room.id, meeting.id))} canManage className={subject?.title ?? "Class"} />
        </TabsContent>
        <TabsContent value={sectionSlug("Reports")}><ReportsTab {...props} /></TabsContent>
      </Tabs>
    </>
  );
}
