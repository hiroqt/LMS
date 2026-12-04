import { ArrowUpRight, CalendarDays, ChevronRight, GraduationCap, MapPin } from "lucide-react";
import { SubjectIcon } from "../../../shared/components/SubjectIcon";
import { cn } from "../../../shared/lib/cn";
import { toneFor } from "../../../shared/lib/tones";
import { courseCode } from "../api/catalog";
import type { Course } from "../api/types";

/** A course: subject icon, title, section, instructor, room, code, and when it next meets. */
export function ClassCard({ course, index, onOpen, tile = false }: { course: Course; index: number; onOpen: () => void; /** A compact neutral tile for the dashboard, its icon in the class color. */ tile?: boolean }) {
  if (tile) {
    return (
      <button
        type="button"
        onClick={onOpen}
        // A neutral tile: only the subject icon carries the class color, so the dashboard's
        // colored status buttons stay the one block of color on the page (D-095).
        className="group flex h-full w-full items-start gap-3 rounded-card border-0 bg-canvas p-3 text-left font-sans text-ink transition hover:brightness-95 focus-visible:outline-3 focus-visible:outline-focus motion-reduce:transition-none"
      >
        {/* Icon beside the text, not above it, so the row is short enough to share the
            calendar's height with Tasks (D-092). */}
        <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-control", toneFor(index))}><SubjectIcon subject={`${course.name} ${course.subject}`} className="size-5" /></span>
        {/* One line each, so every tile is the same short height; the full text is in the
            button's name and on My classes. */}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <strong className="truncate text-card-title leading-snug font-semibold">{course.name}</strong>
          <span className="truncate text-body text-muted">{course.section}</span>
          <span className="truncate text-body text-muted">{courseCode(course)} · Next class {course.next}</span>
        </span>
        <ArrowUpRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full w-full items-center gap-4 rounded-card border border-line bg-surface p-4 text-left font-sans text-ink transition hover:border-primary-300 focus-visible:outline-3 focus-visible:outline-focus motion-reduce:transition-none"
    >
      <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-control", toneFor(index))}>
        <SubjectIcon subject={`${course.name} ${course.subject}`} className="size-6" />
      </span>
      {/* Everything the old table listed (D-094): code, section, instructor, room, next class.
          The icons are decoration, so each fact says what it is to a screen reader. */}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="text-card-title font-semibold leading-snug">{course.name}</strong>
        <span className="text-body text-muted">{course.section}</span>
        <span className="mt-1 flex flex-col gap-1 text-body text-muted">
          <span className="flex items-start gap-1.5">
            <GraduationCap aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span><span className="sr-only">Instructor: </span>{course.teacher}</span>
          </span>
          <span className="flex items-start gap-1.5">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span><span className="sr-only">Room: </span>{course.room}</span>
          </span>
          <span className="flex items-start gap-1.5">
            <CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{courseCode(course)} · Next class {course.next}</span>
          </span>
        </span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
    </button>
  );
}
