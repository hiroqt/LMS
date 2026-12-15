import { SchoolAnnouncements } from "../../../shared/components/schoolNews/SchoolAnnouncements";
import { SectionHeading } from "../../../shared/components/SectionHeading";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { formatDue } from "../../../shared/lib/format";
import { Card } from "../../../shared/ui/Card";
import type { StudentCatalog } from "../api/types";
import { useStudentViewer } from "../hooks/useStudentCatalog";
import { useWorkspace } from "../hooks/useWorkspace";

function TeacherAnnouncements({ catalog }: { catalog: StudentCatalog }) {
  const courseName = (id: string) => catalog.courses.find((course) => course.id === id)?.name ?? "Class";
  return (
    <section aria-labelledby="teacher-news" className="flex flex-col gap-3">
      <SectionHeading id="teacher-news" title="Teacher announcements" count={catalog.announcements.length} />
      {catalog.announcements.length ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {catalog.announcements.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-1 p-4">
                <p className="m-0 text-body text-muted">{item.author} · {courseName(item.classroomId)} · {formatDue(item.createdAt)}</p>
                <h3 className="m-0 text-card-title font-semibold">{item.title}</h3>
                <p className="m-0 text-body whitespace-pre-line">{item.message}</p>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        /* A plain empty state, not a sample post: a card with a teacher's name and a title read
           as a real announcement the dashboard then did not show (D-091). */
        <Card className="p-4">
          <p className="m-0 text-body text-muted">No teacher announcements yet. Announcements your teachers post in your classes appear here.</p>
        </Card>
      )}
    </section>
  );
}

/**
 * The school's announcements from ISMS (D-107), then the ones the student's teachers post in the
 * LMS; newest first in each. Employee birthdays are for instructors only and never shown here.
 */
export default function NewsPage() {
  const { catalog } = useWorkspace();
  const viewer = useStudentViewer();
  return (
    <>
      <PageHeader title="News & Announcements" description="Updates from the school and your teachers." />
      <SchoolAnnouncements viewer={viewer} />
      <TeacherAnnouncements catalog={catalog} />
    </>
  );
}
