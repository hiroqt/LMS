import { Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../shared/ui/Button";
import { Dialog, DialogClose, DialogContent } from "../../../shared/ui/Dialog";
import { useToast } from "../../../shared/ui/toast/useToast";
import { useInstructorActions, type UngradedStudent } from "../api/actions";

/**
 * Shared Close / Reopen action and centered refused-close modal for assignments and assessments.
 */
export function useCourseworkClose(classId: string, item: { id: string; title: string; closed?: boolean; draft?: boolean } | undefined) {
  const toast = useToast();
  const actions = useInstructorActions();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<UngradedStudent[]>([]);

  if (!item || item.draft) {
    return { button: null, refusalAlert: null };
  }

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    if (item.closed) {
      const result = await actions.reopenCoursework(classId, item.id);
      setBusy(false);
      toast.show(result.ok ? { title: "Reopened", description: `${item.title} accepts work again.`, tone: "success" } : { title: "Could not reopen", description: result.message, tone: "danger" });
      return;
    }
    const result = await actions.closeCoursework(classId, item.id);
    setBusy(false);
    setRefused(result.ungraded);
    if (result.ok) toast.show({ title: "Closed", description: `${item.title} no longer accepts work.`, tone: "success" });
    else if (!result.ungraded.length) toast.show({ title: "Could not close", description: result.message, tone: "danger" });
  };

  const button = (
    <Button
      variant="secondary"
      loading={busy}
      aria-label={`${item.closed ? "Reopen" : "Close"} ${item.title}`}
      onClick={() => void toggle()}
      icon={item.closed ? <LockOpen aria-hidden className="size-4" /> : <Lock aria-hidden className="size-4" />}
    >
      {item.closed ? "Reopen" : "Close"}
    </Button>
  );

  const refusalAlert = (
    <Dialog open={refused.length > 0} onOpenChange={(open) => !open && setRefused([])}>
      {refused.length > 0 && (
        <DialogContent
          title={`${item.title} cannot close yet`}
          description={`Still to grade (${refused.length}):`}
          footer={
            <DialogClose asChild>
              <Button variant="secondary">OK</Button>
            </DialogClose>
          }
        >
          <ul aria-label={`Still to grade for ${item.title}`} className="m-0 flex max-h-60 list-disc flex-col gap-1 overflow-y-auto pl-5 text-body text-ink">
            {refused.map((student) => (
              <li key={student.studentId}>{student.name}</li>
            ))}
          </ul>
        </DialogContent>
      )}
    </Dialog>
  );

  return { button, refusalAlert };
}
