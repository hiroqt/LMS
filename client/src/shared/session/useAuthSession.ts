import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { applyAuthSession, currentAccount, subscribeAccount, type Account, type AuthSession } from "./account";

export const authSessionKey = ["auth", "session"] as const;

/**
 * How the LMS API signs people in, and who is signed in (GET /api/auth/session), once per page
 * load. The API client is imported on demand so the entry bundle stays lean (C-009).
 */
export function useAuthSession() {
  return useQuery({
    queryKey: authSessionKey,
    queryFn: async ({ signal }): Promise<AuthSession> => {
      const { fetchAuthSession } = await import("./authApi");
      const session = await fetchAuthSession(signal);
      applyAuthSession(session);
      return session;
    },
    staleTime: Infinity,
    retry: 1,
    networkMode: "always",
    refetchOnWindowFocus: false,
  });
}

/** The signed-in ISMS account in this tab, or null (signed out, or no sign-in on this server). */
export function useAccount(): Account | null {
  return useSyncExternalStore(subscribeAccount, currentAccount, () => null);
}
