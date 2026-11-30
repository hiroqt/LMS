import { ArrowLeft, ArrowRight, FileX2 } from "lucide-react";
import { Navigate, useNavigate, useParams } from "react-router";
import { BackLink } from "../../../shared/components/BackLink";
import { ClassDiscussion, PrivateComments } from "../../../shared/components/discussion/Comments";
import { MaterialLayout } from "../../../shared/components/materials/MaterialLayout";
import { MaterialPreview, PreviewNotice } from "../../../shared/components/materials/MaterialPreview";
import { modulePath } from "../../../shared/lib/moduleTree";
import { materialSequence } from "../api/selectors";
import type { Material } from "../api/types";
import { useModuleOrigin } from "../hooks/useModuleOrigin";
import { useStudentCatalog, useStudentViewer } from "../hooks/useStudentCatalog";
import { studentPaths } from "../paths";

/**
 * One class material: a learning guide to come back to (D-067). What the instructor wrote, the
 * file as a card that opens full screen (D-079), the comments, and the materials before and after it.
 */
export default function MaterialPage() {
  const { materialId = "" } = useParams();
  const navigate = useNavigate();
  const catalog = useStudentCatalog();
  const viewer = useStudentViewer();
  // Opened from a module page: Back steps back to it instead of to the Materials tab (D-077).
  const fromModule = useModuleOrigin();
  const material = catalog.materials.find((item) => item.id === materialId);
  if (!material) return <Navigate to={studentPaths.classes} replace />;

  const course = catalog.courses.find((item) => item.id === material.courseId);
  const modules = catalog.modules.filter((item) => item.courseId === material.courseId);
  const sequence = materialSequence(catalog, material.courseId);
  const at = sequence.findIndex((item) => item.id === material.id);
  const previous = at > 0 ? sequence[at - 1] : undefined;
  const next = at >= 0 ? sequence[at + 1] : undefined;
  const file = material.file;
  const commentTarget = { classId: material.courseId, kind: "material" as const, id: material.id };

  return (
    <>
      <BackLink
        label={`Back to ${fromModule ?? course?.name ?? "class"}`}
        onBack={() => (fromModule ? navigate(-1) : navigate(course ? studentPaths.classPage(course.id, "Materials") : studentPaths.classes))}
      />
      <MaterialLayout
        title={material.title}
        path={[course?.name, material.moduleId ? modulePath(modules, material.moduleId) : undefined].filter(Boolean).join(" › ")}
        facts={[material.kind, `Added ${material.added}${course?.teacher ? ` by ${course.teacher}` : ""}`].join(" · ")}
        preview={
          file ? (
            // Keyed by the file, so a replaced file starts afresh. Opening the card shows it full screen (D-079).
            <MaterialPreview key={file.id} viewer={viewer} classId={material.courseId} materialId={material.id} title={material.title} file={file} />
          ) : (
            <PreviewNotice icon={<FileX2 />} title="No file is attached to this material." detail="Your instructor hasn’t added a file to it." />
          )
        }
        description={material.summary}
        discussion={<ClassDiscussion viewer={viewer} target={commentTarget} />}
        aside={<PrivateComments viewer={viewer} target={commentTarget} />}
        nav={(previous || next) && <SiblingLinks previous={previous} next={next} onOpen={(item) => navigate(studentPaths.material(item.id))} />}
      />
    </>
  );
}

/** The materials just before and after this one, in the class's module order. */
function SiblingLinks({ previous, next, onOpen }: { previous?: Material; next?: Material; onOpen: (item: Material) => void }) {
  const link = "flex min-h-touch min-w-0 flex-1 basis-60 items-center gap-3 rounded-card border border-line bg-surface p-4 text-left font-sans text-ink hover:border-primary-300 hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus";
  return (
    <nav aria-label="Other materials in this class" className="flex flex-wrap gap-3">
      {previous && (
        <button type="button" className={link} onClick={() => onOpen(previous)}>
          <ArrowLeft aria-hidden className="size-5 shrink-0 text-primary-700" />
          <span className="flex min-w-0 flex-col">
            <span className="text-body text-muted">Previous</span>
            <span className="text-body font-semibold break-words">{previous.title}</span>
          </span>
        </button>
      )}
      {next && (
        <button type="button" className={`${link} justify-end text-right`} onClick={() => onOpen(next)}>
          <span className="flex min-w-0 flex-col">
            <span className="text-body text-muted">Next</span>
            <span className="text-body font-semibold break-words">{next.title}</span>
          </span>
          <ArrowRight aria-hidden className="size-5 shrink-0 text-primary-700" />
        </button>
      )}
    </nav>
  );
}
