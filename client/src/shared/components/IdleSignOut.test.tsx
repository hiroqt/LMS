import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { endSession, IDLE_LIMIT_MS, readSession, startSession, takeEndedHere, WARNING_MS, type LoginState } from "../session/session";
import { IdleSignOut } from "./IdleSignOut";

const T0 = Date.parse("2026-10-23T01:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  startSession(["student"], T0);
});

afterEach(() => {
  endSession();
  takeEndedHere();
  localStorage.clear();
  vi.useRealTimers();
});

function Login() {
  const state = useLocation().state as LoginState;
  return <output aria-label="login state">{JSON.stringify(state)}</output>;
}

function setup(props: { hasUnsavedChanges?: () => boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={["/student/assessments/4/quiz?q=2"]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<IdleSignOut {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const loginState = () => JSON.parse(screen.getByRole("status", { name: "login state" }).textContent ?? "null") as LoginState;

describe("IdleSignOut", () => {
  it("warns a minute before, with a countdown, and focuses Stay signed in", async () => {
    setup();
    advance(IDLE_LIMIT_MS - WARNING_MS);
    const dialog = screen.getByRole("dialog", { name: "You’re about to be signed out" });
    expect(dialog).toHaveAccessibleDescription("The LMS signs out after 5 minutes without activity.");
    expect(screen.getByRole("timer")).toHaveTextContent("Signing out in 1:00");
    expect(screen.getByRole("button", { name: "Stay signed in" })).toHaveFocus();
    advance(18_000);
    expect(screen.getByRole("timer")).toHaveTextContent("Signing out in 0:42");
    vi.useRealTimers();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("goes to /login at 5 minutes and comes back to the same page after signing in", () => {
    setup();
    advance(IDLE_LIMIT_MS);
    expect(loginState()).toEqual({ signedOut: "idle", next: "/student/assessments/4/quiz?q=2" });
    expect(readSession()).toBeNull();
  });

  it("Stay signed in, Esc, and the close button keep the person signed in", () => {
    setup();
    for (const close of [
      () => fireEvent.click(screen.getByRole("button", { name: "Stay signed in" })),
      () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }),
      () => fireEvent.click(screen.getByRole("button", { name: "Close" })),
    ]) {
      advance(IDLE_LIMIT_MS - WARNING_MS);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      act(close);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    }
    expect(readSession()).not.toBeNull();
  });

  it("Sign out now goes to /login without coming back to the page", () => {
    setup();
    advance(IDLE_LIMIT_MS - WARNING_MS);
    act(() => fireEvent.click(screen.getByRole("button", { name: "Sign out now" })));
    expect(loginState()).toEqual({ signedOut: "manual" });
  });

  it("says unsaved changes would be lost when the page has some", () => {
    setup({ hasUnsavedChanges: () => true });
    advance(IDLE_LIMIT_MS - WARNING_MS);
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "The LMS signs out after 5 minutes without activity. Changes on this page that aren’t saved will be lost.",
    );
  });

  it("follows Sign out from anywhere in the workspace", () => {
    setup();
    act(() => endSession("manual"));
    expect(loginState()).toEqual({ signedOut: "manual" });
  });
});
