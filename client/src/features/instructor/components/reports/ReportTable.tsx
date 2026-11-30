import type { ReactNode } from "react";

/**
 * A report's numbers as a real table (C-016): a caption, column headers, and the item's name as
 * each row's header, in a focusable frame that scrolls sideways on a phone (C-013).
 */
export function ReportTable({ caption, head, rows }: { caption: string; head: string[]; rows: Array<{ key: string; name: ReactNode; cells: ReactNode[] }> }) {
  return (
    <div role="region" aria-label={caption} tabIndex={0} className="overflow-x-auto rounded-card border border-line focus-visible:outline-3 focus-visible:outline-focus print:overflow-visible">
      <table className="w-full border-collapse text-left text-body">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-canvas text-muted">
          <tr>
            {head.map((label, i) => (
              <th key={label} scope="col" className={`px-3 py-2 font-medium whitespace-nowrap ${i === 0 ? "" : "text-right"}`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-line">
              <th scope="row" className="px-3 py-2 font-medium">{row.name}</th>
              {row.cells.map((value, i) => (
                <td key={head[i + 1] ?? i} className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
