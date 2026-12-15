import { expectNoAxeViolations, expectReadableText } from "./a11y";
import { API, expect, INSTRUCTOR, openRole, STUDENT, test } from "./fixtures";

// School announcements and employee birthdays from ISMS (D-107). The demo's school news holds posts
// for both sides and for another branch, so each test also proves what must not be there.

const school = /^School announcements/;

test("a student sees posts for everyone and for students, above the teachers' posts, and no birthdays @all", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await openRole(page, "student");
  await page.goto("/student/news");
  await expect(page.getByRole("heading", { level: 1, name: "News & Announcements" })).toBeVisible();

  const news = page.getByRole("region", { name: school });
  await expect(news.getByRole("heading", { level: 3 })).toHaveText(["Foundation Day program", "Scholarship applications are open"]);
  await expect(news.getByText("The program starts at 1:00 PM in the covered court.")).toBeVisible();
  await expect(news.getByText("This announcement has files. Open them in ISMS.")).toHaveCount(1);
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([school, /^Teacher announcements/]);

  await expect(page.getByText("Faculty meeting on Monday")).toHaveCount(0);
  await expect(page.getByText("Library hours at the North Campus")).toHaveCount(0);
  await expect(page.getByText(/birthday/i)).toHaveCount(0);
  expect(asked).not.toContain("/api/me/birthdays");
  await expectNoAxeViolations(page);
  await expectReadableText(page);
});

test("an instructor opens Announcements from the sidebar: posts for everyone and personnel, and this week's birthdays", async ({ page }) => {
  await openRole(page, "instructor");
  await page.getByRole("navigation", { name: "instructor navigation" }).getByRole("button", { name: "Announcements" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Announcements" })).toBeVisible();
  await expect(page).toHaveURL(/\/instructor\/announcements$/);

  await expect(page.getByRole("region", { name: school }).getByRole("heading", { level: 3 })).toHaveText(["Foundation Day program", "Faculty meeting on Monday"]);
  await expect(page.getByText("Scholarship applications are open")).toHaveCount(0);
  await expect(page.getByText("Library hours at the North Campus")).toHaveCount(0);

  const people = page.getByRole("list", { name: "Birthdays this week" }).getByRole("listitem");
  await expect(people).toHaveCount(3);
  await expect(page.getByText("Oct 19 to Oct 25")).toBeVisible();
  // The pinned clock is Friday, October 23.
  await expect(people.filter({ hasText: "Today" })).toHaveText(/October 23, 2026.*Marco Villanueva/);
});

test("the API refuses birthdays to a student, whatever they ask for", async ({ page, sandbox }) => {
  const ask = (viewer: { id: string; role: string }, path: string) =>
    page.request.get(`${API}${path}`, { headers: { "X-Demo-Sandbox": sandbox, "X-Demo-User-Id": viewer.id, "X-Demo-Role": viewer.role } });
  expect((await ask(INSTRUCTOR, "/api/me/birthdays")).status()).toBe(200);
  expect((await ask(STUDENT, "/api/me/birthdays")).status()).toBe(403);
  const posts = await (await ask(STUDENT, "/api/me/school-announcements?audience=personnel&branchId=2")).text();
  expect(posts).toContain("Foundation Day program");
  expect(posts).not.toContain("Faculty meeting on Monday");
  expect(posts).not.toContain("North Campus");
});

test("with ISMS down, the teachers' announcements still show, and Try again reads the school's", async ({ page }) => {
  let down = true;
  await page.route("**/api/me/school-announcements", async (route) => {
    if (!down || route.request().method() === "OPTIONS") return route.continue();
    const origin = (await route.request().headerValue("origin")) ?? "*";
    return route.fulfill({
      status: 503, contentType: "application/problem+json", body: JSON.stringify({ title: "ISMS is unavailable", detail: "ISMS could not be reached." }),
      headers: { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true" },
    });
  });
  await openRole(page, "student");
  await page.goto("/student/news");
  await expect(page.getByRole("heading", { name: /^Teacher announcements/ })).toBeVisible();
  const retry = page.getByRole("region", { name: school }).getByRole("button", { name: "Try again" });
  await page.clock.runFor(5_000); // past the one automatic retry
  await expect(retry).toBeVisible();
  down = false;
  await retry.click();
  await expect(page.getByRole("heading", { level: 3, name: "Foundation Day program" })).toBeVisible();
});

test("the instructor's Announcements page: zero axe violations, text ≥14px @all", async ({ page }) => {
  await openRole(page, "instructor");
  await page.goto("/instructor/announcements");
  await expect(page.getByRole("list", { name: "Birthdays this week" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Foundation Day program" })).toBeVisible();
  await expectNoAxeViolations(page);
  await expectReadableText(page);
});

test("neither page scrolls sideways at 320px, and the instructor's drawer reaches Announcements @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await openRole(page, "student");
  await page.goto("/student/news");
  await expect(page.getByRole("heading", { level: 3, name: "Foundation Day program" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await openRole(page, "instructor");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Announcements" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Announcements" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Birthdays this week" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
