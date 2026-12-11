import { createContext } from "react";

/** What the "leave this page?" dialog says while a page asks to be left only on purpose. */
export interface LeavePrompt {
  title: string;
  description: string;
  /** The button that stays, which closes the dialog. */
  stay: string;
  /** The button that leaves. */
  leave: string;
}

/**
 * Leave guard for the Student workspace. The router is a plain BrowserRouter (no data
 * router, so no useBlocker; L-064): the shell and the quiz navigate through `navigate`
 * here, which first asks with the registered prompt while a page holds one (an assessment
 * attempt in progress). Reloading or closing the tab is covered by `beforeunload`.
 */
export interface LeaveGuard {
  /** A page (owner) holds a prompt, or releases it with null. */
  setPrompt: (owner: string, prompt: LeavePrompt | null) => void;
  /** Navigates, or first asks while a page holds a prompt. A function runs instead of a path. */
  navigate: (to: string | (() => void)) => void;
}

export const LeaveGuardContext = createContext<LeaveGuard | null>(null);
