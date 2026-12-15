import { ChevronDown, ChevronUp, Download, ExternalLink, Printer, X, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import { Suspense, useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { fileKindLabel, formatBytes, saveBlob } from "../../api/assignments";
import { describeApiError } from "../../api/http";
import { fetchMaterialFile, previewPlan, TEXT_PREVIEW_BYTES, type MaterialFile } from "../../api/materials";
import type { Viewer } from "../../api/viewer";
import { useMaterialFile } from "../../hooks/useMaterialFile";
import { useObjectUrl } from "../../hooks/useObjectUrl";
import { cn } from "../../lib/cn";
import { FileTypeIcon } from "./FileTypeIcon";
import { lazyScreen } from "../../lib/lazyScreen";

const PdfPages = lazyScreen(() => import("./PdfPages"));

/** The zoom steps: 1 fits the width (PDF, text) or the screen (image). */
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;

export interface FileViewerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viewer: Viewer;
  classId: string;
  materialId: number | string;
  /** The material's title: an image's description. */
  title: string;
  file: MaterialFile;
  /** Told the page count once a PDF is read. */
  onPageCount?: (count: number) => void;
  /** Focus goes back to what opened the viewer: the file card. */
  onClosed?: () => void;
}

// Controls on the dark backdrop: white icons, a faint white hover, a white focus ring.
const control =
  "grid size-touch shrink-0 place-items-center rounded-control text-white hover:bg-white/10 focus-visible:outline-3 focus-visible:outline-white disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent [&>svg]:size-5";

function ViewerButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} className={control} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/** Prints a blob in a hidden frame: the browser's own print for a PDF, an image, or text. */
function printBlob(url: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } finally {
      setTimeout(() => frame.remove(), 60_000);
    }
  };
  document.body.append(frame);
}

/**
 * A material's file, full screen on a dark backdrop, the way a class's file viewer works (D-079):
 * Close (or Esc), the file's name and type, Print, Download, and Open in a new tab along the top;
 * zoom and the page along the bottom. PDFs (and the PDF copy of an Office file) are drawn by
 * pdf.js on every device, so zoom and pages behave the same everywhere. The file loads when the
 * viewer opens: opening it is the person asking for it. Mount it afresh for each opening (a new
 * `key`), so it starts at the top, fitted.
 */
export function FileViewer({ open, onOpenChange, viewer, classId, materialId, title, file, onPageCount, onClosed }: FileViewerProps) {
  const plan = previewPlan(file);
  const source = plan.kind === "none" ? "file" : plan.source;
  const query = useMaterialFile(viewer, classId, materialId, file.id, source, open && plan.kind !== "none");
  const url = useObjectUrl(open ? query.data : undefined);
  const [zoom, setZoom] = useState(1);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [goTo, setGoTo] = useState<{ page: number; request: number }>();
  const [downloading, setDownloading] = useState(false);
  const [failure, setFailure] = useState<string>();

  const step = (direction: 1 | -1) =>
    setZoom((current) => {
      const index = ZOOM_STEPS.findIndex((value) => value >= current - 0.001);
      const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, (index < 0 ? 2 : index) + direction))];
      return next ?? current;
    });
  const jump = (to: number) => setGoTo((current) => ({ page: Math.min(Math.max(1, to), pages || 1), request: (current?.request ?? 0) + 1 }));

  const download = async () => {
    setDownloading(true);
    setFailure(undefined);
    try {
      const { blob } = await fetchMaterialFile(viewer, classId, materialId, "file");
      saveBlob(blob, file.name);
    } catch (error) {
      setFailure(describeApiError(error).title);
    } finally {
      setDownloading(false);
    }
  };

  const keys = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") step(1);
    else if (event.key === "-") step(-1);
    else if (event.key === "0") setZoom(1);
    else return;
    event.preventDefault();
  };

  const zoomable = plan.kind === "pdf" || plan.kind === "image" || plan.kind === "text";
  const meta = `${fileKindLabel(file)} · ${formatBytes(file.size)}${plan.kind === "pdf" && plan.source === "preview" ? " · shown as PDF" : ""}`;

  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-50 bg-ink" />
        <Primitive.Content
          aria-describedby="file-viewer-meta"
          onKeyDown={keys}
          onCloseAutoFocus={(event) => {
            if (!onClosed) return;
            event.preventDefault();
            onClosed();
          }}
          className="fixed inset-0 z-50 flex flex-col bg-ink font-sans text-white focus:outline-none"
        >
          <header className="flex min-h-16 items-center gap-2 border-b border-white/15 px-2 pt-[env(safe-area-inset-top)] sm:px-4">
            <Primitive.Close className={control} aria-label="Close" title="Close (Esc)">
              <X aria-hidden />
            </Primitive.Close>
            <FileTypeIcon type={file.type} className="hidden size-6 shrink-0 sm:block" />
            <div className="flex min-w-0 flex-1 flex-col">
              <Primitive.Title className="m-0 truncate text-body-lg font-semibold">{file.name}</Primitive.Title>
              <Primitive.Description id="file-viewer-meta" className="m-0 truncate text-body text-white/80">{meta}</Primitive.Description>
            </div>
            <ViewerButton label="Print" onClick={() => url && printBlob(url)} disabled={!url}><Printer aria-hidden /></ViewerButton>
            <ViewerButton label={downloading ? "Downloading…" : `Download ${file.name}`} onClick={() => void download()} disabled={downloading}><Download aria-hidden /></ViewerButton>
            <ViewerButton label="Open in a new tab" onClick={() => url && window.open(url, "_blank", "noopener")} disabled={!url}><ExternalLink aria-hidden /></ViewerButton>
          </header>

          {failure && <p role="alert" className="m-0 bg-danger px-4 py-2 text-center text-body text-white">{failure}</p>}

          <div className="relative min-h-0 flex-1">
            <Body plan={plan} query={query} url={url} title={title} zoom={zoom} onPages={(count) => { setPages(count); onPageCount?.(count); }} onPage={setPage} goTo={goTo} onDownload={() => void download()} />
          </div>

          {zoomable && query.data && (
            <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-white/15 px-2 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
              {plan.kind === "pdf" && pages > 0 && (
                <div className="flex items-center gap-1">
                  <ViewerButton label="Previous page" onClick={() => jump(page - 1)} disabled={page <= 1}><ChevronUp aria-hidden /></ViewerButton>
                  <span className="min-w-24 text-center text-body tabular-nums">Page {page} of {pages}</span>
                  <ViewerButton label="Next page" onClick={() => jump(page + 1)} disabled={page >= pages}><ChevronDown aria-hidden /></ViewerButton>
                </div>
              )}
              <div role="group" aria-label="Zoom" className="flex items-center gap-1">
                <ViewerButton label="Zoom out" onClick={() => step(-1)} disabled={zoom <= ZOOM_STEPS[0]}><ZoomOut aria-hidden /></ViewerButton>
                <button type="button" className={cn(control, "w-auto min-w-20 px-2 text-body font-semibold tabular-nums")} onClick={() => setZoom(1)} title="Fit (0)">
                  {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
                  <span className="sr-only">{zoom === 1 ? ": fitted to the width" : ". Fit to the width"}</span>
                </button>
                <ViewerButton label="Zoom in" onClick={() => step(1)} disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]!}><ZoomIn aria-hidden /></ViewerButton>
              </div>
            </footer>
          )}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

function Body({ plan, query, url, title, zoom, onPages, onPage, goTo, onDownload }: {
  plan: ReturnType<typeof previewPlan>;
  query: ReturnType<typeof useMaterialFile>;
  url: string | undefined;
  title: string;
  zoom: number;
  onPages: (count: number) => void;
  onPage: (page: number) => void;
  goTo?: { page: number; request: number };
  onDownload: () => void;
}) {
  const message = (heading: string, detail: string, action?: ReactNode) => (
    <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="m-0 text-body-lg font-semibold">{heading}</p>
      <p className="m-0 max-w-prose text-body text-white/80">{detail}</p>
      {action}
    </div>
  );
  const light = "min-h-touch rounded-control bg-white px-4 text-body font-semibold text-ink hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-white";

  if (plan.kind === "none") {
    const why = plan.reason === "off" ? "Previews of Word, PowerPoint, and Excel files are turned off on this server."
      : plan.reason === "failed" ? "A preview couldn’t be made for this file." : "This file type can’t be previewed.";
    return message(why, "Download the file to open it.", <button type="button" className={light} onClick={onDownload}>Download</button>);
  }
  if (query.isError) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return message(offline ? "The file needs a connection." : "The file didn’t load.", offline ? "It loads when you’re back online." : describeApiError(query.error).title,
      <button type="button" className={light} onClick={() => void query.refetch()}>Try again</button>);
  }
  if (!query.data || !url) return <p role="status" className="m-0 flex size-full items-center justify-center text-body text-white/80">Loading the file…</p>;

  if (plan.kind === "pdf") {
    return (
      <Suspense fallback={<p role="status" className="m-0 flex size-full items-center justify-center text-body text-white/80">Loading the pages…</p>}>
        <PdfPages blob={query.data} title={title} fill zoom={zoom} onPageCount={onPages} onPage={onPage} goTo={goTo} />
      </Suspense>
    );
  }
  if (plan.kind === "image") {
    return (
      <div role="region" aria-label={`Picture: ${title}`} tabIndex={0} className={cn("size-full overflow-auto p-3 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-white sm:p-6", zoom <= 1 && "grid place-items-center")}>
        <img
          src={url}
          alt={title}
          className={cn("block bg-surface", zoom <= 1 && "max-h-full max-w-full object-contain")}
          style={zoom <= 1 ? (zoom < 1 ? { maxWidth: `${zoom * 100}%`, maxHeight: `${zoom * 100}%` } : undefined) : { width: `${zoom * 100}%`, maxWidth: "none" }}
        />
      </div>
    );
  }
  return <TextBody blob={query.data} title={title} zoom={zoom} />;
}

/** A text file as written, on a page in the middle; the first part, the rest is a download away. */
function TextBody({ blob, title, zoom }: { blob: Blob; title: string; zoom: number }) {
  const [text, setText] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void blob.slice(0, TEXT_PREVIEW_BYTES).text().then((value) => !cancelled && setText(value));
    return () => {
      cancelled = true;
    };
  }, [blob]);
  return (
    <div role="region" aria-label={`Text of ${title}`} tabIndex={0} className="size-full overflow-auto p-3 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-white sm:p-6">
      <pre className="m-0 mx-auto max-w-4xl rounded-control bg-surface p-4 font-mono text-body whitespace-pre-wrap text-ink" style={{ fontSize: `${zoom}em` }}>
        {text ?? "Loading…"}
        {blob.size > TEXT_PREVIEW_BYTES && text !== undefined && "\n\n… The rest is in the file: download it to read all of it."}
      </pre>
    </div>
  );
}
