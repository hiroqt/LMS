import type { Account } from "../../shared/session/account";
import type { AccountOption } from "../../shared/session/authApi";

/** A workspace an account can open after signing in. */
export type WorkspaceRole = "student" | "instructor" | "admin";

export interface Credentials {
  email: string;
  password: string;
}

/**
 * What signing in gave:
 * - `roles`: the demo sign-in (D-078). The workspaces this account can open; more than one opens
 *   "Choose a workspace".
 * - `account`: signed in with an ISMS account (Phase B); it opens its own workspace.
 * - `choices`: the email has several ISMS accounts; one is picked in "Choose an account".
 */
export type SignInResult = { roles: WorkspaceRole[] } | { account: Account } | { choices: AccountOption[] };

export type SignIn = (credentials: Credentials) => Promise<SignInResult>;
