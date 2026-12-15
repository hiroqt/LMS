import { useEffect, useState } from "react";
import type { Account } from "../../shared/session/account";
import { postChooseAccount, signInMessage, type AccountOption } from "../../shared/session/authApi";
import { startSession } from "../../shared/session/session";
import { demoSignIn } from "./api/demoAccount";
import { AccountDialog } from "./components/AccountDialog";
import { BrandMark } from "./components/BrandMark";
import { SignInForm } from "./components/SignInForm";
import { WorkspaceDialog } from "./components/WorkspaceDialog";
import { COLLEGE_NAME } from "./data/collegeProfile";
import type { SignIn, SignInResult, WorkspaceRole } from "./types";

/** Picks one of the accounts an email has (Phase B). Tests pass their own. */
export type ChooseAccount = (option: AccountOption) => Promise<Account>;

const chooseOnServer: ChooseAccount = async (option) => {
  try {
    return await postChooseAccount(option.key);
  } catch (error) {
    throw new Error(signInMessage(error), { cause: error });
  }
};

// Read once at load, so rendering stays pure.
const COPYRIGHT_YEAR = new Date().getFullYear();

/**
 * /login (D-044, D-080): the sign-in form alone, centered on the LMS green background.
 * Portrait and desktop: one column. A phone held sideways (`landscape-short`): a wider card
 * with the brand, heading, and Demo accounts beside the form so it fits the short screen.
 * Demo sign-in: an account with one workspace opens it directly; one with several chooses in
 * "Choose a workspace". ISMS accounts (Phase B): the account opens its own workspace; an email with
 * several accounts chooses one in "Choose an account".
 */
export default function LoginPage({
  onNavigateRole,
  signIn = demoSignIn,
  chooseAccount = chooseOnServer,
  demo = true,
  notice,
  school,
}: {
  onNavigateRole: (role: string) => void;
  /** The account service. Defaults to the demo stand-in; tests pass their own. */
  signIn?: SignIn;
  /** Signs in with one of an email's accounts. */
  chooseAccount?: ChooseAccount;
  /** The demo sign-in: shows the Demo accounts menu. */
  demo?: boolean;
  /** Why the person is here, e.g. signed out after 5 minutes without activity (D-078). */
  notice?: string;
  /** The school's own sign-in notice and help address, set by an admin (D-105). */
  school?: { signInNotice: string; supportEmail: string };
}) {
  const [workspaceRoles, setWorkspaceRoles] = useState<WorkspaceRole[] | null>(null);
  const [accountChoices, setAccountChoices] = useState<AccountOption[] | null>(null);

  useEffect(() => {
    document.title = "TMCC LMS · Sign in";
  }, []);

  /** Signed in with an ISMS account: the workspace opens for that account's role only. */
  const openAccount = (account: Account) => {
    startSession([account.role]);
    onNavigateRole(account.role);
  };

  const onSignedIn = (result: SignInResult) => {
    if ("account" in result) return openAccount(result.account);
    if ("choices" in result) return setAccountChoices(result.choices);
    // The demo sign-in opens the workspaces (D-078).
    const { roles } = result;
    startSession(roles);
    const [only] = roles;
    if (roles.length === 1 && only) onNavigateRole(only);
    else setWorkspaceRoles(roles);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-primary-800 font-sans text-ink">
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:gap-6 sm:px-6 sm:py-10 landscape-short:gap-2 landscape-short:px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] landscape-short:py-3">
        {/* Why the person is here (D-078): above the card, so the card itself keeps its layout. */}
        {notice && <p role="status" className="m-0 w-full max-w-md rounded-control bg-info-soft p-3 text-body text-info landscape-short:max-w-3xl">{notice}</p>}
        {school?.signInNotice && <p role="note" className="m-0 w-full max-w-md rounded-control bg-surface p-3 text-body whitespace-pre-line text-ink landscape-short:max-w-3xl">{school.signInNotice}</p>}
        <div className="w-full max-w-md rounded-card bg-surface p-5 sm:p-8 landscape-short:max-w-3xl landscape-short:px-6 landscape-short:py-4">
          <SignInForm brand={<BrandMark />} signIn={signIn} onSignedIn={onSignedIn} demo={demo} />
        </div>
        <footer className="text-center text-body text-primary-100">
          {school?.supportEmail && (
            <p className="m-0 mb-1">
              Need help signing in? <a href={`mailto:${school.supportEmail}`} className="font-semibold text-white underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white">{school.supportEmail}</a>
            </p>
          )}
          <p>© {COPYRIGHT_YEAR} {COLLEGE_NAME}</p>
        </footer>
      </main>

      <WorkspaceDialog roles={workspaceRoles} onClose={() => setWorkspaceRoles(null)} onChoose={onNavigateRole} />
      <AccountDialog accounts={accountChoices} onClose={() => setAccountChoices(null)} onChoose={async (option) => openAccount(await chooseAccount(option))} />
    </div>
  );
}
