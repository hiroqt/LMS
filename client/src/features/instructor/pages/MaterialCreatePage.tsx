import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { BackLink } from "../../../shared/components/BackLink";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { classContent, subjectOf } from "../api/selectors";
import { MaterialForm } from "../components/MaterialForm";
import { NeedsModule } from "../components/NeedsModule";
import { useModuleOrigin } from "../hooks/useModuleOrigin";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { instructorPaths } from "../paths";

/**
 * Page to upload and publish a new class material, matching the assessment
 * and assignment builder pages.
 */
export default function MaterialCreatePage() {
  const { classId = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { store, rooms } = useInstructorWorkspace();
  const moduleId = params.get("moduleId") ?? undefined;

  const room = rooms.find((item) => item.id === classId);
  const content = room ? classContent(store, room.id) : undefined;
  const moduleTitle = moduleId ? content?.modules.find((item) => item.id === moduleId)?.title : undefined;
  const subject = room ? subjectOf(store, room) : undefined;
  const fallbackPath = moduleId ? instructorPaths.module(classId, moduleId) : instructorPaths.classPage(classId, "Modules");
  const fallbackLabel = moduleTitle ? `Back to ${moduleTitle}` : moduleId ? "Back to module" : `Back to ${subject?.title ?? "modules"}`;
  const { backLabel, backPath } = useModuleOrigin(classId, fallbackLabel, fallbackPath);

  if (!room || !content) return <Navigate to={instructorPaths.classes()} replace />;

  return (
    <div className="flex flex-col gap-4">
      <BackLink label={backLabel} onBack={() => navigate(backPath)} />
      <PageHeader title="New material" description={`${subject?.title ?? "Classroom"} · ${room.section}`} />
      {content.modules.length ? (
        <MaterialForm room={room} content={content} defaultModuleId={moduleId} onDone={() => navigate(backPath)} />
      ) : (
        <NeedsModule classId={room.id} what="material" />
      )}
    </div>
  );
}
