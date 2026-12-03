import { useNavigate } from "react-router";
import { openBook } from "../../../shared/assets/illustrations";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { ClassList } from "../components/ClassList";
import { useStudentCatalog } from "../hooks/useStudentCatalog";
import { studentPaths } from "../paths";

/** The student's classes as cards; each card carries what the old table listed (D-094). */
export default function ClassesPage() {
  const navigate = useNavigate();
  const { courses } = useStudentCatalog();
  return (
    <>
      <PageHeader title="My classes" description={`${courses.length} ${courses.length === 1 ? "class" : "classes"} this term`} />
      {courses.length ? (
        <ClassList courses={courses} onOpen={(course) => navigate(studentPaths.classPage(course.id))} />
      ) : (
        <EmptyState illustration={openBook} title="You are not enrolled in any classes yet" description="Classes appear here once your enrollment is active." />
      )}
    </>
  );
}
