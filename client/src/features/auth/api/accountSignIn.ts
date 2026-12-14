import { postLogin, signInMessage } from "../../../shared/session/authApi";
import type { Credentials, SignInResult } from "../types";

/**
 * Sign-in with ISMS accounts (Phase B): the email and password go to the LMS API, which checks them
 * with the school's gateway. Rejects with the API's own words (wrong password, inactive account,
 * guardian accounts, busy) so the form can show them as they are.
 */
export async function accountSignIn(credentials: Credentials): Promise<SignInResult> {
  try {
    const reply = await postLogin(credentials.email, credentials.password);
    return reply.status === "signedIn" ? { account: reply.user } : { choices: reply.accounts };
  } catch (error) {
    throw new Error(signInMessage(error), { cause: error });
  }
}

/** The server can't sign anyone in (no gateway and no demo identity). */
export async function unavailableSignIn(): Promise<SignInResult> {
  throw new Error("Sign-in is not set up on this server yet. Ask the LMS administrator.");
}
