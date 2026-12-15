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

/**
 * Saves and publishes the New material form, which returns to the class page, and waits for that
 * page to load: WebKit reports a load cut off by the next page.goto as an uncaught page error (L-139).
 */
async function publishMaterial(page: Page) {
  // Every request still open (the class page's code, its meetings). None open means nothing to cut off.
  const open = new Set<unknown>();
  const opened = (request: unknown) => void open.add(request);
  const closed = (request: unknown) => void open.delete(request);
  page.on("request", opened);
  page.on("requestfinished", closed);
  page.on("requestfailed", closed);
  try {
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Material published" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Introduction to Programming" })).toBeVisible();
    await expect.poll(() => open.size, { message: "requests still open on the class page" }).toBe(0);
  } finally {
    page.off("request", opened);
    page.off("requestfinished", closed);
    page.off("requestfailed", closed);
  }
}

test.describe("Instructor · class material files", () => {
  test("a new material is published with its PDF, which previews and downloads @all", async ({ page }) => {
    await page.goto(`${CLASS}/materials/new`);
    await page.getByRole("textbox", { name: /Material title/ }).fill("Loops guide");
    await page.getByLabel("Attach file / document").setInputFiles(demoFile("programming-logic-and-pseudocode.pdf", "application/pdf", "loops-guide.pdf"));
    await expect(page.getByText("loops-guide.pdf (5 KB)")).toBeVisible();
    await publishMaterial(page);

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
    await publishMaterial(page);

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
    await publishMaterial(page);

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

  test("a material page previews the file and downloads it; each material opens from the list @all", async ({ page }) => {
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
    // No Previous or Next (D-102): Back returns to the list.
    await expect(page.getByRole("navigation", { name: "Other materials in this class" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Previous|Next)/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Back to Introduction to Programming" }).click();
    await page.getByRole("button", { name: /^Control Flow Practice/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Control Flow Practice" })).toBeVisible();
    const text = await openViewer(page, "control-flow-practice.txt");
    await expect(text.getByRole("region", { name: "Text of Control Flow Practice" })).toContainText("Trace each program by hand.");
    const download = page.waitForEvent("download");
    await text.getByRole("button", { name: "Download control-flow-practice.txt" }).click();
    expect((await download).suggestedFilename()).toBe("control-flow-practice.txt");
    await text.getByRole("button", { name: "Close" }).click();

    // Each material shows its own file: a PDF, then the image again.
    await page.getByRole("button", { name: "Back to Introduction to Programming" }).click();
    await page.getByRole("button", { name: /^Programming Logic and Pseudocode/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Programming Logic and Pseudocode" })).toBeVisible();
    await expect(fileCard(page, "programming-logic-and-pseudocode.pdf")).toContainText("PDF · 5 KB");
    await page.getByRole("button", { name: "Back to Introduction to Programming" }).click();
    await page.getByRole("button", { name: /^Variables and Data Types/ }).click();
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


// YouTube video materials (D-101). Every request to YouTube is recorded and refused, so the
// specs never leave the machine and can prove the page loads nothing from YouTube before Play.
const VIDEO_ID = "Ab3dEf6hIj0";
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;

/** Refuses every request to YouTube and returns the list of the URLs asked for. */
async function blockYouTube(page: Page) {
  const asked: string[] = [];
  // By host: the app's own module `shared/lib/youtube.ts` has the word in its path.
  await page.route((url) => /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|googlevideo\.com)$/.test(url.hostname), (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  return asked;
}

test.describe("YouTube video materials (D-101)", () => {
  test("an instructor publishes a video material; a student plays it only after pressing Play @all", async ({ page }) => {
    const asked = await blockYouTube(page);
    await page.goto(`${CLASS}/materials/new`);
    await page.getByRole("textbox", { name: /Material title/ }).fill("Loops, explained");
    await page.getByLabel("Resource type").selectOption("Video");
    const link = page.getByRole("textbox", { name: "YouTube video link" });
    // A link to anything else is refused before it is sent.
    await link.fill("https://vimeo.com/123456");
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Paste a link to one YouTube video.")).toBeVisible();
    await link.fill(`https://youtu.be/${VIDEO_ID}?t=42`);
    await publishMaterial(page);

    await page.goto(STUDENT_MATERIALS);
    await page.getByRole("button", { name: /^Loops, explained/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Loops, explained" })).toBeVisible();
    const video = page.getByRole("region", { name: "Video", exact: true });
    await expect(video.getByRole("link", { name: /Open on YouTube/ })).toHaveAttribute("href", WATCH_URL);
    // No file and no "no file" notice: the video is the material.
    await expect(page.getByText("No file is attached to this material.")).toHaveCount(0);
    expect(asked).toEqual([]);

    await video.getByRole("button", { name: "Play video: Loops, explained" }).click();
    const player = video.locator("iframe");
    await expect(player).toHaveAttribute("title", "Loops, explained (YouTube video)");
    await expect(player).toHaveAttribute("src", `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0`);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
  });

  test("the material page adds, changes, and removes a video after confirming", async ({ page }) => {
    await blockYouTube(page);
    await openMaterial(page, "Programming Logic and Pseudocode");
    const card = page.getByRole("region", { name: "YouTube video" });
    await card.getByRole("button", { name: "Add video link" }).click();
    const dialog = page.getByRole("dialog", { name: "YouTube video link" });
    await dialog.getByRole("textbox", { name: "YouTube video link" }).fill("https://example.com/watch?v=Ab3dEf6hIj0");
    await dialog.getByRole("button", { name: "Save link" }).click();
    await expect(dialog.getByText("Paste a link to one YouTube video.")).toBeVisible();
    await dialog.getByRole("textbox", { name: "YouTube video link" }).fill(`https://www.youtube.com/shorts/${VIDEO_ID}`);
    await dialog.getByRole("button", { name: "Save link" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Video added" })).toBeVisible();
    // The file stays: a material can have both.
    await expect(fileCard(page, "programming-logic-and-pseudocode.pdf")).toBeVisible();
    await expect(page.getByRole("region", { name: "Video", exact: true }).getByRole("link", { name: /Open on YouTube/ })).toHaveAttribute("href", WATCH_URL);

    await card.getByRole("button", { name: "Remove video" }).click();
    const confirm = page.getByRole("dialog", { name: "Remove this video?" });
    await confirm.getByRole("button", { name: "Keep video" }).click();
    await expect(card.getByRole("button", { name: "Change video link" })).toBeVisible();
    await card.getByRole("button", { name: "Remove video" }).click();
    await page.getByRole("dialog", { name: "Remove this video?" }).getByRole("button", { name: "Remove video" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Video removed" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Add video link" })).toBeVisible();
  });

  test("offline, the Play card says the video needs a connection", async ({ page, context, sandbox }) => {
    await blockYouTube(page);
    const id = demoMaterial("biology-material-0");
    await callApi(page, sandbox, INSTRUCTOR, "PATCH", `/api/classes/biology/materials/${id}`, { videoUrl: `https://youtu.be/${VIDEO_ID}` });
    await page.goto(STUDENT_MATERIALS);
    await page.getByRole("button", { name: /^Programming Logic and Pseudocode/ }).click();
    const video = page.getByRole("region", { name: "Video", exact: true });
    await expect(video.getByRole("button", { name: /^Play video/ })).toBeEnabled();
    await context.setOffline(true);
    await expect(video.getByText("You’re offline. The video plays once you’re back online.")).toBeVisible();
    await expect(video.getByRole("button", { name: /^Play video/ })).toBeDisabled();
    await context.setOffline(false);
    await expect(video.getByRole("button", { name: /^Play video/ })).toBeEnabled();
  });

  // L-147: this used to reload the app with no connection, which lost the page.
  test("going offline while the PDF preview's code loads keeps the page, and the preview shows once back online", async ({ page, context }) => {
    let cutOff = 0;
    await page.route(/\/PdfPages[^/]*\.(js|tsx)/, async (route) => {
      if (cutOff++) return route.continue();
      await context.setOffline(true);
      await route.abort("internetdisconnected");
    });
    await page.goto(STUDENT_MATERIALS);
    await page.getByRole("button", { name: /^Programming Logic and Pseudocode/ }).click();
    const heading = page.getByRole("heading", { level: 1, name: "Programming Logic and Pseudocode" });
    await expect.poll(() => cutOff).toBe(1);
    await page.clock.runFor(1_000);
    await expect(heading).toBeVisible();
    await context.setOffline(false);
    await page.clock.runFor(1_000);
    await expect(fileCard(page, "programming-logic-and-pseudocode.pdf").locator("canvas").first()).toBeVisible();
  });

  test("a video material has no axe violations and no sideways scroll at 320px @mobile", async ({ page, sandbox }) => {
    await blockYouTube(page);
    const id = demoMaterial("biology-material-0");
    await callApi(page, sandbox, INSTRUCTOR, "PATCH", `/api/classes/biology/materials/${id}`, { videoUrl: WATCH_URL });
    await page.goto(STUDENT_MATERIALS);
    await page.getByRole("button", { name: /^Programming Logic and Pseudocode/ }).click();
    await expect(page.getByRole("region", { name: "Video", exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReadableText(page);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});
