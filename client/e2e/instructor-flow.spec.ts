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
  // D-090: one Overview with teacher announcements beside the Review queue; no News view.
  test("HOME → OVERVIEW: teaching day dashboard with teacher announcements and class deadlines", async ({ page }) => {
    await openRole(page, "instructor");
    await expect(page.getByRole("heading", { level: 1, name: /Good morning, Angela/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Classes in progress" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Teacher announcements/ })).toBeVisible();
    // Class deadlines, not school dates: ISMS sends no school calendar (D-104).
    await expect(page.getByRole("region", { name: "Upcoming deadlines" }).getByRole("list", { name: "Upcoming deadlines" })).toBeVisible();
    await expect(page.getByRole("list", { name: "School announcements" })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Dashboard content" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "News & announcements" })).toHaveCount(0);
  });

  // D-088: the Overview fits one screen, lists the next dates only, and links to the Calendar page.
  test("OVERVIEW fits a 1440×900 screen without scrolling; two totals", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openRole(page, "instructor");
    await expect(page.getByRole("heading", { name: "Needs your review" })).toBeVisible();
    const summary = page.getByRole("list", { name: "Summary" });
    await expect(summary.getByRole("listitem")).toHaveCount(2);
    await expect(summary).not.toContainText("Students reached");
    await expect(summary).not.toContainText("Assigned classrooms");
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  });

  test("CAL: the Overview lists upcoming class deadlines; Calendar opens the whole month", async ({ page }) => {
    await openRole(page, "instructor");
    const panel = page.getByRole("region", { name: "Upcoming deadlines" });
    await expect(panel.getByRole("list", { name: "Upcoming deadlines" })).toBeVisible();
    await expect(panel.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Calendar" })).toHaveCount(0);

    await panel.getByRole("button", { name: "Calendar", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
    await expect(page.getByRole("table", { name: "October 2026 calendar" })).toBeVisible();
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByRole("table", { name: "November 2026 calendar" })).toBeVisible();
    await expect(page).toHaveURL(/month=2026-11/);
    await page.getByRole("button", { name: "This month" }).click();
    await expect(page.getByRole("table", { name: "October 2026 calendar" })).toBeVisible();

    // A class deadline opens its class's Classwork.
    await page.getByRole("main").getByRole("button", { name: /Quiz 03/ }).click();
    await expect(classTab(page, /^Classwork/)).toHaveAttribute("aria-selected", "true");

    // The sidebar has the Calendar too.
    await page.getByRole("navigation", { name: "instructor navigation" }).getByRole("button", { name: "Calendar" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
  });

  test("CHOOSE: switching the demo instructor changes the assigned classes", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("combobox", { name: "Choose demo instructor" }).selectOption({ label: "Daniel Cruz" });
    await expect(page.getByRole("heading", { name: /Good morning, Daniel/ })).toBeVisible();
  });
});

test.describe("Instructor · Class workspace", () => {
  // D-084: six sections; Modules is a view of Classwork, Attendance of People, Announcements
  // are in Stream, Submissions is To review, and Create is a menu. D-096: materials are in
  // their modules, and an old Materials link lands on Modules. D-108: Grading and Character.
  test("A → TABS: a class opens on Stream and every section and view is reachable", async ({ page }) => {
    await openClass(page);
    await expect(classTab(page, /^Stream/)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: /^Announcements/ })).toBeVisible();
    for (const name of [/^Classwork/, /^To review/, /^People/, /^Meetings/, /^Reports/, /^Stream/]) {
      await classTab(page, name).click();
      await expect(classTab(page, name)).toHaveAttribute("aria-selected", "true");
    }
    await openClassTab(page, "Modules");
    await expect(page.getByRole("group", { name: "Classwork view" }).getByRole("button")).toHaveText(["Coursework", "Modules", "Grading"]);
    await expect(page.getByRole("heading", { name: /^Modules/ })).toBeVisible();
    await openClassTab(page, "Classwork");
    await expect(page.getByRole("heading", { name: /^Coursework/ })).toBeVisible();
    await openClassTab(page, "Attendance");
    await expect(classTab(page, /^People/)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("group", { name: "People view" }).getByRole("button")).toHaveText(["Class list", "Attendance", "Character"]);
    await page.getByRole("main").getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Material", "Assignment", "Assessment", "Announcement"]);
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

    // F: the submission is waiting in the instructor's review queue, and opens on the
    // assignment's grading page (D-096).
    await openClass(page);
    await expect(classSectionTab(page, /^To review\s?1/)).toBeVisible();
    await openClassSection(page, "To review");
    await page.getByRole("list", { name: "Recent submissions" }).getByRole("button", { name: new RegExp(title) }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

    // SCORE → VALID: an out-of-range score is refused on the field; a valid one saves.
    const form = page.getByRole("form", { name: /^Grade for / });
    const score = form.getByRole("spinbutton", { name: /Score/ });
    await score.fill("9999");
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(form.getByText("Enter a score from 0 to 10.")).toBeVisible();
    await score.fill("8");
    await form.getByRole("textbox", { name: /Feedback/ }).fill("Clear trace, check the last iteration.");
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Grade saved" })).toBeVisible();
    await openClass(page);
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
  // D-110: the Gradebook shows a class's official grades; it has no settings to edit.
  test("G: gradebook shows a class's official grades", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("navigation", { name: "instructor navigation" }).getByRole("button", { name: "Gradebook" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Gradebook/i);
    await expect(page.getByRole("main").getByRole("combobox", { name: "Class" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("table", { name: /^Midterm grades · / })).toBeVisible();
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
