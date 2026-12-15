import { FolderTree } from "lucide-react";
import { Button } from "../../../shared/ui/Button";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { useGuardedNavigate } from "../hooks/useGuardedNavigate";
import { instructorPaths } from "../paths";

/**
 * In place of a create form when the class has no module yet (D-104): every material,
 * assignment and assessment goes in a module, so the module comes first.
 */
export function NeedsModule({ classId, what }: { classId: string; what: "material" | "assignment" | "assessment" }) {
  const navigate = useGuardedNavigate();
  return (
    <EmptyState
      icon={<FolderTree />}
      title="Add a module first"
      description={`Every ${what} goes in a module, and this class has none yet. Add one on the Modules tab, then come back.`}
      action={<Button onClick={() => navigate(instructorPaths.classPage(classId, "Modules"))}>Go to Modules</Button>}
    />
  );
}
