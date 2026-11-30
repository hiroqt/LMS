import { Award, CircleAlert } from "lucide-react";
import { Badge } from "../../../shared/ui/Badge";
import { formatPoints } from "../api/work";

export interface ScoreBannerProps {
  /** Final score awarded by the instructor. */
  score: number;
  /** Maximum possible points for the material. */
  maxPoints: number;
  /** Section heading label; defaults to "Your grade". */
  heading?: string;
  /** Optional id for the heading element, used by aria-labelledby. */
  headingId?: string;
  /** True when the instructor recorded a grade without a student submission. */
  notHandedIn?: boolean;
  /** Optional instructor feedback note. */
  feedback?: string | null;
  /** "banner" for top-of-page hero card; "embedded" for nesting inside GradeSummary. */
  variant?: "banner" | "embedded";
}

export interface ScoreMeterProps {
  /** Final score awarded by the instructor. */
  score: number;
  /** Maximum possible points for the material. */
  maxPoints: number;
  /** Use warning styling when the instructor graded work that was not handed in. */
  notHandedIn?: boolean;
}

/**
 * Large tabular score numeral, percentage badge, and progress bar for graded work.
 */
export function ScoreMeter({ score, maxPoints, notHandedIn = false }: ScoreMeterProps) {
  const safeMax = maxPoints > 0 ? maxPoints : 0;
  const percent = safeMax > 0 ? Math.min(100, Math.max(0, Math.round((score / safeMax) * 100))) : 0;
  const scoreText = formatPoints(score);
  const maxText = formatPoints(maxPoints);
  const accentText = notHandedIn ? "text-warning" : "text-success";
  const trackTone = notHandedIn ? "bg-accent-200" : "bg-success-200";
  const fillTone = notHandedIn ? "bg-warning" : "bg-success";

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong className={`font-sans text-display font-semibold tabular-nums ${accentText}`}>{scoreText}</strong>
          <span className="text-body-lg font-medium text-ink">/ {maxText} points</span>
        </div>
        <Badge tone={notHandedIn ? "warning" : "success"} className="bg-surface font-semibold ring-1 ring-inset ring-line">
          {percent}%
        </Badge>
      </div>

      <div
        role="progressbar"
        aria-label={`Score ${scoreText} out of ${maxText} points`}
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className={`h-2.5 w-full overflow-hidden rounded-full ${trackTone}`}
      >
        <div className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${fillTone}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/**
 * Visually prominent score display shown when an instructor has graded a student's work,
 * featuring a large tabular numeral, percentage badge, progress bar, and optional feedback.
 */
export function ScoreBanner({
  score,
  maxPoints,
  heading = "Your grade",
  headingId,
  notHandedIn = false,
  feedback,
  variant = "banner",
}: ScoreBannerProps) {
  const containerTone = notHandedIn
    ? "border-warning/40 bg-warning-soft"
    : "border-success/40 bg-success-soft";
  const accentText = notHandedIn ? "text-warning" : "text-success";
  const iconWrap = notHandedIn ? "bg-warning text-white" : "bg-success text-white";

  const frame =
    variant === "banner"
      ? `flex flex-col gap-3 rounded-card border-2 p-5 ${containerTone}`
      : `flex flex-col gap-3 rounded-control border p-4 ${containerTone}`;

  const HeaderTag = variant === "banner" ? "h2" : "h3";

  return (
    <section aria-labelledby={headingId} aria-label={headingId ? undefined : heading} className={frame}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <HeaderTag id={headingId} className={`m-0 flex items-center gap-2.5 font-sans text-card-title font-semibold ${accentText}`}>
          <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-control ${iconWrap}`}>
            {notHandedIn ? <CircleAlert className="size-4" /> : <Award className="size-4" />}
          </span>
          {heading}
        </HeaderTag>
        {notHandedIn && <Badge tone="warning">Not handed in</Badge>}
      </div>

      <ScoreMeter score={score} maxPoints={maxPoints} notHandedIn={notHandedIn} />

      {feedback && <p className="m-0 rounded-control bg-surface/80 p-3 text-body text-ink">{feedback}</p>}
    </section>
  );
}
