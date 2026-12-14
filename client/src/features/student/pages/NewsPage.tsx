import { SectionHeading } from "../../../shared/components/SectionHeading";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { formatDue } from "../../../shared/lib/format";
import { Card } from "../../../shared/ui/Card";
import type { StudentCatalog } from "../api/types";
import { useWorkspace } from "../hooks/useWorkspace";

/**
 * Teacher announcements only (D-104). ISMS sends no school news or calendar, so the page shows no
 * school announcements, featured stories, or school dates.
 */
function NewsContent({ catalog }: { catalog: StudentCatalog }) {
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

/** Announcements from the student's teachers, newest first. */
export default function NewsPage() {
  const { catalog } = useWorkspace();
  return (
    <>
      <PageHeader title="News & Announcements" description="Updates from your teachers." />
      <NewsContent catalog={catalog} />
    </>
  );
}
