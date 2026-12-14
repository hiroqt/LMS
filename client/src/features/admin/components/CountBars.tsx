export interface Bar {
  /** Shown under the bar, e.g. "Mon" or "Nov 17". */
  label: string;
  /** Read aloud with the number, e.g. "Monday, November 16". */
  name: string;
  count: number;
}

/**
 * Plain bars with the number on each, so the values are readable without hovering. Counts are
 * always real: a period with nothing in it says so instead of drawing bars.
 */
export function CountBars({ label, bars, unit, empty }: { label: string; bars: Bar[]; unit: string; empty: string }) {
  const max = Math.max(1, ...bars.map((bar) => bar.count));
  if (!bars.some((bar) => bar.count > 0)) return <p className="m-0 flex-1 text-body text-muted">{empty}</p>;
  return (
    // min-h-40, not h-40: in a panel at its own height, flex-1 alone would squash the bars to nothing.
    <ol aria-label={label} className="m-0 grid min-h-40 flex-1 list-none auto-cols-fr grid-flow-col items-end gap-1.5 p-0 sm:gap-2">
      {bars.map((bar) => (
        // Number, bar area, and day share fixed rows, so every label sits on one line.
        <li key={bar.name} className="grid h-full grid-rows-[auto_minmax(0,1fr)_auto] justify-items-center gap-1 font-sans">
          <span className="text-body font-semibold tabular-nums text-ink">
            {bar.count}
            <span className="sr-only"> {unit}, {bar.name}</span>
          </span>
          <span aria-hidden className="flex w-full items-end">
            <span className="w-full rounded-t-chip bg-primary-500" style={{ height: bar.count ? `${Math.max(4, (bar.count / max) * 100)}%` : "2px" }} />
          </span>
          <span aria-hidden className="w-full truncate text-center text-body text-muted">{bar.label}</span>
        </li>
      ))}
    </ol>
  );
}
