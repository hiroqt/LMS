import { percent } from "../../api/reports";

/**
 * Plain horizontal bars with the number written on each (D-078, as the dashboards' charts). The
 * same numbers are in the table beside every chart, so the bars are hidden from screen readers.
 */
export function PercentBars({ items, highlight }: { items: Array<{ key: string; label: string; value: number | null }>; highlight?: string }) {
  return (
    <ul aria-hidden className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_3.5rem] items-center gap-3 text-body">
          <span className={item.key === highlight ? "truncate font-semibold text-ink" : "truncate text-muted"}>{item.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-canvas print:border print:border-line">
            <span className="block h-full rounded-full bg-primary-600 print:bg-ink" style={{ width: `${Math.max(0, Math.min(100, item.value ?? 0))}%` }} />
          </span>
          <span className="text-right font-semibold tabular-nums">{percent(item.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** How many students scored in each band, as columns with the count above each (D-078). */
export function SpreadColumns({ counts, bands }: { counts: number[]; bands: string[] }) {
  const most = Math.max(1, ...counts);
  return (
    <div aria-hidden className="grid h-48 grid-cols-10 items-end gap-1 border-b border-line-strong sm:gap-2">
      {counts.map((count, i) => (
        <div key={bands[i]} className="flex h-full flex-col items-center justify-end gap-1">
          <span className="text-body font-semibold tabular-nums">{count}</span>
          <span className="w-full rounded-t-control bg-primary-600 print:bg-ink" style={{ height: `${(count / most) * 80}%`, minHeight: count ? "0.25rem" : 0 }} />
        </div>
      ))}
    </div>
  );
}
