import { ChevronRight, FolderTree } from "lucide-react";
import { useNavigate } from "react-router";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { moduleTree } from "../../../../shared/lib/moduleTree";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { instructorPaths } from "../../paths";
import type { ClassTabProps } from "./shared";

/**
 * The class's top-level modules as buttons; each opens the module on its own
 * page (matching the student Modules tab), without showing contents inline.
 */
export function ModulesTab({ room, content }: ClassTabProps) {
  const navigate = useNavigate();
  const tree = moduleTree(content.modules);

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading title="Modules" description="Select a module to view or add assignments, assessments, and materials." count={tree.length} />
      {tree.length ? (
        <ul aria-label="Modules" className="m-0 flex list-none flex-col gap-3 p-0">
          {tree.map(({ module }) => (
            <li key={module.id}>
              <button
                type="button"
                onClick={() => navigate(instructorPaths.module(room.id, module.id), { state: { fromModules: true } })}
                className="group flex min-h-27 w-full items-center gap-4 rounded-card border border-line bg-surface p-4 text-left font-sans text-ink transition-colors hover:border-primary-300 hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus motion-reduce:transition-none"
              >
                <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-100 text-primary-700">
                  <FolderTree className="size-5" />
                </span>
                <strong className="min-w-0 flex-1 text-card-title font-semibold">{module.title}</strong>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<FolderTree />} title="No modules yet" />
      )}
    </div>
  );
}
