import { ChevronRight, GraduationCap, LayoutDashboard, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { AccountOption } from "../../../shared/session/authApi";
import { Dialog, DialogContent } from "../../../shared/ui/Dialog";

const ROLE_LABEL = { student: "Student", instructor: "Instructor", admin: "Admin" } as const;

/**
 * "Choose an account" (Phase B): shown after signing in when the email has more than one ISMS
 * account the LMS accepts, e.g. a student who also works at the college. Lists the accounts the
 * API verified (`accounts`), and is closed while that is null. `onChoose` signs in with one; when it
 * fails, the dialog stays open and says why.
 */
export function AccountDialog({
  accounts,
  onClose,
  onChoose,
}: {
  accounts: AccountOption[] | null;
  onClose: () => void;
  onChoose: (account: AccountOption) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const choose = async (account: AccountOption) => {
    if (busy) return;
    setBusy(account.key);
    setFailure(null);
    try {
      await onChoose(account);
    } catch (error) {
      setFailure(error instanceof Error && error.message ? error.message : "That didn't work. Sign in again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={accounts !== null}
      onOpenChange={(open) => {
        if (open) return;
        setFailure(null);
        onClose();
      }}
    >
      <DialogContent title="Choose an account" description="This email has more than one account. Choose the one to open.">
        <ul className="flex flex-col gap-2" aria-busy={busy !== null || undefined}>
          {(accounts ?? []).map((account) => {
            const Icon = account.role === "instructor" ? GraduationCap : account.role === "admin" ? ShieldCheck : LayoutDashboard;
            return (
              <li key={account.key}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void choose(account)}
                  className="group flex min-h-touch w-full items-center gap-3 rounded-control border border-line-strong bg-surface p-3 text-left font-sans transition-colors duration-150 hover:border-primary-400 hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus disabled:cursor-wait"
                >
                  <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-100 text-primary-700 transition-colors duration-150 group-hover:bg-primary-700 group-hover:text-white">
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-card-title font-semibold text-ink">{ROLE_LABEL[account.role]} account</span>
                    <span className="text-body text-muted break-all">
                      {account.name}
                      {account.userName && account.userName !== account.name ? ` · ${account.userName}` : ""}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted transition-colors duration-150 group-hover:text-primary-700" />
                </button>
              </li>
            );
          })}
        </ul>
        {failure && (
          <p role="alert" className="m-0 mt-3 rounded-control bg-danger-soft p-3 text-body font-medium text-danger">
            {failure}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
