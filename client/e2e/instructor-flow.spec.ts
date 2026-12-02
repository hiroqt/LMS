import { pdfFile } from "./assignmentFixtures";
import { classSectionTab, createInClass, expect, openClassSection, openClassTab, openRole, test, type Page } from "./fixtures";

// Journeys from docs/INSTRUCTOR_USER_FLOW.md. Letters refer to the chart connectors.

const CLASS_BUTTON = /^IT101 Introduction to Programming/;

async function openClass(page: Page) {
  await openRole(page, "instructor");
  await page.getByRole("complementary").getByRole("button", { name: CLASS_BUTTON }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Introduction to Programming" })).toBeVisible();
}

function classTab(page: Page, name: RegExp) {
  return page.getByRole("tablist", { name: "Classroom sections" }).getByRole("tab", { name });
}

test.describe("Instructor · Overview", () => {
  test("HOME → OVERVIEW: teaching day dashboard and News & announcements", async ({ page }) => {
    await openRole(page, "instructor");
    await expect(page.getByRole("heading", { level: 1, name: /Good morning, Angela/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Classes in progress" })).toBeVisible();

    const views = page.getByRole("group", { name: "Dashboard content" });
    await views.getByRole("button", { name: "News & announcements" }).click();
    await expect(views.getByRole("button", { name: "News & announcements" })).toHaveAttribute("aria-pressed", "true");
  });

  test("CHOOSE: switching the demo instructor changes the assigned classes", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("combobox", { name: "Choose demo instructor" }).selectOption({ label: "Daniel Cruz" });
    await expect(page.getByRole("heading", { name: /Good morning, Daniel/ })).toBeVisible();
  });
});

test.describe("Instructor · Class workspace", () => {
  // D-084: six sections; Modules and Materials are views of Classwork, Attendance of People,
  // Announcements are in Stream, Submissions is To review, and Create is a menu.
  test("A → TABS: a class opens on Stream and every section and view is reachable", async ({ page }) => {
    await openClass(page);
    await expect(classTab(page, /^Stream/)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: /^Announcements/ })).toBeVisible();
    for (const name of [/^Classwork/, /^To review/, /^People/, /^Meetings/, /^Reports/, /^Stream/]) {
      await classTab(page, name).click();
      await expect(classTab(page, name)).toHaveAttribute("aria-selected", "true");
    }
    await openClassTab(page, "Materials");
    await expect(page.getByRole("heading", { name: /^Class materials/ })).toBeVisible();
    await openClassTab(page, "Modules");
    await expect(page.getByRole("heading", { name: /^Modules/ })).toBeVisible();
    await openClassTab(page, "Classwork");
    await expect(page.getByRole("heading", { name: /^Coursework/ })).toBeVisible();
    await openClassTab(page, "Attendance");
    await expect(classTab(page, /^People/)).toHaveAttribute("aria-selected", "true");
    await page.getByRole("main").getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByRole("menu")).toContainText("MaterialAssignmentAssessmentAnnouncementManage rubrics");
    await page.keyboard.press("Escape");
  });

  test("People: roster search filters enrolled students", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "People");
    await page.getByRole("textbox", { name: "Search students" }).fill("zzzz-no-match");
    await expect(page.getByText("No students match your search.")).toBeVisible();
  });

  test("B: posting an announcement shows it in the class and in the Student class Stream", async ({ page }) => {
    await openClass(page);
    await openClassTab(page, "Announcements");
    await page.getByRole("main").getByRole("button", { name: /New announcement|Post announcement|\+ Create/ }).first().click();

    const title = "Lab moved to Room 204";
    await page.getByPlaceholder("Announcement title").fill(title);
    await page.getByPlaceholder("Write an update for your students").fill("Bring your laptops on Friday.");
    await page.getByRole("button", { name: "Post announcement" }).click();
    await expect(page.getByRole("main").getByText(title)).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Announcements\s?1$/ })).toBeVisible();

    // Student-facing result (connector B → STUDENTNOTICE).
    await page.goto("/student");
    await page.getByRole("navigation", { name: "My classes" }).getByRole("button", { name: /Introduction to Programming/ }).click();
    await expect(page.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
  });

  // K changed with D-031: classes come from ISMS, so the Instructor UI no longer creates them.
  test("K: the sidebar lists assigned classes and offers no way to create one", async ({ page }) => {
    await openRole(page, "instructor");
    const sidebar = page.getByRole("complementary");
    await expect(sidebar.getByRole("button", { name: "My classes 1" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Create class/ })).toHaveCount(0);

    await page.goto("/instructor/classes");
    await expect(page.getByRole("button", { name: /Create class/ })).toHaveCount(0);
    // The page says where the list comes from.
    await expect(page.getByRole("status").filter({ hasText: "Classes and class lists come from ISMS" })).toBeVisible();
  });
});

test.describe("Instructor · Grading round trip", () => {
  // Uses an assignment because exam feedback has no Student entry point after
  // the result screen (see docs/ui-memory/LEARNINGS.md, "exam feedback gap").
  test("E → I → F → J: instructor publishes an assignment, student submits, instructor grades, student sees feedback", async ({ page }) => {
    const title = "Trace a loop by hand";

    // E: publish an assignment from Create. D-059: it opens the assignment builder, not an inline form.
    await openClass(page);
    await createInClass(page, "Assignment");
    await expect(page.getByRole("heading", { level: 1, name: "New assignment" })).toBeVisible();
    await page.getByRole("textbox", { name: /^Assignment title/ }).fill(title);
    await page.getByRole("textbox", { name: /^Instructions/ }).fill("Write each iteration's variable values.");
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(classTab(page, /^Classwork/)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: /^Coursework\s?4$/ })).toBeVisible();

    // I: the student opens the assignment, writes a note, uploads a file, and turns it in (D-060).
    await openRole(page, "student");
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Tasks" }).click();
    await page.getByRole("button", { name: new RegExp(title) }).click();
    const work = page.getByRole("region", { name: "Your work" });
    await work.getByRole("textbox", { name: "Written answer" }).fill("Done on paper, scanned.");
    await work.getByLabel("Choose files").setInputFiles(pdfFile("loop-trace.pdf"));
    await expect(work.getByRole("list", { name: "Files on your draft" })).toContainText("loop-trace.pdf");
    await work.getByRole("button", { name: "Turn in", exact: true }).click();
    await page.getByRole("dialog", { name: "Turn in your work?" }).getByRole("button", { name: "Turn in" }).click();
    await expect(page.getByText(/Waiting for instructor review/)).toBeVisible();

    // F: the submission is waiting in the instructor's review queue.
    await openClass(page);
    await expect(classSectionTab(page, /^To review\s?1/)).toBeVisible();
    await openClassSection(page, "To review");
    await page.getByRole("main").getByRole("button", { name: new RegExp(title) }).first().click();

    // SCORE → VALID: an out-of-range score keeps it pending; a valid one saves.
    const score = page.getByRole("main").getByRole("spinbutton").first();
    await score.fill("9999");
    await page.getByRole("button", { name: "Save grade" }).click();
    await expect(classSectionTab(page, /^To review\s?1/)).toBeVisible();
    await score.fill("8");
    await page.getByPlaceholder("Optional feedback").fill("Clear trace, check the last iteration.");
    await page.getByRole("button", { name: "Save grade" }).click();
    await expect(classSectionTab(page, /^To review\s?0/)).toBeVisible();

    // J: the matching Student work detail (via CL → Classwork) shows the score and feedback.
    await openRole(page, "student");
    await page.getByRole("navigation", { name: "My classes" }).getByRole("button", { name: /Introduction to Programming/ }).click();
    await page.getByRole("tablist").getByRole("tab", { name: /^Classwork/ }).click();
    await page.getByRole("main").getByRole("button", { name: new RegExp(title) }).first().click();
    // D-087: the score is shown once, in Your grade (D-082), not repeated in the status line.
    await expect(page.getByRole("region", { name: "Your grade" }).getByRole("progressbar", { name: "Score 8 out of 10 points" })).toBeVisible();
    await expect(page.getByText(/Clear trace, check the last iteration\./)).toBeVisible();
  });
});

test.describe("Instructor · Gradebook", () => {
  test("G: gradebook shows classroom settings", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("navigation", { name: "instructor navigation" }).getByRole("button", { name: "Gradebook" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Gradebook/i);
    await expect(page.getByRole("main").getByRole("spinbutton").first()).toBeVisible();
  });
});

test.describe("Instructor · Mobile @mobile", () => {
  test("navigation drawer opens and reaches a class on a phone", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("complementary").getByRole("button", { name: CLASS_BUTTON }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Introduction to Programming" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
