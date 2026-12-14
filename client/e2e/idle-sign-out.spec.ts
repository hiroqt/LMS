import { expectNoAxeViolations } from "./a11y";
import { seedAssignment } from "./assignmentFixtures";
import { API, expect, openRole, test, type Page } from "./fixtures";

/*
 * Sign-in check and sign-out after 5 minutes without activity (D-078, docs/CLASS_TOOLS_PLAN.md §1).
 * The suite's clock is installed by the fixture, so page.clock.runFor moves the idle clock.
 */

const MINUTE = 60_000;
const warning = (page: Page) => page.getByRole("dialog", { name: "You’re about to be signed out" });
const IDLE_NOTICE = "You were signed out after 5 minutes without activity. Sign in to continue.";

async function signIn(page: Page, workspace: RegExp) {
  await page.getByLabel("Email").fill("alex@example.com");
  await page.getByLabel("Password", { exact: true }).fill("demo-password");
  await page.getByRole("button", { name: "Sign in to portal" }).click();
  await page.getByRole("dialog", { name: "Choose a workspace" }).getByRole("button", { name: workspace }).click();
}

/**
 * Stops the page's clock and moves the mouse, so the idle clock starts from a known moment: the
 * suite's clock otherwise keeps running in real time between steps.
 */
async function freezeAndMove(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1_000);
  await page.mouse.move(20, 20);
  await page.mouse.move(60, 60);
}

/** Log out: the sidebar's on a computer, the top bar's on a Student phone (D-080). */
async function logOut(page: Page) {
  await page.getByRole("button", { name: "Log out" }).click();
}

test.describe("Signing in opens the workspaces", () => {
  test.use({ signedIn: false });

  test("a visit while signed out goes to sign-in, then back to the page asked for @all", async ({ page }) => {
    await page.goto("/student/tasks");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "signed out" })).toHaveCount(0);
    await signIn(page, /Student workspace/);
    await expect(page).toHaveURL(/\/student\/tasks$/);
    await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  });

  test("a workspace other than the page asked for opens its own home", async ({ page }) => {
    await page.goto("/student/tasks");
    await signIn(page, /Instructor workspace/);
    await expect(page).toHaveURL(/\/instructor$/);
  });

  // D-105: Admin reads real records through the LMS API, so it asks for sign-in like the others.
  test("Admin asks for sign-in too, then opens", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, /Admin workspace/);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("navigation", { name: "admin navigation" })).toBeVisible();
  });

  test("coming back after more than 5 minutes away counts as signed out", async ({ page }) => {
    await page.goto("/login");
    // The page's clock is the suite's, not Node's: work out "6 minutes ago" there.
    await page.evaluate((ago) => localStorage.setItem("tmcc-session", JSON.stringify({ roles: ["student", "instructor"], lastActive: Date.now() - ago })), 6 * MINUTE);
    await page.goto("/instructor");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("status")).toHaveText(IDLE_NOTICE);
  });
});

test.describe("Signed out after 5 minutes without activity", () => {
  test("at 4 minutes a warning counts down; Stay signed in keeps working @all", async ({ page }) => {
    await openRole(page, "student");
    await freezeAndMove(page);
    await page.clock.runFor(4 * MINUTE - 1_000);
    await expect(warning(page)).toHaveCount(0);
    await page.clock.runFor(1_000);
    await expect(warning(page)).toBeVisible();
    await expect(warning(page).getByRole("timer")).toHaveText("Signing out in 1:00");
    await expect(warning(page).getByRole("button", { name: "Stay signed in" })).toBeFocused();
    await page.clock.runFor(15_000);
    await expect(warning(page).getByRole("timer")).toHaveText("Signing out in 0:45");
    await page.clock.resume(); // axe waits on timers of its own
    await expectNoAxeViolations(page);

    await warning(page).getByRole("button", { name: "Stay signed in" }).click();
    await expect(warning(page)).toHaveCount(0);
    await page.clock.runFor(3 * MINUTE);
    await expect(warning(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/student$/);
  });

  test("at 5 minutes it signs out, says why, and signing in returns to the work as it was typed", async ({ page, sandbox }) => {
    const { courseworkId } = await seedAssignment(page, sandbox);
    await openRole(page, "student");
    await page.goto(`/student/assessments/${courseworkId}`);
    const card = page.getByRole("region", { name: "Your work" });
    await card.getByRole("textbox", { name: "Written answer" }).fill("Typed just before walking away.");

    await page.clock.runFor(5 * MINUTE + 1_000);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("status")).toHaveText(IDLE_NOTICE);

    // Back and the address bar don't get around it.
    await page.goto(`/student/assessments/${courseworkId}`);
    await expect(page).toHaveURL(/\/login$/);

    await signIn(page, /Student workspace/);
    await expect(page).toHaveURL(new RegExp(`/student/assessments/${courseworkId}$`));
    await expect(page.getByRole("textbox", { name: "Written answer" })).toHaveValue("Typed just before walking away.");
  });

  test("an instructor with unsaved changes is told they would be lost", async ({ page }) => {
    await openRole(page, "instructor");
    await page.goto("/instructor/classes/biology/assessments/new");
    await page.getByRole("textbox", { name: /^Assessment title/ }).fill("Unsaved quiz");
    await page.clock.runFor(4 * MINUTE);
    await expect(warning(page)).toContainText("Changes on this page that aren’t saved will be lost.");
  });

  test("activity in one tab keeps the others signed in, and Log out signs out every tab", async ({ page }) => {
    await openRole(page, "student");
    const other = await page.context().newPage();
    await other.goto("/student/tasks");
    await expect(other.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();

    await page.clock.runFor(3 * MINUTE);
    await other.mouse.move(40, 40);
    await other.mouse.move(80, 80);
    await page.clock.runFor(2 * MINUTE + 5_000);
    await expect(page).toHaveURL(/\/student$/);
    await expect(warning(page)).toHaveCount(0);

    await logOut(page);
    for (const tab of [page, other]) {
      await expect(tab).toHaveURL(/\/login$/);
      await expect(tab.getByRole("status")).toHaveText("You signed out.");
    }
    await other.goto("/student");
    await expect(other).toHaveURL(/\/login$/);
    await other.close();
  });

  test("a student waiting for a meeting to start is never signed out", async ({ page, sandbox, browserName }) => {
    test.skip(!process.env.E2E_LIVEKIT_URL || browserName !== "chromium", "Waiting for a meeting needs a LiveKit server (E2E_LIVEKIT_URL) and Chromium's fake camera and mic.");
    const created = await page.request.post(`${API}/api/classes/biology/meetings`, {
      headers: { "X-Demo-Sandbox": sandbox, "X-Demo-User-Id": "instructor-1", "X-Demo-Role": "instructor" },
      data: { title: "Lab check-in", scheduledStart: "2026-10-23T09:30:00+08:00" },
    });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: number };
    // Requests time out on the page's clock (10 s), so jumping 8 minutes at once would cut off the
    // waiting page's own retries. Step 4 s at a time and let each request finish.
    let pending = 0;
    page.on("request", () => pending++);
    page.on("requestfinished", () => pending--);
    page.on("requestfailed", () => pending--);
    await openRole(page, "student");
    await page.goto(`/student/meet/biology/${id}`);
    await page.getByRole("button", { name: "Join now" }).click();
    await expect(page.getByRole("heading", { name: "Waiting for the instructor" })).toBeVisible();
    for (let elapsed = 0; elapsed < 8 * MINUTE; elapsed += 4_000) {
      await page.clock.runFor(4_000);
      await expect.poll(() => pending).toBeLessThanOrEqual(0);
    }
    await expect(page).toHaveURL(new RegExp(`/student/meet/biology/${id}$`));
    await expect(warning(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Waiting for the instructor" })).toBeVisible();
  });
});
