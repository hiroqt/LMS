import { Archive, ArchiveRestore, FileSearch, FileUp, FileX2, MonitorPlay, RefreshCw, Trash2, Unlink } from "lucide-react";
import { useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { fetchMaterialFile, MATERIAL_ACCEPT, materialFileRefusal, needsPreview, pageCountLabel } from "../../../shared/api/materials";
import type { Viewer } from "../../../shared/api/viewer";
import { BackLink } from "../../../shared/components/BackLink";
import { ClassDiscussion, PrivateThreadsPanel } from "../../../shared/components/discussion/Comments";
import { AttachedFile } from "../../../shared/components/files/AttachedFile";
import { UploadProgress } from "../../../shared/components/files/UploadProgress";
import { MaterialLayout } from "../../../shared/components/materials/MaterialLayout";
import { MaterialPreview, PreviewNotice } from "../../../shared/components/materials/MaterialPreview";
import { VideoEmbed } from "../../../shared/components/materials/VideoEmbed";
import { usePreviewSupport } from "../../../shared/hooks/usePreviewSupport";
import { formatDay } from "../../../shared/lib/format";
import { modulePath } from "../../../shared/lib/moduleTree";
import { Badge } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { Dialog, DialogClose, DialogContent } from "../../../shared/ui/Dialog";
import { useToast } from "../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../api/actions";
import { classContent, subjectOf } from "../api/selectors";
import { VideoLinkDialog } from "../components/VideoLinkDialog";
import { useModuleOrigin } from "../hooks/useModuleOrigin";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { instructorPaths } from "../paths";

/**
 * One class material as the instructor sees it (D-067): the same preview students get, and the
 * instructor's changes: upload or replace the file, remove it, archive or restore, delete.
 */
export default function MaterialPage() {
  const { classId = "", materialId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const actions = useInstructorActions();
  const { store, instructor, rooms } = useInstructorWorkspace();
  // Kept with the file it was counted from, so a replaced file doesn't show the old count.
  const [pages, setPages] = useState<{ file: number; count: number }>();
  const [confirm, setConfirm] = useState<"remove" | "remove-video" | "delete" | null>(null);
  const [editingVideo, setEditingVideo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ name: string; fraction: number; office: boolean } | null>(null);
  const upload = useRef<AbortController | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { backLabel, backPath } = useModuleOrigin(classId, "Back to modules", instructorPaths.classPage(classId, "Modules"));

  const room = rooms.find((item) => item.id === classId);
  const content = room ? classContent(store, room.id) : null;
  const material = content?.materials.find((item) => item.id === materialId);
  // Make preview (D-078): offered for an Office file without a PDF copy, when the server can make one.
  const missingPreview = needsPreview(material?.file);
  const previewSupport = usePreviewSupport({ id: instructor.id, role: "instructor" }, missingPreview);
  const [making, setMaking] = useState(false);
  if (!room || !content) return <Navigate to={instructorPaths.classes()} replace />;
  // Also where a deleted material goes: its module when it was opened from one (D-096).
  if (!material) return <Navigate to={backPath} replace />;

  const viewer: Viewer = { id: instructor.id, role: "instructor" };
  const subject = subjectOf(store, room);
  const archived = material.status === "archived";
  const file = material.file ?? null;
  const commentTarget = { classId: room.id, kind: "material" as const, id: material.id };
  const roster = content.students.map((student) => ({ id: student.id, name: `${student.firstName} ${student.lastName}`.trim() }));
  const backToMaterials = () => navigate(backPath);

  const send = async (picked: File) => {
    const refusal = materialFileRefusal(picked);
    if (refusal) {
      toast.show({ title: "Could not add the file", description: refusal, tone: "danger" });
      return;
    }
    upload.current = new AbortController();
    setProgress({ name: picked.name, fraction: 0, office: /\.(docx?|pptx?|xlsx?)$/i.test(picked.name) });
    const result = await actions.replaceMaterialFile(room.id, material.id, picked, {
      onProgress: (fraction) => setProgress((current) => (current ? { ...current, fraction } : current)),
      signal: upload.current.signal,
    });
    setProgress(null);
    upload.current = null;
    if (result.cancelled) return;
    toast.show(result.ok ? { title: file ? "File replaced" : "File added", description: picked.name, tone: "success" } : { title: "Could not add the file", description: result.message, tone: "danger" });
  };

  const makePreview = async () => {
    setMaking(true);
    const result = await actions.makeMaterialPreview(room.id, material.id);
    setMaking(false);
    if (!result.ok) toast.show({ title: "Could not make the preview", description: result.message, tone: "danger" });
    else if (result.made) toast.show({ title: "Preview made", description: "Students see it on the material page.", tone: "success" });
    else toast.show({ title: "A preview couldn’t be made for this file", description: "Students can still download it. A PDF of it would preview.", tone: "danger" });
  };

  const run = async (change: () => Promise<{ ok: boolean; message?: string }>, done: string, failed: string) => {
    setBusy(true);
    const result = await change();
    setBusy(false);
    setConfirm(null);
    toast.show(result.ok ? { title: done, description: material.title, tone: "success" } : { title: failed, description: result.message, tone: "danger" });
    return result.ok;
  };

  const preview = file ? (
    <MaterialPreview key={file.id} viewer={viewer} classId={room.id} materialId={material.id} title={material.title} file={file} onPageCount={(count) => setPages({ file: file.id, count })} />
  ) : material.videoUrl ? null : (
    <PreviewNotice
      icon={<FileX2 />}
      title={material.fileName ? `Only the name “${material.fileName}” was saved, before files could be uploaded.` : "No file is attached yet."}
      detail="Upload the file so students can open it."
    />
  );

  const fileSection = (
    <>
      {file ? (
        <AttachedFile
          file={file}
          viewer={viewer}
          fetchFile={() => fetchMaterialFile(viewer, room.id, material.id, "file")}
          detail={pages?.file === file.id ? pageCountLabel(pages.count, file.type) : undefined}
        />
      ) : (
        <p className="m-0 text-body text-muted">No file attached.</p>
      )}
      {progress && (
        <UploadProgress name={progress.name} fraction={progress.fraction} finishing={progress.office ? "Checking the file and making its preview" : "Checking the file"} onCancel={() => upload.current?.abort()} />
      )}
      <input
        ref={picker}
        type="file"
        accept={MATERIAL_ACCEPT}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void send(picked);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={Boolean(progress)} icon={file ? <RefreshCw aria-hidden className="size-4" /> : <FileUp aria-hidden className="size-4" />} onClick={() => picker.current?.click()}>
          {file ? "Replace file" : "Upload file"}
        </Button>
        {file && missingPreview && previewSupport.data?.enabled && (
          <Button variant="secondary" disabled={Boolean(progress)} loading={making} loadingLabel="Making the preview" icon={<FileSearch aria-hidden className="size-4" />} onClick={() => void makePreview()}>
            Make preview
          </Button>
        )}
        {file && (
          <Button variant="ghost" disabled={Boolean(progress)} icon={<Unlink aria-hidden className="size-4" />} onClick={() => setConfirm("remove")}>Remove file</Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button
          variant="ghost"
          loading={busy && confirm === null}
          icon={archived ? <ArchiveRestore aria-hidden className="size-4" /> : <Archive aria-hidden className="size-4" />}
          onClick={() => void run(() => actions.setMaterialArchived(room.id, material.id, !archived), archived ? "Material restored" : "Material archived", "Could not change the material")}
        >
          {archived ? "Restore" : "Archive"}
        </Button>
        <Button variant="ghost" icon={<Trash2 aria-hidden className="size-4" />} onClick={() => setConfirm("delete")}>Delete material</Button>
      </div>
      {archived && <p className="m-0 text-body text-muted">Archived: students don’t see this material or its file.</p>}
    </>
  );

  // D-101: the video's link, with Add, Change, and Remove.
  const videoActions = (
    <>
      <p className="m-0 text-body break-all text-muted">{material.videoUrl ?? "No video added."}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={material.videoUrl ? <RefreshCw aria-hidden className="size-4" /> : <MonitorPlay aria-hidden className="size-4" />} onClick={() => setEditingVideo(true)}>
          {material.videoUrl ? "Change video link" : "Add video link"}
        </Button>
        {material.videoUrl && (
          <Button variant="ghost" icon={<Unlink aria-hidden className="size-4" />} onClick={() => setConfirm("remove-video")}>Remove video</Button>
        )}
      </div>
    </>
  );

  const saveVideo = async (link: string) => {
    const had = Boolean(material.videoUrl);
    const result = await actions.setMaterialVideo(room.id, material.id, link);
    if (result.ok) toast.show({ title: had ? "Video changed" : "Video added", description: material.title, tone: "success" });
    else if (!result.fieldErrors?.videoUrl) toast.show({ title: "Could not save the video", description: result.message, tone: "danger" });
    return result;
  };

  return (
    <>
      <BackLink label={backLabel} onBack={backToMaterials} />
      <MaterialLayout
        title={material.title}
        path={[`${subject?.title ?? "Class"} · ${room.section}`, modulePath(content.modules, material.moduleId)].filter(Boolean).join(" › ")}
        facts={[material.kind ?? "Class material", material.createdAt ? `Added ${formatDay(material.createdAt)}` : null].filter(Boolean).join(" · ")}
        status={archived ? <Badge tone="warning">Archived</Badge> : undefined}
        video={material.videoUrl ? <VideoEmbed url={material.videoUrl} title={material.title} /> : undefined}
        preview={preview}
        file={fileSection}
        videoActions={videoActions}
        description={material.description}
        discussion={<ClassDiscussion viewer={viewer} target={commentTarget} />}
        aside={<PrivateThreadsPanel viewer={viewer} target={commentTarget} roster={roster} />}
      />

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && !busy && setConfirm(null)}>
        {confirm === "remove" && file && (
          <DialogContent
            title="Remove this file?"
            description={`“${file.name}” will be taken off “${material.title}”. The material stays; students see it without a file.`}
            footer={
              <>
                <DialogClose asChild><Button variant="secondary">Keep file</Button></DialogClose>
                <Button variant="danger" loading={busy} onClick={() => void run(() => actions.removeMaterialFile(room.id, material.id), "File removed", "Could not remove the file")}>Remove file</Button>
              </>
            }
          />
        )}
        {confirm === "remove-video" && (
          <DialogContent
            title="Remove this video?"
            description={`The YouTube video will be taken off “${material.title}”. You can add it again with its link.`}
            footer={
              <>
                <DialogClose asChild><Button variant="secondary">Keep video</Button></DialogClose>
                <Button variant="danger" loading={busy} onClick={() => void run(() => actions.setMaterialVideo(room.id, material.id, ""), "Video removed", "Could not remove the video")}>Remove video</Button>
              </>
            }
          />
        )}
        {confirm === "delete" && (
          <DialogContent
            title="Delete this material?"
            description={`“${material.title}”${file ? " and its file" : ""} will be removed from this class for you and your students. This cannot be undone.`}
            onCloseAutoFocus={(event) => event.preventDefault()}
            footer={
              <>
                <DialogClose asChild><Button variant="secondary">Keep material</Button></DialogClose>
                <Button
                  variant="danger"
                  loading={busy}
                  onClick={async () => {
                    if (await run(() => actions.deleteMaterial(room.id, material.id), "Material deleted", "Could not delete the material")) backToMaterials();
                  }}
                >
                  Delete material
                </Button>
              </>
            }
          />
        )}
      </Dialog>
      {editingVideo && <VideoLinkDialog initial={material.videoUrl ?? ""} onOpenChange={setEditingVideo} onSave={saveVideo} />}
    </>
  );
}
