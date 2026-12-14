import { useAccount } from "../../../shared/session/useAuthSession";

export interface AdminIdentity {
  /** In the profile. */
  name: string;
  /** In the greeting. */
  firstName: string;
  subtitle: string;
}

/**
 * Who the admin is, for the greeting and the profile. With ISMS accounts it is the signed-in
 * account (ISMS gives the first name). Where the LMS API has no sign-in (Development and Demo
 * mode) there is no person, so the page says "Demo admin" rather than inventing one.
 */
export function useAdminIdentity(): AdminIdentity {
  const account = useAccount();
  return account
    ? { name: account.name, firstName: account.name, subtitle: "Administrator" }
    : { name: "Demo admin", firstName: "Admin", subtitle: "Administrator · Demo mode" };
}
