import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell, type NavItem } from "./AppShell";

const nav: NavItem[] = [{ id: "today", label: "Dashboard", icon: <span /> }];

function renderShell(focusMode?: boolean) {
  return render(
    <AppShell roleLabel="Student" navLabel="Main navigation" nav={nav} activeId="today" onNavigate={() => {}} mobileNav="bottom" pageKey="/student" focusMode={focusMode} topbarActions={<button type="button">Log out</button>}>
      <h1>Quiz</h1>
    </AppShell>,
  );
}

describe("AppShell focus mode", () => {
  // jsdom has no matchMedia; the shell asks it whether the screen is wide.
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  });

  it("shows the navigation, top bar, and skip link normally", () => {
    renderShell();
    expect(screen.getAllByRole("navigation", { name: "Main navigation" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Skip to main content" })).toBeInTheDocument();
  });

  it("shows the page alone: no navigation, top bar, or skip link", () => {
    renderShell(true);
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { name: "Quiz" }));
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Workspace" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Log out" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Skip to main content" })).toBeNull();
  });
});
