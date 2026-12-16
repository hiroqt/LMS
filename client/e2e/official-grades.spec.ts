import { expectNoAxeViolations, expectReadableText } from "./a11y";
import { callApi, createInClass, demoAssessment, expect, INSTRUCTOR, openClassTab, openRole, test, type Page } from "./fixtures";

// What the official grade is made of (D-108): INSTRUCTOR_USER_FLOW GS, CH and AT. And the grade
// itself in the Gradebook (D-110): INSTRUCTOR_USER_FLOW OG. The server works it out (D-109).

const CLASS = "/instructor/classes/biology";
const saved = (page: Page) => page.getByRole("status").filter({ hasText: /^Saved$/ });
const combobox = (page: Page, name: string | RegExp) => page.getByRole("combobox", { name });

interface Work { id: number; title: string; gradingPeriod: string | null; gradeComponent: string | null }
interface Month { month: number; gradingPeriod: string | null; schoolDays: number; entries: Array<{ studentId: string; daysPresent: number }> }

async function openClass(page: Page) {
  await openRole(page, "instructor");
  await page.goto(CLASS);
  await expect(page.getByRole("heading", { level: 1, name: "Introduction to Programming" })).toBeVisible();
}

test.describe("Official grade inputs", () => {
  test("GS: a published assessment gets its grading period and component @all", async ({ page, sandbox }) => {
    await openClass(page);
    await openClassTab(page, "Grading");
    const { items } = await callApi<{ items: Work[] }>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/coursework");
    const work = items.find((item) => String(item.id) === demoAssessment("biology-0"))!;
    expect(work.gradingPeriod).toBeNull();
    await expect(page.getByText(`${items.length} of ${items.length} still need`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();

    await combobox(page, `Grading period, ${work.title}`).selectOption("Midterm");
    await combobox(page, `Counts toward, ${work.title}`).selectOption("Term exam");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(saved(page)).toBeVisible();
    await expect(page.getByText(`${items.length - 1} of ${items.length} still need`)).toBeVisible();
    expect(await callApi<Work>(page, sandbox, INSTRUCTOR, "GET", `/api/classes/biology/coursework/${work.id}`)).toMatchObject({ gradingPeriod: "midterm", gradeComponent: "term_exam" });
  });

  test("GS: new work carries its period and component from the form", async ({ page, sandbox }) => {
    await openClass(page);
    await createInClass(page, "Assignment");
    await expect(combobox(page, "Counts toward")).toHaveValue("output");
    await page.getByRole("textbox", { name: "Assignment title" }).fill("Reflection paper");
    await combobox(page, "Grading period").selectOption("Finals");
    await page.getByRole("button", { name: "Save draft" }).first().click();
    await expect(page).toHaveURL(/assignments\/\d+\/edit/);
    await page.reload();
    await expect(combobox(page, "Grading period")).toHaveValue("finals");
    const { items } = await callApi<{ items: Work[] }>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/coursework?type=assignment");
    expect(items.find((item) => item.title === "Reflection paper")).toMatchObject({ gradingPeriod: "finals", gradeComponent: "output" });

    // An assessment's category suggests its component.
    await page.goto(`${CLASS}/assessments/new`);
    await expect(combobox(page, "Counts toward")).toHaveValue("quiz");
    await combobox(page, "Category").selectOption("Exam");
    await expect(combobox(page, "Counts toward")).toHaveValue("term_exam");
  });

  test("CH: character scores are kept per grading period @all", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "People");
    await expect(page.getByText("ID 2026-0001")).toBeVisible();
    await openClassTab(page, "Character");
    const alex = page.getByRole("textbox", { name: "Character score, Alex Rivera" });
    await alex.fill("101");
    await page.getByRole("button", { name: "Save scores" }).click();
    await expect(alex).toHaveAccessibleDescription("Enter a score from 0 to 100, with at most 2 decimals.");
    await alex.fill("95.5");
    await page.getByRole("button", { name: "Save scores" }).click();
    await expect(saved(page)).toBeVisible();

    await combobox(page, "Grading period").selectOption("Finals");
    await expect(alex).toHaveValue("");
    await combobox(page, "Grading period").selectOption("Midterm");
    await expect(alex).toHaveValue("95.5");

    // Emptying a score removes it.
    await alex.fill("");
    await page.getByRole("button", { name: "Save scores" }).click();
    await expect(saved(page)).toBeVisible();
    await page.reload();
    await expect(alex).toHaveValue("");
  });

  test("AT: a month that covers both terms has days for each @all", async ({ page, sandbox }) => {
    const months = async () => (await callApi<Month[]>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/attendance")).map((item) => [item.gradingPeriod, item.schoolDays, item.entries[0]?.daysPresent]);
    // Recorded before a period was chosen.
    await callApi(page, sandbox, INSTRUCTOR, "PUT", "/api/classes/biology/attendance/2026/10", { schoolDays: 12, entries: [{ studentId: "s0", daysPresent: 11 }] });
    await openClass(page);
    await openClassTab(page, "Attendance");
    const period = combobox(page, "Grading period");
    const schoolDays = page.getByRole("spinbutton", { name: "School days" });
    const alex = page.getByRole("spinbutton", { name: "Days present, Alex Rivera" });
    const save = page.getByRole("button", { name: "Save attendance" });

    // Choosing one keeps the days already recorded.
    await expect(period).toHaveValue("");
    await period.selectOption("Midterm");
    await expect(schoolDays).toHaveValue("12");
    await save.click();
    await expect(saved(page)).toBeVisible();
    expect(await months()).toEqual([["midterm", 12, 11]]);

    // The rest of the month counts toward Finals, and both fit in October's 31 days.
    await period.selectOption("Finals");
    await expect(page.getByText("October 2026 is recorded for Midterm (12 school days).")).toBeVisible();
    await expect(schoolDays).toHaveValue("");
    await schoolDays.fill("20");
    await save.click();
    await expect(schoolDays).toHaveAccessibleDescription(/Enter school days from 1 to 19\./);
    await schoolDays.fill("8");
    await alex.fill("7");
    await save.click();
    await expect(saved(page)).toBeVisible();
    expect(await months()).toEqual([["finals", 8, 7], ["midterm", 12, 11]]);
    await period.selectOption("Midterm");
    await expect(alex).toHaveValue("11");

    await openRole(page, "student");
    await page.goto("/student/classes/biology?tab=Attendance");
    await expect(page.getByRole("rowheader", { name: "October 2026 · Midterm" })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "October 2026 · Finals" })).toBeVisible();
  });

  test("AT: a month saved under the wrong term can be moved", async ({ page, sandbox }) => {
    await callApi(page, sandbox, INSTRUCTOR, "PUT", "/api/classes/biology/attendance/2026/10", { schoolDays: 20, gradingPeriod: "midterm", entries: [{ studentId: "s0", daysPresent: 18 }] });
    await openClass(page);
    await openClassTab(page, "Attendance");
    await combobox(page, "Grading period").selectOption("Finals");
    await page.getByRole("checkbox", { name: "The whole month belongs to Finals" }).check();
    await expect(page.getByRole("spinbutton", { name: "School days" })).toHaveValue("20");
    await page.getByRole("button", { name: "Save attendance" }).click();
    await expect(saved(page)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /The whole month belongs/ })).toHaveCount(0);
    const months = await callApi<Month[]>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/attendance");
    expect(months.map((item) => [item.gradingPeriod, item.schoolDays, item.entries[0]?.daysPresent])).toEqual([["finals", 20, 18]]);
  });
});

// ------------------------------------------------------------------ the Gradebook (D-110)

const GRADEBOOK = "/instructor/gradebook?class=biology";
const alex = (page: Page) => page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /^Alex Rivera/ }) });
const view = (page: Page, name: "Midterm" | "Finals" | "Final Grade") => page.getByRole("group", { name: "Grade shown" }).getByRole("button", { name, exact: true });

/**
 * Introduction to Programming, with Alex Rivera's Midterm: a term exam at 80%, a quiz at 90%,
 * 19 of 20 school days, and an output and a character score still to enter. The demo's own work
 * is put in Finals, so it cannot hold Midterm back.
 */
async function seedMidterm(page: Page, sandbox: string) {
  const api = <T = unknown>(method: string, path: string, data?: unknown) => callApi<T>(page, sandbox, INSTRUCTOR, method, `/api/classes/biology${path}`, data);
  const { items } = await api<{ items: Work[] }>("GET", "/coursework");
  for (const item of items) await api("PATCH", `/coursework/${item.id}`, { gradingPeriod: "finals", gradeComponent: "quiz" });
  const [module] = await api<Array<{ id: number }>>("GET", "/modules");
  const make = async (title: string, gradeComponent: string, points?: number) => {
    const work = await api<{ id: number }>("POST", "/coursework", { type: "assignment", moduleId: module!.id, title, maxPoints: 10, status: "published", instructions: "On paper.", gradingPeriod: "midterm", gradeComponent });
    if (points !== undefined) await api("PUT", `/coursework/${work.id}/students/s0/grade`, { points });
    return work.id;
  };
  await make("Midterm exam", "term_exam", 8);
  await make("Quiz 1", "quiz", 9);
  const project = await make("Project", "output");
  await api("PUT", "/attendance/2026/10", { schoolDays: 20, gradingPeriod: "midterm", entries: [{ studentId: "s0", daysPresent: 19 }] });
  return { project, gradeProject: (points: number) => api("PUT", `/coursework/${project}/students/s0/grade`, { points }) };
}

test.describe("Official grades in the Gradebook", () => {
  test("OG: the grade appears when the last missing score is entered @all", async ({ page, sandbox }) => {
    const { project, gradeProject } = await seedMidterm(page, sandbox);
    await openRole(page, "instructor");
    await page.goto(GRADEBOOK);
    await expect(page.getByRole("heading", { level: 2, name: "Midterm grades" })).toBeVisible();
    await expect(page.getByText(/^0 of \d+ students have a Midterm grade\./)).toBeVisible();

    // No grade yet: the row says what is missing, and each line opens where it is entered.
    const missing = alex(page).getByRole("list", { name: "Missing for Alex Rivera" });
    await expect(missing.getByRole("link")).toHaveText(["1 output score", "a character score"]);
    await expect(alex(page).getByRole("cell").last()).toHaveText("Missing: 1 output score, a character score");
    await expect(alex(page).getByRole("cell").nth(5)).toHaveText("—None yet");
    await missing.getByRole("link", { name: "1 output score" }).click();
    await expect(page).toHaveURL(new RegExp(`/assignments/${project}/grading\\?student=s0$`));
    await expect(page.getByRole("heading", { level: 1, name: "Project" })).toBeVisible();

    // The instructor decides what the work is worth: 8.5 of 10.
    await gradeProject(8.5);
    await page.goBack();
    await expect(missing.getByRole("link")).toHaveText(["a character score"]);
    await missing.getByRole("link", { name: "a character score" }).click();
    await page.getByRole("textbox", { name: "Character score, Alex Rivera" }).fill("100");
    await page.getByRole("button", { name: "Save scores" }).click();
    await expect(saved(page)).toBeVisible();

    // Back in the Gradebook without a reload: 24 + 13.5 + 34 + 9.5 + 5 = 86.
    // On a phone the navigation is in a drawer.
    const menu = page.getByRole("button", { name: "Open menu" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("navigation", { name: "instructor navigation" }).getByRole("button", { name: "Gradebook" }).click();
    await combobox(page, "Class").selectOption("biology");
    await expect(alex(page).getByRole("cell")).toHaveText(["80%", "90%", "85%", "95%", "100%", "86", "2.00", "Passed"]);
    await expect(page.getByText(/^1 of \d+ students have a Midterm grade\./)).toBeVisible();

    // The Final Grade waits for Finals, and says so.
    await view(page, "Final Grade").click();
    await expect(page).toHaveURL(/class=biology&view=final$/);
    await expect(alex(page).getByRole("cell").first()).toHaveText("86");
    await alex(page).getByRole("link", { name: "the Finals grade" }).click();
    await expect(view(page, "Finals")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { level: 2, name: "Finals grades" })).toBeVisible();
  });

  test("OG: work with no period holds grades back, and the notice opens Classwork, Grading", async ({ page, sandbox }) => {
    const { items } = await callApi<{ items: Work[] }>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/coursework");
    await openRole(page, "instructor");
    await page.goto(GRADEBOOK);
    const note = page.getByRole("note");
    await expect(note).toContainText(`${items.length} pieces of work have no grading period or component, so the grades they could change are not shown.`);
    await expect(alex(page).getByRole("link", { name: `a period or component for ${items.length} pieces of work` })).toBeVisible();
    await note.getByRole("link", { name: "Set them in Classwork, Grading" }).click();
    await expect(page.getByRole("table", { name: "Period and component" })).toBeVisible();
  });

  test("OG: the Gradebook works by keyboard, on a phone, and has no axe violations @all", async ({ page, sandbox, browserName }) => {
    await seedMidterm(page, sandbox);
    await openRole(page, "instructor");
    for (const path of [GRADEBOOK, `${GRADEBOOK}&view=finals`, `${GRADEBOOK}&view=final`]) {
      await page.goto(path);
      await expect(page.getByRole("table")).toBeVisible();
      await expectNoAxeViolations(page);
      await expectReadableText(page);
      // The table scrolls inside its own frame; the page never scrolls sideways.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(1);
    }

    // Keyboard: the view buttons, then the table's frame, then the first thing missing.
    await page.goto(GRADEBOOK);
    await combobox(page, "Class").focus();
    await page.keyboard.press("Tab");
    await expect(view(page, "Midterm")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(view(page, "Finals")).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/view=finals$/);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("region", { name: /^Finals grades · / })).toBeFocused();
    // Safari's Tab stops at form controls only unless the person turns links on, so this step is Chromium's.
    if (browserName === "webkit") return;
    await page.keyboard.press("Tab");
    await expect(page.getByRole("table").getByRole("link").first()).toBeFocused();
  });

  test("OG: a phone at 320px keeps the page still while the table scrolls @mobile", async ({ page, sandbox }) => {
    await seedMidterm(page, sandbox);
    await openRole(page, "instructor");
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(GRADEBOOK);
    const frame = page.getByRole("region", { name: /^Midterm grades · / });
    await expect(frame).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(await frame.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    for (const name of ["Midterm", "Finals", "Final Grade"] as const) await expect(view(page, name)).toBeVisible();
  });
});