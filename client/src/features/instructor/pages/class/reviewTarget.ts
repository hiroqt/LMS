import { moduleOriginState } from "../../hooks/useModuleOrigin";
import type { ReviewItem } from "../../api/selectors";
import type { RoleStore } from "../../api/types";
import { instructorPaths } from "../../paths";

/**
 * Where a submission waiting for review is graded (D-096): an assignment's grading page with the
 * student chosen, or an exam's with the attempt open. The state lets Back return to the
 * coursework's top-level module when it has one.
 */
export function reviewTarget(store: RoleStore, item: ReviewItem): { path: string; state?: unknown } {
  const coursework = item.kind === "activity"
    ? store.activities.find((activity) => activity.id === item.courseworkId)
    : store.exams.find((exam) => exam.id === item.courseworkId);
  const module = coursework?.moduleId ? store.modules.find((entry) => entry.id === coursework.moduleId) : undefined;
  const top = module?.parentId ? store.modules.find((entry) => entry.id === module.parentId) ?? module : module;
  const path = item.kind === "activity"
    ? instructorPaths.assignmentGrading(item.classroomId, item.courseworkId, { student: item.student?.id })
    : instructorPaths.examGrading(item.classroomId, item.courseworkId, "submissions", { review: item.id });
  return top ? { path, state: moduleOriginState({ id: top.id, title: top.title }) } : { path };
}
