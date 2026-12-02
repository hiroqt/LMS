import { ClassDiscussion, PrivateThreadsPanel, type RosterStudent } from "../../../shared/components/discussion/Comments";
import { useInstructorSession } from "../hooks/useInstructorSession";

/**
 * Class and private comments panels for an assignment or assessment grading page.
 */
export function CourseworkCommentsTab({ classId, courseworkId, roster }: { classId: string; courseworkId: string; roster: RosterStudent[] }) {
  const { instructorId } = useInstructorSession();
  const viewer = { id: instructorId, role: "instructor" as const };
  const target = { classId, kind: "coursework" as const, id: courseworkId };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <ClassDiscussion viewer={viewer} target={target} />
      <PrivateThreadsPanel viewer={viewer} target={target} roster={roster} />
    </div>
  );
}
