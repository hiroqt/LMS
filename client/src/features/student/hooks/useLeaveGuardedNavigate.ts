import { useContext } from "react";
import { useNavigate } from "react-router";
import { LeaveGuardContext } from "../leaveGuard";

/** Navigates through the workspace's leave guard; outside the workspace (tests), navigates directly. */
export function useLeaveGuardedNavigate(): (to: string | (() => void)) => void {
  const guard = useContext(LeaveGuardContext);
  const navigate = useNavigate();
  if (guard) return guard.navigate;
  return (to) => (typeof to === "string" ? void navigate(to) : to());
}
