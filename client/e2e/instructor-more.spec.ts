import { classSectionTab, createInClass, expect, openClassTab, openRole, test, type Page, seedHandedInAssignment } from "./fixtures";

// Instructor journeys that FLOW_PARITY marked ✖, written against the classic
// UI before Phase 3 rebuilds it. Letters refer to INSTRUCTOR_USER_FLOW.md.

async function openClass(page: Page) {
  await openRole(page, "instructor");
  await page.getByRole("complementary").getByRole("button", { name: /^IT101 Introduction to Programming/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Introduction to Programming" })).toBeVisible();
}


/** The Classwork view that is showing (D-084). */
const classworkView = (page: Page, name: string) => page.getByRole("group", { name: "Classwork view" }).getByRole("button", { name, exact: true });

/** Student submits an instructor-created exam so the instructor has something to review. */
test.describe("Instructor · review entry points (F)", () => {
  // D-032: a multiple-choice exam is graded on submit, so a handed-in assignment is what waits.
  // D-096: the work opens on its assignment's grading page, with the student chosen.
  test("a notification opens the pending submission on its grading page", async ({ page, sandbox }) => {
    const { title } = await seedHandedInAssignment(page, sandbox);
    await openRole(page, "instructor");
    await page.getByRole("banner").getByRole("button", { name: /^Notifications/ }).click();
    await page.getByRole("banner").getByRole("button", { name: new RegExp(title) }).click();
    await expect(page).toHaveURL(/\/assignments\/\d+\/grading\?student=/);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("form", { name: /^Grade for / })).toBeVisible();
  });

  test("Review student work on Overview opens the review queue", async ({ page, sandbox }) => {
    await seedHandedInAssignment(page, sandbox);
    await openRole(page, "instructor");
    await expect(page.getByRole("main").getByText("Awaiting review")).toBeVisible();
    await page.getByRole("button", { name: "Review student work" }).click();
    await expect(classSectionTab(page, /^To review\s?1/)).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("Instructor · class content (B, C, D, E)", () => {
  // D-090: teacher announcements are on the Overview, beside the Review queue (there is no News view).
  test("NEWS → B1: a teacher announcement on the Overview opens its class Announcements tab", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "Announcements");
    await page.getByRole("main").getByRole("button", { name: /New announcement|Post announcement|\+ Create/ }).first().click();
    await page.getByPlaceholder("Announcement title").fill("Quiz moved to Monday");
    await page.getByPlaceholder("Write an update for your students").fill("Same time and room.");
    await page.getByRole("button", { name: "Post announcement" }).click();

    await page.getByRole("banner").getByRole("button", { name: "Workspace" }).click();
    await page.getByRole("region", { name: /^Teacher announcements/ }).getByRole("button", { name: /Quiz moved to Monday/ }).click();
    await expect(classSectionTab(page, "Stream")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("main").getByText("Quiz moved to Monday")).toBeVisible();
  });

  test("COMPOSE: an announcement needs a title and message; Cancel closes the composer", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "Announcements");
    await page.getByRole("main").getByRole("button", { name: /New announcement|Post announcement|\+ Create/ }).first().click();
    await page.getByRole("button", { name: "Post announcement" }).click();
    await expect(page.getByRole("heading", { name: /^Announcements\s?0$/ })).toBeVisible();
    await expect(page.getByPlaceholder("Announcement title")).toHaveAttribute("maxlength", "120");
    await expect(page.getByPlaceholder("Write an update for your students")).toHaveAttribute("maxlength", "1200");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByPlaceholder("Announcement title")).toHaveCount(0);
  });

  // D-096: the material form is a page of its own, and the material is listed in its module.
  test("E: material form adds a material to its module", async ({ page }) => {
    await openClass(page);
    await createInClass(page, "Material");
    await expect(page.getByRole("heading", { level: 1, name: "New material" })).toBeVisible();
    const module = await page.getByRole("combobox", { name: /Curriculum Unit \/ Module/ }).locator("option:checked").textContent();
    await page.getByRole("textbox", { name: /Material title/ }).fill("Recursion cheat sheet");
    await page.getByRole("combobox", { name: "Resource type" }).selectOption("Reference sheet");
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(classworkView(page, "Modules")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("list", { name: "Modules" }).getByRole("button", { name: module!.trim() }).click();
    await expect(page.getByRole("main").getByText("Recursion cheat sheet")).toBeVisible();
  });

  // D-040: assessments moved from the inline form to the assessment builder page; the journey's intent is unchanged.
  test("E: the assessment builder adds a one-question assessment to Classwork", async ({ page }) => {
    await openClass(page);
    await createInClass(page, "Assessment");
    await expect(page.getByRole("heading", { level: 1, name: "New assessment" })).toBeVisible();
    await page.getByRole("textbox", { name: /^Assessment title/ }).fill("Pop quiz: loops");
    // D-056: the builder's parts are tabs; Next opens Questions.
    await page.getByRole("button", { name: "Next: Questions" }).click();
    await page.getByRole("button", { name: /^Add question/ }).click();
    await page.getByRole("menuitem", { name: /^Multiple choice/ }).click();
    await page.getByRole("textbox", { name: "Question 1", exact: true }).fill("Which loop always runs at least once?");
    for (const [letter, text] of [["a", "do…while"], ["b", "for"], ["c", "while"], ["d", "for…of"]] as const) {
      await page.getByRole("textbox", { name: `Question 1, choice ${letter}` }).fill(text);
    }
    await page.getByRole("radio", { name: "Choice a of question 1 is Correct" }).check();
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByRole("heading", { name: /^Coursework\s?4$/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Pop quiz: loops")).toBeVisible();
  });

  test("D: Classwork search and type filter narrow the list", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "Classwork");
    const main = page.getByRole("main");
    await expect(main.getByText("Unit Exam: Programming Fundamentals")).toBeVisible();
    await main.getByRole("textbox", { name: "Search classwork" }).fill("variables");
    await expect(main.getByText("Unit Exam: Programming Fundamentals")).toHaveCount(0);
    await expect(main.getByText("Quiz 03: Variables and Data Types")).toBeVisible();
    await main.getByRole("textbox", { name: "Search classwork" }).fill("");
    await main.getByRole("button", { name: /^Assignments/ }).click();
    await expect(main.getByText("Quiz 03: Variables and Data Types")).toHaveCount(0);
  });

  // D-096: archive and restore are on the material's page, reached through its module.
  test("C: a material can be archived and restored", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "Modules");
    const main = page.getByRole("main");
    await main.getByRole("list", { name: "Modules" }).getByRole("button").first().click();
    await main.getByRole("region", { name: /^Materials/ }).getByRole("listitem").first().getByRole("button").first().click();
    await main.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(main.getByText("Archived: students don’t see this material or its file.")).toBeVisible();
    await main.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(main.getByText("Archived: students don’t see this material or its file.")).toHaveCount(0);
  });
});

test.describe("Instructor · gradebook (G)", () => {
  // D-110: SETTINGS (a class's own weights and passing score) is gone. The weights and the passing
  // grade are the school's, shown as a line of text, and the class and view are kept in the URL.
  test("RULES: the school's weights and passing grade are shown, with nothing to set", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("navigation", { name: "instructor navigation" }).getByRole("button", { name: "Gradebook" }).click();
    const main = page.getByRole("main");
    await expect(main.getByText("Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%. Set by the school. Passing grade: 75.")).toBeVisible();
    await expect(main.getByRole("spinbutton")).toHaveCount(0);
    await expect(main.getByRole("textbox")).toHaveCount(0);

    await main.getByRole("group", { name: "Grade shown" }).getByRole("button", { name: "Final Grade" }).click();
    await expect(main.getByRole("heading", { level: 2, name: "Final Grade" })).toBeVisible();
    await expect(page).toHaveURL(/view=final$/);
    await page.reload();
    await expect(main.getByRole("group", { name: "Grade shown" }).getByRole("button", { name: "Final Grade" })).toHaveAttribute("aria-pressed", "true");
    await expect(main.getByRole("table", { name: /^Final Grade · / })).toBeVisible();
  });
});
