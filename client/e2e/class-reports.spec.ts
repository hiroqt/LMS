import { readFile } from "node:fs/promises";
import { expectNoAxeViolations, expectReadableText } from "./a11y";
import { callApi, expect, INSTRUCTOR, openRole, seedHandedInAssignment, test } from "./fixtures";

// A class's Reports tab (D-078, docs/CLASS_TOOLS_PLAN.md §4). Every demo instructor has one class
// (L-117), so the comparison says there is nothing to compare; the server tests cover several.

const REPORTS = "/instructor/classes/biology?tab=Reports";

test.describe("Instructor · class report", () => {
  test("a graded assignment shows in the scores, completion, CSV, and print @all", async ({ page, sandbox }) => {
    const { courseworkId, submissionId, title } = await seedHandedInAssignment(page, sandbox, "Lab report: loops");
    await callApi(page, sandbox, INSTRUCTOR, "PUT", `/api/classes/biology/coursework/${courseworkId}/submissions/${submissionId}/grade`, { points: 8, feedback: "Good" });

    await openRole(page, "instructor");
    await page.goto(REPORTS);
    await expect(page.getByRole("tab", { name: "Reports" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { level: 2, name: "Class report" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Class summary" })).toBeVisible();

    const scores = page.getByRole("table", { name: "Scores per assessment" });
    const row = scores.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(title) }) });
    await expect(row.getByRole("cell").nth(1)).toHaveText("1"); // graded
    await expect(row.getByRole("cell").nth(2)).toHaveText("80%"); // 8 of 10
    await expect(page.getByRole("table", { name: `How the scores of ${title} spread` }).getByRole("row", { name: "80–89% 1" })).toBeVisible();
    await expect(page.getByText("You teach one class this term, so there is nothing to compare.")).toBeVisible();

    await expectNoAxeViolations(page);
    await expectReadableText(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^it101-introduction-to-programming-bsit-year-1-section-a-report-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(await readFile(await file.path(), "utf8")).toContain(`${title},Assignment`);

    // Printing shows the report alone: no sidebar, top bar, tabs, or buttons.
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("tablist", { name: "Classroom sections" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Download CSV" })).toBeHidden();
    await expect(scores).toBeVisible();
  });
});
