import { callApi, createInClass, demoAssessment, expect, INSTRUCTOR, openClassTab, openRole, test, type Page } from "./fixtures";

// What the official grade is made of (D-108): INSTRUCTOR_USER_FLOW GS, CH and AT. Recorded only;
// nothing is computed from it yet.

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
