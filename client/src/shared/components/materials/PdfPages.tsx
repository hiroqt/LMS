import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useContentWidth } from "../../hooks/useContentWidth";
import { cn } from "../../lib/cn";
import { Skeleton, SkeletonGroup } from "../../ui/Skeleton";

/*
 * pdf.js draws a PDF's pages: in the material viewer (D-079) and for a file card's picture.
 * This module is the only one that imports it, and it is loaded with React.lazy, so pdf.js and
 * its worker are downloaded only by someone who opens a PDF here. The budget exception and the
 * install-cache exclusion are in scripts/bundle-budget.ts and vite.config.ts.
 */
GlobalWorkerOptions.workerSrc = workerUrl;

/** The widest a fitted page is drawn in the viewer, in CSS pixels: wider reads poorly. */
const FIT_MAX_WIDTH = 880;

export interface PdfPagesProps {
  blob: Blob;
  title: string;
  /** Told how many pages there are once the PDF is read. */
  onPageCount?: (count: number) => void;
  /** The material viewer (D-079): fill the parent on its dark backdrop instead of a bounded box. */
  fill?: boolean;
  /** 1 fits the pages to the width; 2 draws them twice as wide, scrolling sideways. */
  zoom?: number;
  /** Told which page is most in view, as the person scrolls. */
  onPage?: (page: number) => void;
  /** Scrolls to a page; `request` changes on every ask, so the same page can be asked for again. */
  goTo?: { page: number; request: number };
  /** Only the first page, without a text layer: the picture on a file card (D-079). */
  thumbnail?: boolean;
}

/** Every page, fitted to the width times the zoom, drawn when it comes near the screen, with a text layer for reading aloud and selecting. */
export default function PdfPages({ blob, title, onPageCount, fill = false, zoom = 1, onPage, goTo, thumbnail = false }: PdfPagesProps) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const width = useContentWidth(frame);
  const reportCount = useRef(onPageCount);
  const reportPage = useRef(onPage);
  useEffect(() => {
    reportCount.current = onPageCount;
    reportPage.current = onPage;
  });

  useEffect(() => {
    let cancelled = false;
    const loading = blob.arrayBuffer().then((data) => getDocument({ data: new Uint8Array(data), enableXfa: false }));
    loading
      .then((task) => task.promise)
      .then((loaded) => {
        if (cancelled) return;
        setDoc(loaded);
        reportCount.current?.(loaded.numPages);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      void loading.then((task) => task.destroy()).catch(() => undefined);
    };
  }, [blob]);

  // The page in view: the first whose bottom is below a third of the way down the frame.
  useEffect(() => {
    const box = frame.current;
    if (!box || thumbnail || !doc) return;
    let pending = 0;
    let last = 0;
    const measure = () => {
      pending = 0;
      const line = box.scrollTop + box.clientHeight / 3;
      const pages = Array.from(box.querySelectorAll<HTMLElement>("[data-page]"));
      const current = pages.find((page) => page.offsetTop + page.offsetHeight > line) ?? pages.at(-1);
      const number = Number(current?.dataset.page ?? 1);
      if (number !== last) {
        last = number;
        reportPage.current?.(number);
      }
    };
    const onScroll = () => {
      if (!pending) pending = requestAnimationFrame(measure);
    };
    measure();
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      box.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(pending);
    };
  }, [doc, thumbnail, zoom, width]);

  useEffect(() => {
    const box = frame.current;
    if (!box || !goTo) return;
    const page = box.querySelector<HTMLElement>(`[data-page="${goTo.page}"]`);
    if (page) box.scrollTo({ top: page.offsetTop - 12 });
  }, [goTo]);

  if (failed) {
    return thumbnail ? null : <p role="alert" className="m-0 rounded-control border border-line bg-surface p-4 text-body text-ink">This PDF can’t be shown here. Download it to open it.</p>;
  }

  if (thumbnail) {
    return (
      <div ref={frame} aria-hidden className="size-full overflow-hidden">
        {doc && width > 0 && <PdfPage doc={doc} number={1} count={1} width={width} text={false} />}
      </div>
    );
  }

  // In the viewer, "fit" is the width or a comfortable reading width, whichever is less.
  const pageWidth = Math.floor((fill ? Math.min(width, FIT_MAX_WIDTH) : width) * zoom);
  return (
    <div
      ref={frame}
      role="region"
      aria-label={`Pages of ${title}`}
      tabIndex={0}
      className={cn(
        "flex flex-col gap-3 overflow-auto focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus",
        pageWidth > width ? "items-start" : "items-center",
        fill ? "size-full p-3 sm:p-6" : "max-h-[75dvh] rounded-control border border-line bg-canvas p-2 sm:p-3",
      )}
    >
      {doc && width > 0 ? (
        Array.from({ length: doc.numPages }, (_, index) => <PdfPage key={index} doc={doc} number={index + 1} count={doc.numPages} width={pageWidth} text />)
      ) : (
        <SkeletonGroup label="Loading the pages" className="w-full">
          <Skeleton className="mx-auto aspect-[3/4] w-full max-w-3xl" />
        </SkeletonGroup>
      )}
    </div>
  );
}

function PdfPage({ doc, number, count, width, text: withText }: { doc: PDFDocumentProxy; number: number; count: number; width: number; text: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(() => number <= 2 || typeof IntersectionObserver === "undefined");
  const [box, setBox] = useState<{ height: number; scale: number }>();

  useEffect(() => {
    if (near || !holder.current) return;
    const watcher = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "600px 0px" });
    watcher.observe(holder.current);
    return () => watcher.disconnect();
  }, [near]);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;
    let layer: TextLayer | undefined;
    void (async () => {
      const page = await doc.getPage(number);
      const scale = width / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      if (cancelled) return;
      setBox({ height: viewport.height, scale });
      if (!near || !canvas.current) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.current.width = Math.floor(viewport.width * ratio);
      canvas.current.height = Math.floor(viewport.height * ratio);
      task = page.render({ canvas: canvas.current, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      await task.promise;
      if (cancelled || !withText || !text.current) return;
      text.current.replaceChildren();
      layer = new TextLayer({ textContentSource: page.streamTextContent(), container: text.current, viewport });
      await layer.render();
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
    };
  }, [doc, number, width, near, withText]);

  const style = { width, height: box?.height ?? (width * 4) / 3, "--total-scale-factor": box?.scale ?? 1, "--scale-round-x": "1px", "--scale-round-y": "1px" } as CSSProperties;
  if (!withText) {
    return (
      <div ref={holder} className="relative overflow-hidden bg-surface" style={style}>
        <canvas ref={canvas} className="block size-full" />
      </div>
    );
  }
  return (
    <div ref={holder} data-page={number} role="group" aria-label={`Page ${number} of ${count}`} className="relative shrink-0 overflow-hidden bg-surface" style={style}>
      <canvas ref={canvas} aria-hidden className="block size-full" />
      <div ref={text} className="pdf-text-layer" />
    </div>
  );
}
