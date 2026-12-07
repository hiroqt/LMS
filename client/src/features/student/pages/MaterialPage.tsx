import { ArrowLeft, ArrowRight, Check, FileX2, Folder, FolderInput, FolderPlus, X } from "lucide-react";
import { useContext, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { BackLink } from "../../../shared/components/BackLink";
import { ClassDiscussion, PrivateComments } from "../../../shared/components/discussion/Comments";
import { MaterialLayout } from "../../../shared/components/materials/MaterialLayout";
import { MaterialPreview, PreviewNotice } from "../../../shared/components/materials/MaterialPreview";
import { VideoEmbed } from "../../../shared/components/materials/VideoEmbed";
import { modulePath } from "../../../shared/lib/moduleTree";
import { Button } from "../../../shared/ui/Button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "../../../shared/ui/Menu";
import { ToastContext } from "../../../shared/ui/toast/toastContext";
import { materialSequence } from "../api/selectors";
import type { Material } from "../api/types";
import { FolderNameDialog } from "../components/MaterialFolders";
import { useMaterialFolders } from "../hooks/useMaterialFolders";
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
  const { folders, assignments, addFolder, moveMaterial } = useMaterialFolders(material?.courseId ?? "");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const toast = useContext(ToastContext);
  if (!material) return <Navigate to={studentPaths.classes} replace />;

  const course = catalog.courses.find((item) => item.id === material.courseId);
  const modules = catalog.modules.filter((item) => item.courseId === material.courseId);
  const sequence = materialSequence(catalog, material.courseId);
  const at = sequence.findIndex((item) => item.id === material.id);
  const previous = at > 0 ? sequence[at - 1] : undefined;
  const next = at >= 0 ? sequence[at + 1] : undefined;
  const file = material.file;
  const commentTarget = { classId: material.courseId, kind: "material" as const, id: material.id };
  const currentFolderId = assignments[material.id];
  const currentFolder = folders.find((folder) => folder.id === currentFolderId);

  const folderAction = (
    <Menu>
      <MenuTrigger asChild>
        <Button type="button" variant="secondary" icon={currentFolder ? <Folder /> : <FolderInput />}>
          {currentFolder ? currentFolder.name : "Save to folder"}
        </Button>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Organize in folder</MenuLabel>
        {folders.map((folder) => (
          <MenuItem
            key={folder.id}
            onSelect={() => {
              moveMaterial(material.id, folder.id);
              toast?.show({ title: `Moved to “${folder.name}”`, tone: "success" });
            }}
          >
            <Folder aria-hidden />
            <span className="min-w-0 flex-1 truncate">{folder.name}</span>
            {currentFolderId === folder.id && <Check aria-hidden className="text-primary-700" />}
          </MenuItem>
        ))}
        {folders.length > 0 && <MenuSeparator />}
        <MenuItem onSelect={() => setCreatingFolder(true)}>
          <FolderPlus aria-hidden />
          <span>New folder &amp; move…</span>
        </MenuItem>
        {currentFolder && (
          <>
            <MenuSeparator />
            <MenuItem
              onSelect={() => {
                moveMaterial(material.id, null);
                toast?.show({ title: "Removed from folder", tone: "neutral" });
              }}
            >
              <X aria-hidden />
              <span>Remove from folder</span>
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );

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
        status={folderAction}
        video={material.videoUrl ? <VideoEmbed url={material.videoUrl} title={material.title} /> : undefined}
        preview={
          file ? (
            // Keyed by the file, so a replaced file starts afresh. Opening the card shows it full screen (D-079).
            <MaterialPreview key={file.id} viewer={viewer} classId={material.courseId} materialId={material.id} title={material.title} file={file} />
          ) : material.videoUrl ? null : (
            <PreviewNotice icon={<FileX2 />} title="No file is attached to this material." detail="Your instructor hasn’t added a file to it." />
          )
        }
        description={material.summary}
        discussion={<ClassDiscussion viewer={viewer} target={commentTarget} />}
        aside={<PrivateComments viewer={viewer} target={commentTarget} />}
        nav={(previous || next) && <SiblingLinks previous={previous} next={next} onOpen={(item) => navigate(studentPaths.material(item.id))} />}
      />
      {creatingFolder && (
        <FolderNameDialog
          open
          mode="create"
          onOpenChange={setCreatingFolder}
          onSubmit={(name) => {
            const result = addFolder(name);
            if (!result.error && result.folder) {
              moveMaterial(material.id, result.folder.id);
              toast?.show({ title: `Created “${result.folder.name}” and moved material`, tone: "success" });
            }
            return result;
          }}
        />
      )}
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
