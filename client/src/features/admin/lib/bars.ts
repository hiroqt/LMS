import type { AdminDay } from "../api/types";
import type { Bar } from "../components/CountBars";

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

/** A yyyy-MM-dd day as a local date, so the label is the school's day whatever the browser's zone. */
function dayOf(date: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/**
 * One bar per day for a week; longer periods are added up in weeks counted back from today, so
 * the bars stay wide enough to read on a phone. `pick` chooses what to count.
 */
export function barsOf(series: AdminDay[], pick: (day: AdminDay) => number): Bar[] {
  if (series.length <= 7) {
    return series.map((day) => ({ label: weekday.format(dayOf(day.date)), name: longDate.format(dayOf(day.date)), count: pick(day) }));
  }
  const bars: Bar[] = [];
  for (let end = series.length; end > 0; end -= 7) {
    const week = series.slice(Math.max(0, end - 7), end);
    const first = week[0];
    const last = week.at(-1);
    if (!first || !last) continue;
    bars.unshift({
      label: shortDate.format(dayOf(first.date)),
      name: `${shortDate.format(dayOf(first.date))} to ${shortDate.format(dayOf(last.date))}`,
      count: week.reduce((sum, day) => sum + pick(day), 0),
    });
  }
  return bars;
}

export const totalOf = (series: AdminDay[], pick: (day: AdminDay) => number) => series.reduce((sum, day) => sum + pick(day), 0);
