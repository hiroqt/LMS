import { expectNoAxeViolations, expectReadableText } from "./a11y";
import { expect, test, type Page } from "./fixtures";

// The Admin journeys of docs/ADMIN_USER_FLOW.md, rewritten with D-105: Admin reads the LMS API
// (school records from ISMS, activity from the LMS database) and no longer keeps records in the
// browser, so the old journeys that created and edited browser-local people, subjects, classrooms,
// enrollments and terms are gone with the data they edited. The suite runs against the Demo-mode
// API, where the school is the built-in practice school: 12 students, 4 instructors, 4 classes.

const nav = (page: Page) => page.getByRole("navigation", { name: "admin navigation" });

/** Opens a page from the sidebar. */
async function openPage(page: Page, item: RegExp) {
  await nav(page).getByRole("button", { name: item }).click();
  await expect(page.getByRole("heading", { level: 1, name: item })).toBeVisible();
}

async function openAdmin(page: Page) {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Good morning, Admin" })).toBeVisible();
}

test.describe("Admin", () => {
  test("OVERVIEW: the four totals are the API's and open their directories", async ({ page }) => {
    await openAdmin(page);
    // No invented person: the demo has no accounts, so the profile says so.
    await expect(page.getByRole("banner")).toContainText("Demo admin");
    // The whole school is not known without the ISMS gateway, and the page says that.
    await expect(page.getByRole("note").filter({ hasText: "not connected to the ISMS gateway" })).toBeVisible();

    // D-069: the name starts with what the cell shows ("12 Total students. View students").
    await page.getByRole("button", { name: /^12 Total students\b/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "User management" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Students" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Showing 1–12 of 12")).toBeVisible();

    await page.goBack();
    await page.getByRole("button", { name: /^4 Total faculty\b/ }).click();
    await expect(page.getByRole("tab", { name: "Staff" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("row", { name: /Angela Reyes/ })).toContainText("Teaching this term");

    await page.goBack();
    await page.getByRole("button", { name: /^4 Active courses\b/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Course management" })).toBeVisible();

    await page.goBack();
    await page.getByRole("button", { name: /^\d+ Active users\b/ }).click();
    await expect(page.getByRole("tab", { name: "Signed in to the LMS" })).toHaveAttribute("aria-selected", "true");
  });

  test("OVERVIEW: activity, learning analytics and integration status are shown, with no sample data", async ({ page }) => {
    await openAdmin(page);
    for (const title of ["Course activity", "Student activity", "System activity", "Learning analytics", "Integration status", "Recent activity"]) {
      await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${title}`) })).toBeVisible();
    }
    // Nothing has been handed in or recorded in the practice school: the panels say so, with no bars.
    const students = page.getByRole("region", { name: /^Student activity/ });
    await expect(students).toContainText("No work was handed in during the last 7 days.");
    await expect(page.getByText(/sample/i)).toHaveCount(0);

    await page.getByLabel("Activity period").selectOption("30");
    await expect(students).toContainText("No work was handed in during the last 30 days.");

    const learning = page.getByRole("list", { name: "Learning figures" });
    await expect(learning).toContainText("Handed in");
    await expect(learning).toContainText(/0 of \d+ expected/);

    const integrations = page.getByRole("region", { name: /^Integration status/ });
    await expect(integrations.getByRole("listitem").filter({ hasText: "LMS database" })).toContainText("Working");
    await expect(integrations.getByRole("listitem").filter({ hasText: "ISMS API" })).toContainText("Off");
  });

  test("USERS: people are found by search and filtered by status, and cannot be changed here", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^User management$/);
    await page.getByRole("textbox", { name: "Search students" }).fill("bautista");
    await expect(page.getByRole("row", { name: /Bautista, Ava/ })).toBeVisible();
    await expect(page.getByText("Showing 1–1 of 1")).toBeVisible();

    await page.getByLabel("Status in ISMS").selectOption("inactive");
    await expect(page.getByText("No one matches this search.")).toBeVisible();
    // Pagination stays in view for an empty result.
    await expect(page.getByRole("navigation", { name: "Students pages" })).toContainText("No records");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("Showing 1–12 of 12")).toBeVisible();

    // ISMS owns people: there is nothing to add, edit or deactivate.
    await expect(page.getByRole("button", { name: /add|edit|deactivate|delete/i })).toHaveCount(0);

    await page.getByRole("tab", { name: "Signed in to the LMS" }).click();
    await expect(page).toHaveURL(/\/admin\/users\?type=signed-in$/);
    await expect(page.getByText("No one has signed in to the LMS yet.")).toBeVisible();
  });

  test("COURSES: classes show what they hold and their class list; subjects are listed", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^Course management$/);
    await expect(page.getByText("Showing 1–4 of 4")).toBeVisible();
    await page.getByRole("textbox", { name: "Search classes" }).fill("IT204");
    const row = page.getByRole("row", { name: /IT204 Database Management Systems/ });
    await expect(row).toContainText("Daniel Cruz");
    await expect(row).toContainText("This term");
    await expect(page.getByText("Showing 1–1 of 1")).toBeVisible();

    await row.getByRole("button", { name: /^Class list of IT204/ }).click();
    const dialog = page.getByRole("dialog", { name: /^Class list: IT204/ });
    await expect(dialog.getByRole("listitem")).toHaveCount(12);
    await expect(dialog.getByRole("listitem").first()).toContainText("Enrolled");
    await expectNoAxeViolations(page);
    await page.keyboard.press("Escape");

    await page.getByRole("tab", { name: "Subjects" }).click();
    await expect(page).toHaveURL(/\/admin\/courses\?tab=subjects$/);
    await expect(page.getByRole("row", { name: /IT101/ })).toContainText("Introduction to Programming");
    await expect(page.getByRole("button", { name: /add|edit|delete/i })).toHaveCount(0);
  });

  test("ROLES: the three enforced roles, each with its ISMS account type; nothing to tick", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^Role management$/);
    const roles = page.getByRole("list", { name: "Roles" });
    await expect(roles.getByRole("heading", { level: 2 })).toHaveText(["Admin", "Instructor", "Student"]);
    await expect(roles.getByRole("region", { name: "Admin" })).toContainText("Type 1");
    await expect(roles.getByRole("region", { name: "Student" })).toContainText("Type 33");
    await expect(roles.getByRole("region", { name: "Instructor" })).toContainText("Open the admin workspace");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
  });

  test("TERMS: the current term and the school years and semesters, read-only", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^Academic terms$/);
    await expect(page.getByRole("region", { name: "Current term" })).toContainText("2026-2027 · 1st Semester");
    await expect(page.getByRole("region", { name: "School years", exact: true }).getByRole("row", { name: /2026-2027/ })).toContainText("Current");
    await expect(page.getByRole("region", { name: "Semesters", exact: true }).getByRole("row", { name: /1st Semester/ })).toContainText("4");
    await expect(page.getByRole("button", { name: /add|edit|archive|set as current/i })).toHaveCount(0);
  });

  test("SETTINGS: a bad value is refused; a saved notice survives a reload, is audited, and shows on sign-in", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^System configuration$/);
    const save = page.getByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();

    await page.getByLabel("School name").fill("Practice College");
    await page.getByLabel("Support email").fill("not-an-email");
    await save.click();
    await expect(page.getByText("Enter an email address like help@school.edu, or leave it empty.")).toBeVisible();

    await page.getByLabel("Support email").fill("help@example.test");
    await page.getByLabel("Sign-in notice").fill("The LMS is down for maintenance on Saturday morning.");
    await save.click();
    await expect(page.getByText("System configuration saved", { exact: true })).toBeVisible();
    await expect(save).toBeDisabled();

    await page.reload();
    await expect(page.getByLabel("School name")).toHaveValue("Practice College");
    // The server's own settings are shown, not edited.
    await expect(page.getByRole("region", { name: "Server settings" })).toContainText("Time zone");

    await openPage(page, /^Audit logs$/);
    await page.getByLabel("Category").selectOption("system");
    // The row names what changed, never the values. A demo identity has no name on record, so its id is shown.
    const change = page.getByRole("row", { name: /System configuration/ }).first();
    await expect(change).toContainText("demo-admin");
    await expect(change).toContainText("Changed school name, support email, sign-in notice");
    await expect(change).not.toContainText("maintenance");

    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("note")).toHaveText("The LMS is down for maintenance on Saturday morning.");
    await expect(page.getByRole("link", { name: "help@example.test" })).toBeVisible();
  });

  test("REPORTS: each report downloads a CSV the API wrote, and the download is audited", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^System reports$/);
    for (const [name, key] of [["Class activity", "classes"], ["Learning summary", "learning"], ["LMS accounts", "accounts"], ["Audit log", "audit"]] as const) {
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: `Download ${name} as CSV` }).click();
      expect((await download).suggestedFilename()).toMatch(new RegExp(`^lms-${key}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
    }
    await openPage(page, /^Audit logs$/);
    await page.getByLabel("Category").selectOption("reports");
    await expect(page.getByRole("row", { name: /Class activity/ }).first()).toBeVisible();
    await expect(page.getByText("Showing 1–4 of 4")).toBeVisible();
  });

  test("AUDIT: filters sit above the table, pagination always shows, and the log exports", async ({ page }) => {
    await openAdmin(page);
    await openPage(page, /^Audit logs$/);
    await expect(page.getByText("Nothing has been recorded yet.")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Audit log pages" })).toContainText("No records");
    await expect(page.getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export audit CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/^lms-audit-.*\.csv$/);
    // The export is itself recorded.
    await expect(page.getByRole("row", { name: /Audit log/ }).first()).toBeVisible();

    await page.getByLabel("Role").selectOption("student");
    await expect(page.getByText("No events match these filters.")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("Showing 1–1 of 1")).toBeVisible();
  });

  test("SEARCH: words typed in the top bar are searched in the directory by the API", async ({ page }) => {
    await openAdmin(page);
    await page.getByRole("textbox", { name: "Search admin workspace" }).fill("reyes");
    await page.getByRole("button", { name: /^Staff matching/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "User management" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Search staff" })).toHaveValue("reyes");
    await expect(page.getByRole("row", { name: /Angela Reyes/ })).toBeVisible();
    await expect(page.getByText("Showing 1–1 of 1")).toBeVisible();
  });

  test("MOBILE: the menu reaches Audit logs on a phone @mobile", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("button", { name: "Open menu" }).click();
    await openPage(page, /^Audit logs$/);
  });
});

test.describe("Admin signs in like every workspace (D-105)", () => {
  test.use({ signedIn: false });

  test("/admin asks for sign-in, and the demo admin account opens it", async ({ page }) => {
    await page.goto("/admin/audit");
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole("button", { name: "Demo accounts" }).click();
    await page.getByRole("menuitem", { name: /Admin/ }).click();
    await page.getByRole("button", { name: "Sign in to portal" }).click();
    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByRole("heading", { level: 1, name: "Audit logs" })).toBeVisible();
  });
});

const ADMIN_PAGES = ["/admin", "/admin/users", "/admin/users?type=staff", "/admin/users?type=signed-in", "/admin/courses", "/admin/courses?tab=subjects", "/admin/roles", "/admin/audit", "/admin/reports", "/admin/terms", "/admin/settings"];

/** A page is ready when its heading is up and nothing is still loading. */
async function settled(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^Loading|^Checking/ })).toHaveCount(0);
  await expect(page.getByRole("cell", { name: /^Loading/ })).toHaveCount(0);
}

test("every Admin page: zero axe violations and text of at least 14px @all", async ({ page }) => {
  test.slow(); // many page loads, each with a full axe scan (L-030)
  for (const path of ADMIN_PAGES) {
    await page.goto(path);
    await settled(page);
    await expectNoAxeViolations(page);
    await expectReadableText(page);
  }
});

test("no Admin page scrolls sideways at 320px @mobile", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ADMIN_PAGES) {
    await page.goto(path);
    await settled(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});
