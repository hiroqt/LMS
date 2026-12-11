import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../../shared/ui/Button";
import { Dialog, DialogClose, DialogContent } from "../../../shared/ui/Dialog";
import { LeaveGuardContext, type LeaveGuard, type LeavePrompt } from "../leaveGuard";

/**
 * Wraps the Student workspace. While a page holds a leave prompt (an assessment attempt in
 * progress), navigating through the guard opens a dialog with that prompt first.
 */
export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const routerNavigate = useNavigate();
  const prompts = useRef(new Map<string, LeavePrompt>());
  const [pending, setPending] = useState<{ to: string | (() => void); prompt: LeavePrompt } | null>(null);
  // The control that asked. The dialog has no Dialog.Trigger for Radix to return focus to (L-015).
  const askedFrom = useRef<HTMLElement | null>(null);
  const go = useCallback((to: string | (() => void)) => (typeof to === "string" ? void routerNavigate(to) : to()), [routerNavigate]);
  const guard = useMemo<LeaveGuard>(
    () => ({
      setPrompt: (owner, prompt) => {
        if (prompt) {
          prompts.current.set(owner, prompt);
          return;
        }
        prompts.current.delete(owner);
        // The page that asked is gone (a timer submitted the attempt, or browser Back), so there
        // is nothing left to ask about. Checked after React's commit, so a page that only
        // re-registers its prompt keeps the dialog open.
        queueMicrotask(() => {
          if (prompts.current.size === 0) setPending(null);
        });
      },
      navigate: (to) => {
        const prompt = [...prompts.current.values()].at(-1);
        if (prompt) {
          askedFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setPending({ to, prompt });
        } else go(to);
      },
    }),
    [go],
  );
  const leave = () => {
    const to = pending?.to;
    askedFrom.current = null;
    prompts.current.clear();
    setPending(null);
    if (to !== undefined) go(to);
  };

  return (
    <LeaveGuardContext.Provider value={guard}>
      {children}
      <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        {pending && (
          <DialogContent
            title={pending.prompt.title}
            description={pending.prompt.description}
            onCloseAutoFocus={(event) => {
              // Staying returns focus to the control that asked; leaving lets the next page take it.
              event.preventDefault();
              const target = askedFrom.current;
              askedFrom.current = null;
              if (target?.isConnected) target.focus();
            }}
            footer={
              <>
                <DialogClose asChild><Button variant="secondary">{pending.prompt.stay}</Button></DialogClose>
                <Button variant="danger" onClick={leave}>{pending.prompt.leave}</Button>
              </>
            }
          />
        )}
      </Dialog>
    </LeaveGuardContext.Provider>
  );
}
