import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { CourseCode } from "./CourseCode";

export interface CourseFact {
  label: string;
  value: ReactNode;
  icon: ReactNode;
}

export interface CourseHeaderProps {
  code: string;
  section: string;
  term: string;
  title: string;
  /** The subject area, e.g. "Programming fundamentals". */
  subject?: string;
  facts: CourseFact[];
  breadcrumbLabel: string;
  onBreadcrumb: () => void;
  actions?: ReactNode;
  /**
   * The instructor's class page (D-084): the path, code, section, and term on one line, the
   * title beside the actions, and the facts as one short line, so the tabs below are in view.
   */
  compact?: boolean;
  /**
   * A flat background in the class's own color (`fillFor`, D-093), in place of the white
   * surface. Full header only; one flat tint (C-019).
   */
  fill?: string;
}

/**
 * The top of a course page, set like a syllabus header: code, section, and
 * term on one line, the course title as the page's h1, then the facts a
 * student or instructor looks up most (who, where, how many, when next).
 */
export function CourseHeader({ code, section, term, title, subject, facts, breadcrumbLabel, onBreadcrumb, actions, compact = false, fill }: CourseHeaderProps) {
  if (compact) {
    return (
      <header className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 font-sans text-ink sm:px-6 sm:py-5">
        <nav aria-label="Breadcrumb">
          <ol className="m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-1 p-0 text-body text-muted">
            <li>
              <button type="button" onClick={onBreadcrumb} className="-mx-1 min-h-touch rounded-control border-0 bg-transparent px-1 font-sans font-medium text-primary-700 underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus">
                {breadcrumbLabel}
              </button>
            </li>
            <li aria-hidden>›</li>
            <li aria-current="page" className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <CourseCode code={code} />
              <span>{section}</span>
              {/* ISMS may send no term name; then there is no "·" and no placeholder. */}
              {term && (
                <>
                  <span aria-hidden>·</span>
                  <span>{term}</span>
                </>
              )}
            </li>
          </ol>
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 tabIndex={-1} className="m-0 min-w-0 text-page-mobile font-semibold tracking-tight outline-none sm:text-page">{title}</h1>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1 text-body text-muted">
          {facts.map((fact) => (
            <div key={fact.label} className="flex items-center gap-1.5">
              <dt className="sr-only">{fact.label}</dt>
              <span aria-hidden className="inline-flex text-primary-700 [&>svg]:size-4">{fact.icon}</span>
              <dd className="m-0 font-medium text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </header>
    );
  }
  return (
    <header className={cn("overflow-hidden rounded-card border border-line bg-surface font-sans text-ink", fill)}>
      <div className="flex flex-col gap-4 p-5 sm:p-7">
        <nav aria-label="Breadcrumb">
          <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-body text-muted">
            <li>
              <button type="button" onClick={onBreadcrumb} className="min-h-touch rounded-control border-0 bg-transparent px-1 font-sans font-medium text-primary-700 underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus">
                {breadcrumbLabel}
              </button>
            </li>
            <li aria-hidden>›</li>
            <li aria-current="page">{code} · {section}</li>
          </ol>
        </nav>
        <div className="flex flex-col gap-2">
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-muted">
            {/* On a class color the green code chip would vanish into a green fill. */}
            <CourseCode code={code} tone={fill ? "onColor" : "neutral"} />
            <span>{section}</span>
            {term && (
              <>
                <span aria-hidden>·</span>
                <span>{term}</span>
              </>
            )}
          </p>
          <h1 tabIndex={-1} className="m-0 text-page-mobile font-semibold tracking-tight outline-none sm:text-page">{title}</h1>
          {subject && <p className="m-0 text-body text-muted">{subject}</p>}
        </div>
        <dl className="m-0 grid grid-cols-1 gap-3 border-t border-line pt-4 min-[400px]:grid-cols-2 lg:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="flex items-center gap-2 text-body font-medium text-muted">
                <span aria-hidden className="inline-flex text-primary-700 [&>svg]:size-4">{fact.icon}</span>
                {fact.label}
              </dt>
              <dd className="m-0 pl-6 text-body font-medium">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}
