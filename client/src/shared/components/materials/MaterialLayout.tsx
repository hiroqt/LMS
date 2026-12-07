import type { ReactNode } from "react";
import { PageHeader } from "../../layout/PageHeader";

export interface MaterialLayoutProps {
  /** The page's h1. */
  title: string;
  /** Where it sits: "Introduction to Programming › Unit 1 › Loops". */
  path: string;
  /** "Study guide · Added 20 Nov by Prof. Angela Reyes" */
  facts: string;
  /** Beside the facts, e.g. an "Archived" badge. */
  status?: ReactNode;
  /** The file card that opens the viewer, or a notice when there is no file. Null hides it (a video-only material). */
  preview: ReactNode;
  /** The material's YouTube video, above the file (D-101). */
  video?: ReactNode;
  /** The instructor's file actions (upload, replace, remove, Make preview, archive, delete). */
  file?: ReactNode;
  /** The instructor's video actions (add, change, remove; D-101). */
  videoActions?: ReactNode;
  description?: string | null;
  /** Links to the materials before and after this one. */
  nav?: ReactNode;
  /** The class comments, under the file (D-075). */
  discussion?: ReactNode;
  /** The private comments, in the side column (D-075). */
  aside?: ReactNode;
}

/**
 * One class material, the same for students and instructors (D-079): what the instructor wrote,
 * then its video (D-101) and the file as a card that opens it full screen, then the class comments,
 * the way a class stream item reads. The instructor's file and video actions and the private
 * comments sit beside it on wide screens and below it on phones. Prose keeps its reading width (D-025).
 */
export function MaterialLayout({ title, path, facts, status, preview, video, file, videoActions, description, nav, discussion, aside }: MaterialLayoutProps) {
  return (
    <>
      <p className="m-0 -mb-2 text-body break-words text-muted">{path}</p>
      <PageHeader title={title} description={facts} actions={status} />
      <div className="grid grid-cols-1 gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] @4xl:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          {description && <p className="m-0 max-w-prose text-body-lg whitespace-pre-line text-ink">{description}</p>}
          {video && <section aria-label="Video" className="min-w-0">{video}</section>}
          {preview && <section aria-label="Attached file" className="min-w-0">{preview}</section>}
          {discussion}
        </div>
        {(file || videoActions || aside) && (
          <div className="flex min-w-0 flex-col gap-4">
            {file && (
              <section aria-labelledby="material-file" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
                <h2 id="material-file" className="m-0 font-sans text-card-title font-semibold">File</h2>
                {file}
              </section>
            )}
            {videoActions && (
              <section aria-labelledby="material-video" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
                <h2 id="material-video" className="m-0 font-sans text-card-title font-semibold">YouTube video</h2>
                {videoActions}
              </section>
            )}
            {aside}
          </div>
        )}
      </div>
      {nav}
    </>
  );
}
