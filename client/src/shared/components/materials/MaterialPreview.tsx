import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { fileKindLabel, formatBytes } from "../../api/assignments";
import { dataSaverOn, previewBytes, previewPlan, PREVIEW_AUTO_BYTES, type MaterialFile } from "../../api/materials";
import type { Viewer } from "../../api/viewer";
import { useMaterialFile } from "../../hooks/useMaterialFile";
import { useObjectUrl } from "../../hooks/useObjectUrl";
import { FileTypeIcon } from "./FileTypeIcon";
import { FileViewer } from "./FileViewer";
import { lazyScreen } from "../../lib/lazyScreen";

const PdfPages = lazyScreen(() => import("./PdfPages"));

export interface MaterialPreviewProps {
  viewer: Viewer;
  classId: string;
  materialId: number | string;
  /** The material's title: an image's description in the viewer. */
  title: string;
  file: MaterialFile;
  /** Told the page count once a PDF drawn in the viewer is read. */
  onPageCount?: (count: number) => void;
}

/**
 * A material's file as a card, the same for students and instructors (D-079, replacing D-067's
 * inline preview): a picture of the file (the first page, the image, the start of the text), its
 * name, type and size. Opening it shows the file full screen in the viewer. The picture loads by
 * itself up to 5 MB, and not with data saver on; otherwise the card shows the file's type.
 */
export function MaterialPreview({ viewer, classId, materialId, title, file, onPageCount }: MaterialPreviewProps) {
  const [open, setOpen] = useState(false);
  // Each opening is a fresh viewer: at the top, fitted.
  const [opening, setOpening] = useState(0);
  const plan = previewPlan(file);
  const [saveData] = useState(dataSaverOn);
  const picture = plan.kind !== "none" && !saveData && previewBytes(file, plan) <= PREVIEW_AUTO_BYTES;
  const noPreview = plan.kind === "none" && (file.type === "word" || file.type === "powerpoint" || file.type === "excel");
  const facts = `${fileKindLabel(file)} · ${formatBytes(file.size)}${noPreview ? " · No preview" : ""}`;
  const button = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={button}
        type="button"
        // Starts with the words it shows (L-105), then says what it does.
        aria-label={`${file.name} ${facts}, open in the file viewer`}
        onClick={() => {
          setOpening((count) => count + 1);
          setOpen(true);
        }}
        className="group flex w-full max-w-sm flex-col overflow-hidden rounded-card border border-line bg-surface text-left text-ink hover:border-line-strong focus-visible:outline-3 focus-visible:outline-focus"
      >
        <span aria-hidden className="relative block aspect-[16/10] w-full overflow-hidden border-b border-line bg-canvas">
          {picture ? <Picture viewer={viewer} classId={classId} materialId={materialId} file={file} plan={plan} /> : <TypeTile file={file} />}
        </span>
        <span className="flex items-center gap-3 p-3 group-hover:bg-primary-50">
          <FileTypeIcon type={file.type} className="size-5 shrink-0 text-primary-700" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-body font-semibold">{file.name}</span>{" "}
            <span className="text-body text-muted">{facts}</span>
          </span>
        </span>
      </button>
      <FileViewer key={opening} open={open} onOpenChange={setOpen} viewer={viewer} classId={classId} materialId={materialId} title={title} file={file} onPageCount={onPageCount} onClosed={() => button.current?.focus()} />
    </>
  );
}

/** The file's type, large, when there is no picture to show. */
function TypeTile({ file }: { file: MaterialFile }) {
  return (
    <span className="grid size-full place-items-center text-primary-700">
      <FileTypeIcon type={file.type} className="size-12" />
    </span>
  );
}

/** The first page of a PDF (or an Office file's PDF copy), the image, or the start of the text. */
function Picture({ viewer, classId, materialId, file, plan }: { viewer: Viewer; classId: string; materialId: number | string; file: MaterialFile; plan: ReturnType<typeof previewPlan> }) {
  const source = plan.kind === "none" ? "file" : plan.source;
  const query = useMaterialFile(viewer, classId, materialId, file.id, source, true);
  const url = useObjectUrl(query.data);
  if (!query.data || !url) return query.isError ? <TypeTile file={file} /> : null;
  if (plan.kind === "image") return <img src={url} alt="" className="block size-full object-cover object-top" />;
  if (plan.kind === "text") return <TextStart blob={query.data} />;
  return (
    <Suspense fallback={null}>
      <PdfPages blob={query.data} title={file.name} thumbnail />
    </Suspense>
  );
}

function TextStart({ blob }: { blob: Blob }) {
  const [text, setText] = useState("");
  useEffect(() => {
    let cancelled = false;
    void blob.slice(0, 1200).text().then((value) => !cancelled && setText(value));
    return () => {
      cancelled = true;
    };
  }, [blob]);
  return <span className="block size-full overflow-hidden bg-surface p-3 font-mono text-body whitespace-pre-wrap text-muted">{text}</span>;
}

export function PreviewNotice({ icon, title, detail, action }: { icon: ReactNode; title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card border border-line bg-surface p-5">
      <span aria-hidden className="grid size-10 place-items-center rounded-control bg-primary-50 text-primary-700 [&>svg]:size-5">{icon}</span>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-body-lg font-semibold text-ink">{title}</p>
        <p className="m-0 text-body text-muted">{detail}</p>
      </div>
      {action}
    </div>
  );
}
