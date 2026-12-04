import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expectNoAxeViolations, expectReadableText } from "./a11y";
import { API, callApi, demoMaterial, expect, INSTRUCTOR, STUDENT, test, type Page } from "./fixtures";

// Class material files and their previews (D-067). The API runs with the converter off
// (playwright.config.ts), so an Office upload here has no preview; the seeded Office materials
// carry ready-made ones.

const CLASS = "/instructor/classes/biology";

/** One of the demo seed's files (server/src/Lms.Api/Demo/files), as a file to choose. */
function demoFile(name: string, mimeType: string, as = name) {
  return { name: as, mimeType, buffer: readFileSync(fileURLToPath(new URL(`../../server/src/Lms.Api/Demo/files/${name}`, import.meta.url))) };
}

/** The material's file card (D-079): its name, type and size, then "open in the file viewer". */
const fileCard = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name.replaceAll(".", "\\.")} .*, open in the file viewer$`) });

/** Opens the file viewer from the card and returns it. */
async function openViewer(page: Page, name: string) {
  await fileCard(page, name).click();
  const viewer = page.getByRole("dialog", { name });
  await expect(viewer).toBeVisible();
  return viewer;
}

/**
 * Opens a material through its module (D-096): the demo classes keep their materials, and the
 * form files new ones, in the first module.
 */
async function openMaterial(page: Page, title: string, classPage = CLASS) {
  await page.goto(`${classPage}?tab=Classwork&view=modules`);
  await page.getByRole("list", { name: "Modules" }).getByRole("button").first().click();
  await page.getByRole("main").getByRole("button", { name: new RegExp(`^${title}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test.describe("Instructor · class material files", () => {
  test("a new material is published with its PDF, which previews and downloads @all", async ({ page }) => {
    await page.goto(`${CLASS}/materials/new`);
    await page.getByRole("textbox", { name: /Material title/ }).fill("Loops guide");
    await page.getByLabel("Attach file / document").setInputFiles(demoFile("programming-logic-and-pseudocode.pdf", "application/pdf", "loops-guide.pdf"));
    await expect(page.getByText("loops-guide.pdf (5 KB)")).toBeVisible();
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Material published" })).toBeVisible();

    await openMaterial(page, "Loops guide");
    // The file is a card (D-079); it opens full screen with its pages, page number, and Download.
    const viewer = await openViewer(page, "loops-guide.pdf");
    const pages = viewer.getByRole("region", { name: "Pages of Loops guide" });
    // The text over the drawn page can be read and selected.
    await expect(pages.getByRole("group", { name: "Page 1 of 2" })).toContainText("What an algorithm is");
    await expect(viewer.getByText("Page 1 of 2", { exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: "Next page" }).click();
    await expect(viewer.getByText("Page 2 of 2", { exact: true })).toBeVisible();

    const download = page.waitForEvent("download");
    await viewer.getByRole("button", { name: "Download loops-guide.pdf" }).click();
    expect((await download).suggestedFilename()).toBe("loops-guide.pdf");
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await expect(fileCard(page, "loops-guide.pdf")).toBeFocused();
    await expect(page.getByText("PDF · 5 KB · 2 pages")).toBeVisible();
  });

  test("a file the server refuses keeps the form open with its reason", async ({ page }) => {
    await page.goto(`${CLASS}/materials/new`);
    await page.getByRole("textbox", { name: /Material title/ }).fill("Code bundle");
    // Named like a PDF, but the bytes are not one.
    await page.getByLabel("Attach file / document").setInputFiles({ name: "bundle.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ not a pdf") });
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("This file type is not accepted.", { exact: false }).first()).toBeVisible();
    await expect(page.getByRole("textbox", { name: /Material title/ })).toHaveValue("Code bundle");
  });

  test("an Office file is saved without a preview when the server has no converter", async ({ page }) => {
    await page.goto(`${CLASS}/materials/new`);
    await page.getByRole("textbox", { name: /Material title/ }).fill("Semantic HTML handout");
    await page.getByLabel("Attach file / document").setInputFiles(demoFile("semantic-html-reference.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Material published" })).toBeVisible();

    await openMaterial(page, "Semantic HTML handout");
    await expect(page.getByRole("button", { name: "Download semantic-html-reference.docx" })).toBeEnabled();
    await expect(fileCard(page, "semantic-html-reference.docx")).toContainText(/Word · \d+ KB · No preview/);
    const viewer = await openViewer(page, "semantic-html-reference.docx");
    await expect(viewer.getByText("Previews of Word, PowerPoint, and Excel files are turned off on this server.")).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
  });

  test("an old Word file (.doc) is kept; one with macros is refused; no Make preview without a converter (D-078)", async ({ page }) => {
    const doc = (name: string) => ({ name, mimeType: "application/msword", buffer: readFileSync(fileURLToPath(new URL(`./files/${name}`, import.meta.url))) });
    await page.goto(`${CLASS}/materials/new`);
    await expect(page.getByText("PDF, Word, PowerPoint, Excel (new or 97–2003), JPEG, PNG, or text, up to 25 MB.")).toBeVisible();
    await page.getByRole("textbox", { name: /Material title/ }).fill("Lab notes");
    await page.getByLabel("Attach file / document").setInputFiles(doc("lab-notes.doc"));
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Material published" })).toBeVisible();

    await openMaterial(page, "Lab notes");
    await expect(fileCard(page, "lab-notes.doc")).toContainText("No preview");
    await expect(page.getByRole("button", { name: "Download lab-notes.doc" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Replace file" })).toBeVisible();
    // The server can't make previews here, so Make preview isn't offered.
    await expect(page.getByRole("button", { name: "Make preview" })).toHaveCount(0);

    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Replace file" }).click();
    await (await chooser).setFiles(doc("macro-notes.doc"));
    await expect(page.getByRole("status").filter({ hasText: "This file contains macros, so it is not accepted." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download lab-notes.doc" })).toBeEnabled();
  });

  test("the file can be replaced, then removed after confirming", async ({ page }) => {
    await openMaterial(page, "Programming Logic and Pseudocode");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Replace file" }).click();
    await (await chooser).setFiles(demoFile("variables-and-data-types.png", "image/png", "symbols.png"));
    await expect(page.getByRole("status").filter({ hasText: "File replaced" })).toBeVisible();
    await expect(fileCard(page, "symbols.png")).toContainText(/PNG · \d+ KB/);

    await page.getByRole("button", { name: "Remove file" }).click();
    const dialog = page.getByRole("dialog", { name: "Remove this file?" });
    await expect(dialog).toContainText("“symbols.png”");
    await dialog.getByRole("button", { name: "Remove file" }).click();
    await expect(page.getByText("No file is attached yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload file" })).toBeVisible();
  });

  test("a seeded PowerPoint shows its PDF copy", async ({ page }) => {
    // Daniel Cruz teaches the class with the seeded PowerPoint.
    await page.addInitScript(() => sessionStorage.setItem("tmcc-viewing-instructor", "instructor-2"));
    await openMaterial(page, "Relational Database Design", "/instructor/classes/math");
    const viewer = await openViewer(page, "relational-database-design.pptx");
    await expect(viewer).toHaveAccessibleDescription("PowerPoint · 32 KB · shown as PDF");
    await expect(viewer.getByRole("region", { name: "Pages of Relational Database Design" }).getByRole("group", { name: /^Page 1 of \d+$/ })).toContainText("Relational Database");
    // The dark viewer is checked too: contrast, names, and focus.
    await expectNoAxeViolations(page);
    await viewer.getByRole("button", { name: "Close" }).click();
    await expect(page.getByText(/^PowerPoint · 32 KB · \d+ slides$/)).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("the material page has no axe violations, readable text, and no sideways scroll at 320px @mobile", async ({ page }) => {
    await openMaterial(page, "Programming Logic and Pseudocode");
    await expect(fileCard(page, "programming-logic-and-pseudocode.pdf")).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReadableText(page);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});

const STUDENT_MATERIALS = "/student/classes/biology?tab=Materials";

test.describe("Student · class materials", () => {
  test("materials are grouped by module, filtered by type, ordered newest first, and searched @all", async ({ page }) => {
    await page.goto(STUDENT_MATERIALS);
    const unit = page.getByRole("region", { name: /^Unit 1 · Foundations/ });
    await expect(unit.getByRole("list", { name: "Materials in Unit 1 · Foundations" }).getByRole("listitem")).toHaveCount(3);
    // Each row says what the file is, how big, and when it was added; no read time.
    await expect(unit.getByRole("button", { name: /^Programming Logic and Pseudocode Study guide · PDF · 5 KB · / })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("min read");

    const rows = page.getByRole("list", { name: /^Materials/ }).getByRole("listitem");
    await page.getByRole("group", { name: "Filter by resource type" }).getByRole("button", { name: /^Reference sheet/ }).click();
    await expect(rows).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Variables and Data Types/ })).toBeVisible();
    await page.getByRole("group", { name: "Filter by resource type" }).getByRole("button", { name: "All types" }).click();

    await page.getByRole("button", { name: "Newest first" }).click();
    await expect(page.getByRole("list", { name: "Materials, newest first" }).getByRole("listitem")).toHaveCount(3);
    await page.getByRole("searchbox", { name: "Search materials" }).fill("pseudocode");
    await expect(rows).toHaveCount(1);
    await page.getByRole("searchbox", { name: "Search materials" }).fill("zzzz-no-match");
    await expect(page.getByRole("main").getByText("No materials found.")).toBeVisible();
  });

  test("a material page previews the file, downloads it, and steps to the next and previous material @all", async ({ page }) => {
    await page.goto(STUDENT_MATERIALS);
    await page.getByRole("button", { name: /^Variables and Data Types/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Variables and Data Types" })).toBeVisible();
    await expect(page.getByText("Introduction to Programming › Unit 1 · Foundations")).toBeVisible();
    await expect(page.getByRole("button", { name: /Mark as reviewed/ })).toHaveCount(0);
    // The file is a card (D-079) that opens full screen; zoom changes the picture's size.
    const image = await openViewer(page, "variables-and-data-types.png");
    await expect(image.getByRole("img", { name: "Variables and Data Types" })).toBeVisible();
    await image.getByRole("button", { name: "Zoom in" }).click();
    await expect(image.getByRole("group", { name: "Zoom" })).toContainText("125%");
    await page.keyboard.press("Escape");

    await page.getByRole("navigation", { name: "Other materials in this class" }).getByRole("button", { name: /^Next/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Control Flow Practice" })).toBeVisible();
    const text = await openViewer(page, "control-flow-practice.txt");
    await expect(text.getByRole("region", { name: "Text of Control Flow Practice" })).toContainText("Trace each program by hand.");
    const download = page.waitForEvent("download");
    await text.getByRole("button", { name: "Download control-flow-practice.txt" }).click();
    expect((await download).suggestedFilename()).toBe("control-flow-practice.txt");
    await text.getByRole("button", { name: "Close" }).click();

    await page.getByRole("navigation", { name: "Other materials in this class" }).getByRole("button", { name: /^Previous/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Variables and Data Types" })).toBeVisible();

    // Each material shows its own file: back to a PDF, then on to the image again.
    await page.getByRole("navigation", { name: "Other materials in this class" }).getByRole("button", { name: /^Previous/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Programming Logic and Pseudocode" })).toBeVisible();
    await expect(fileCard(page, "programming-logic-and-pseudocode.pdf")).toContainText("PDF · 5 KB");
    await page.getByRole("navigation", { name: "Other materials in this class" }).getByRole("button", { name: /^Next/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Variables and Data Types" })).toBeVisible();
    await expect(fileCard(page, "variables-and-data-types.png")).toContainText("PNG · 71 KB");
  });

  test("an Office file shows the PDF copy the server made", async ({ page }) => {
    await page.goto("/student/classes/math?tab=Materials");
    await page.getByRole("button", { name: /^SQL Query Workbook/ }).click();
    const viewer = await openViewer(page, "sql-query-workbook.xlsx");
    await expect(viewer.getByRole("region", { name: "Pages of SQL Query Workbook" }).getByRole("group", { name: /^Page 1 of \d+$/ })).toContainText("customer_id");
    await expect(viewer.getByText(/^Page 1 of \d+$/)).toBeVisible();
  });

  test("a file over 5 MB loads only when the student opens it", async ({ page, sandbox }) => {
    const [module] = await callApi<Array<{ id: number }>>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/modules");
    // A real PNG with 6 MB after its end, which image viewers ignore.
    const png = readFileSync(fileURLToPath(new URL("../../server/src/Lms.Api/Demo/files/variables-and-data-types.png", import.meta.url)));
    const response = await page.request.post(`${API}/api/classes/biology/materials/upload`, {
      headers: { "X-Demo-Sandbox": sandbox, "X-Demo-User-Id": INSTRUCTOR.id, "X-Demo-Role": INSTRUCTOR.role },
      multipart: { moduleId: String(module!.id), title: "Big poster", kind: "Reference sheet", description: "", file: { name: "poster.png", mimeType: "image/png", buffer: Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]) } },
    });
    expect(response.status()).toBe(201);

    const fetched: string[] = [];
    page.on("request", (request) => /\/materials\/\d+\/file$/.test(request.url()) && fetched.push(request.url()));
    await page.goto(STUDENT_MATERIALS);
    await page.getByRole("button", { name: /^Big poster/ }).click();
    // The card shows the type and size, not a picture, so nothing is downloaded yet.
    await expect(fileCard(page, "poster.png")).toContainText("PNG · 6.1 MB");
    expect(fetched).toEqual([]);
    const viewer = await openViewer(page, "poster.png");
    await expect(viewer.getByRole("img", { name: "Big poster" })).toBeVisible();
    expect(fetched.length).toBeGreaterThan(0);
  });

  test("an archived material and its file are gone for students", async ({ page, sandbox }) => {
    const id = demoMaterial("biology-material-1");
    await callApi(page, sandbox, INSTRUCTOR, "PATCH", `/api/classes/biology/materials/${id}`, { status: "archived" });
    await page.goto(STUDENT_MATERIALS);
    await expect(page.getByRole("button", { name: /^Programming Logic and Pseudocode/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Variables and Data Types/ })).toHaveCount(0);
    const file = await page.request.get(`${API}/api/classes/biology/materials/${id}/file`, { headers: { "X-Demo-Sandbox": sandbox, "X-Demo-User-Id": STUDENT.id, "X-Demo-Role": STUDENT.role } });
    expect(file.status()).toBe(404);
  });

  test("the Materials tab and a material page have no axe violations, readable text, and no sideways scroll at 320px @all", async ({ page }) => {
    await page.goto(STUDENT_MATERIALS);
    await expect(page.getByRole("region", { name: /^Unit 1 · Foundations/ })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReadableText(page);
    await page.getByRole("button", { name: /^Programming Logic and Pseudocode/ }).click();
    await expect(fileCard(page, "programming-logic-and-pseudocode.pdf")).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReadableText(page);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    // The viewer fits a phone too: its controls in reach, nothing sideways.
    const viewer = await openViewer(page, "programming-logic-and-pseudocode.pdf");
    await expect(viewer.getByRole("group", { name: "Page 1 of 2" })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Zoom in" })).toBeInViewport();
    await expectNoAxeViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await page.goto(STUDENT_MATERIALS);
    await expect(page.getByRole("region", { name: /^Unit 1 · Foundations/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});

