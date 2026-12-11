import { useContext, useEffect, useId } from "react";
import { LeaveGuardContext, type LeavePrompt } from "../leaveGuard";

/**
 * While `prompt` is set, the workspace asks with it before navigating away, and the browser
 * asks before the tab reloads or closes (browsers show their own words there).
 */
export function useLeaveGuard(prompt: LeavePrompt | null) {
  const guard = useContext(LeaveGuardContext);
  const owner = useId();

  useEffect(() => {
    guard?.setPrompt(owner, prompt);
    return () => guard?.setPrompt(owner, null);
  }, [guard, owner, prompt]);

  const active = prompt !== null;
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need a return value to show the prompt.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}
