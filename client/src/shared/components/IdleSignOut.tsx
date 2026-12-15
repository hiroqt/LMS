import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useServerKeepAlive } from "../session/authApi";
import { endSession, type LoginState } from "../session/session";
import { useIdleTimer } from "../session/useIdleTimer";
import { Button } from "../ui/Button";
import { Dialog, DialogContent } from "../ui/Dialog";

export interface IdleSignOutProps {
  /** Whether the page has changes that aren't saved. The warning then says they will be lost. */
  hasUnsavedChanges?: () => boolean;
}

/** "Signing out in 0:42". A timer is not read aloud as it changes; it can be read on demand. */
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <p role="timer" className="m-0 text-body">
      Signing out in <span className="font-semibold tabular-nums">{clock}</span>
    </p>
  );
}

/**
 * Signs the Student and Instructor workspaces out after 5 minutes without activity, with a warning
 * a minute before (D-078). Mounted once by each workspace. Every way the session ends (this timer,
 * Sign out, another tab) leads here, and from here to /login. After an idle sign-out, signing in
 * again returns to this page.
 */
export function IdleSignOut({ hasUnsavedChanges }: IdleSignOutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const here = `${location.pathname}${location.search}${location.hash}`;
  const { signOutAt, stay } = useIdleTimer((reason) => {
    const state: LoginState = reason === "manual" ? { signedOut: reason } : { signedOut: reason, next: here };
    navigate("/login", { replace: true, state });
  });
  // The API's own session (Phase B): kept alive while the person is here, and noticed when it ends.
  useServerKeepAlive();
  const open = signOutAt !== null;
  const unsaved = open && (hasUnsavedChanges?.() ?? false);

  return (
    // Closing the warning any way (Esc, the close button, outside it) keeps the person signed in.
    <Dialog open={open} onOpenChange={(next) => !next && stay()}>
      {signOutAt !== null && (
        <DialogContent
          title="You’re about to be signed out"
          description={
            unsaved
              ? "The LMS signs out after 5 minutes without activity. Changes on this page that aren’t saved will be lost."
              : "The LMS signs out after 5 minutes without activity."
          }
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-idle-stay]")?.focus();
          }}
          footer={
            <>
              <Button variant="secondary" onClick={() => endSession("manual")}>Sign out now</Button>
              <Button data-idle-stay onClick={stay}>Stay signed in</Button>
            </>
          }
        >
          <Countdown until={signOutAt} />
        </DialogContent>
      )}
    </Dialog>
  );
}
