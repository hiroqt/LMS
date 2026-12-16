import { randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";

/** The Demo-mode LMS API the suite runs against (playwright.config.ts). */
export const API = `http://localhost:${process.env.E2E_API_PORT ?? 5299}`;

/**
 * The demo data is dated around October 2026, and the app reads the real
 * clock (in Asia/Manila, playwright.config.ts). Pinning the clock keeps due-date filters and timers deterministic
 * and lets specs fast-forward the per-question quiz timer.
 */
// The same instant on every machine: 09:00 in Manila (the suite's time zone).
export const DEMO_NOW = new Date("2026-10-23T09:00:00+08:00");

/**
 * Signs a tab in to the demo (D-078) the first time it loads. Runs as an init script, so it must
 * stand alone. Once per tab: a reload or a goto after a sign-out stays signed out.
 */
export function signInOnce() {
  try {
    if (sessionStorage.getItem("tmcc-e2e-signed-in")) return;
    sessionStorage.setItem("tmcc-e2e-signed-in", "1");
    localStorage.setItem("tmcc-session", JSON.stringify({ roles: ["student", "instructor", "admin"], lastActive: Date.now() }));
  } catch {
    // Storage blocked (an opaque frame): nothing to sign in.
  }
}

export const test = base.extend<{ page: Page; sandbox: string; signedIn: boolean }>({
  /** Every page starts signed in; a spec of the sign-in check sets `test.use({ signedIn: false })`. */
  signedIn: [true, { option: true }],
  // Each test gets its own freshly seeded database in the Demo-mode LMS API (D-032).
  // oxlint-disable-next-line no-empty-pattern -- Playwright fixtures must destructure their first argument
  sandbox: async ({}, run) => {
    await run(`t-${randomUUID()}`);
  },
  // The fixture callback is named "run" because oxlint reads "use" as a React hook.
  page: async ({ page, sandbox, signedIn }, run) => {
    await page.clock.install({ time: DEMO_NOW });
    await page.addInitScript((value) => {
      try {
        localStorage.setItem("tmcc-demo-sandbox", value);
      } catch {
        // Storage blocked: the API's default sandbox is used.
      }
    }, sandbox);
    if (signedIn) await page.addInitScript(signInOnce);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await run(page);
    // Any uncaught exception during a journey is a regression.
    expect(errors, "uncaught page errors").toEqual([]);
  },
});

export { expect };
export type { Page };

/**
 * Signs the tab in again and opens `path` (D-078). A spec that moves the clock far ahead
 * (`setFixedTime`) has been signed out by then, as anyone away that long would be.
 */
export async function signInAgain(page: Page, path: string) {
  await page.evaluate(() => localStorage.setItem("tmcc-session", JSON.stringify({ roles: ["student", "instructor", "admin"], lastActive: Date.now() })));
  await page.goto(path);
}

/** Opens a role workspace with fresh browser storage (seed data). */
export async function openRole(page: Page, role: "student" | "instructor" | "admin") {
  await page.goto(`/${role}`);
  await expect(page.getByRole("main")).toBeVisible();
}

/*
 * Database ids of the demo seed (D-032). Each test's sandbox is seeded from
 * src/data.js in order (client/scripts/demo-seed.ts), so the n-th assessment
 * or material there has id n.
 */
import { assessments as demoAssessments, materials as demoMaterials } from "../src/data.js";

/** e.g. demoAssessment("math-0") → "4" */
export function demoAssessment(key: string): string {
  const index = demoAssessments.findIndex((item) => item.id === key);
  if (index < 0) throw new Error(`No demo assessment ${key}`);
  return String(index + 1);
}

/** e.g. demoMaterial("biology-material-0") → "1" */
export function demoMaterial(key: string): string {
  const index = demoMaterials.findIndex((item) => item.id === key);
  if (index < 0) throw new Error(`No demo material ${key}`);
  return String(index + 1);
}

export interface DemoViewer {
  id: string;
  role: "instructor" | "student";
}

export const INSTRUCTOR: DemoViewer = { id: "instructor-1", role: "instructor" };
export const STUDENT: DemoViewer = { id: "s0", role: "student" };

/** Calls the Demo-mode LMS API as someone, inside this test's sandbox, to set up a journey. */
export async function callApi<T = unknown>(page: Page, sandbox: string, viewer: DemoViewer, method: string, path: string, data?: unknown): Promise<T> {
  const response = await page.request.fetch(`${API}${path}`, {
    method,
    headers: { "X-Demo-Sandbox": sandbox, "X-Demo-User-Id": viewer.id, "X-Demo-Role": viewer.role },
    data,
  });
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(true);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

/** An assignment in Introduction to Programming that Alex Rivera has handed in, waiting for a grade. */
export async function seedHandedInAssignment(page: Page, sandbox: string, title = "Lab report: loops") {
  const [module] = await callApi<Array<{ id: number }>>(page, sandbox, INSTRUCTOR, "GET", "/api/classes/biology/modules");
  const work = await callApi<{ id: number }>(page, sandbox, INSTRUCTOR, "POST", "/api/classes/biology/coursework", {
    type: "assignment", moduleId: module!.id, title, maxPoints: 10, status: "published", instructions: "Trace each loop.",
  });
  // Real work through the draft API (D-061): a note and an uploaded PDF, then turn in.
  const base = `/api/classes/biology/coursework/${work.id}`;
  await callApi(page, sandbox, STUDENT, "PUT", `${base}/draft`, { text: "Done on paper, scanned.", link: null });
  await uploadAsStudent(page, sandbox, `${base}/draft/files`, {
    name: "loops.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n1 0 obj\n<< /Title (Loops) >>\nendobj\ntrailer\n<< >>\n%%EOF\n", "latin1"),
  });
  const { submission } = await callApi<{ submission: { id: number } }>(page, sandbox, STUDENT, "POST", `${base}/draft/turn-in`, { honorStatement: true });
  return { courseworkId: String(work.id), submissionId: String(submission.id), title };
}

/** Adds one file to a student's draft (multipart), as the student page does. */
export async function uploadAsStudent(page: Page, sandbox: string, path: string, file: { name: string; mimeType: string; buffer: Buffer }, viewer: DemoViewer = STUDENT) {
  const response = await page.request.post(`${API}${path}`, {
    headers: { "X-Demo-Sandbox": sandbox, "X-Demo-User-Id": viewer.id, "X-Demo-Role": viewer.role },
    multipart: { file },
  });
  expect(response.ok(), `upload ${file.name}: ${response.status()} ${await response.text()}`).toBe(true);
}

/** The six sections of an instructor's class page (D-084). */
export type ClassSection = "Stream" | "Classwork" | "To review" | "People" | "Meetings" | "Reports";

/** A section's tab: shown on wide screens; phones use the "Go to" menu instead. */
export const classSectionTab = (page: Page, section: ClassSection | RegExp) =>
  page.getByRole("tablist", { name: "Classroom sections" }).getByRole("tab", { name: typeof section === "string" ? new RegExp(`^${section}`) : section });

/** Opens a section of the instructor's class page: its tab where the tabs show, else the "Go to" menu (D-084). */
export async function openClassSection(page: Page, section: ClassSection) {
  const tab = classSectionTab(page, section);
  const menu = page.getByLabel("Go to");
  // Wait for the page to show one of them: checking too early took a desktop for a phone.
  await expect(tab.or(menu).filter({ visible: true })).toHaveCount(1);
  if (await tab.isVisible()) await tab.click();
  else await menu.selectOption(section);
}

/**
 * Opens a place on the instructor's class page by the tab name it had before D-084: Modules is a
 * view of Classwork, Attendance a view of People, Announcements are in Stream, and Submissions
 * is To review. Materials are in their modules (D-096).
 */
export async function openClassTab(page: Page, name: "Stream" | "Classwork" | "Modules" | "Announcements" | "People" | "Attendance" | "Meetings" | "Submissions" | "Reports" | "Grading" | "Character") {
  const place: Record<typeof name, [ClassSection, string?]> = {
    Stream: ["Stream"], Announcements: ["Stream"], Meetings: ["Meetings"], Reports: ["Reports"], Submissions: ["To review"],
    Classwork: ["Classwork", "Coursework"], Modules: ["Classwork", "Modules"], Grading: ["Classwork", "Grading"],
    People: ["People", "Class list"], Attendance: ["People", "Attendance"], Character: ["People", "Character"],
  };
  const [section, view] = place[name];
  await openClassSection(page, section);
  if (view) await page.getByRole("group", { name: `${section} view` }).getByRole("button", { name: view, exact: true }).click();
}

/**
 * A row of Classwork's coursework list: the button, named by its title, that opens the
 * coursework's grading page (D-096).
 */
export const courseworkRow = (page: Page, title: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });

/** Create › Material, Assignment, Assessment, or Announcement on the instructor's class page (D-084, D-096). */
export async function createInClass(page: Page, item: "Material" | "Assignment" | "Assessment" | "Announcement") {
  await page.getByRole("main").getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/**
 * Checks which section of the instructor's class page is open, on any device (D-084): the Go to
 * menu holds the open section whether it or the tabs are showing.
 */
export async function expectClassSection(page: Page, section: ClassSection) {
  await expect(page.getByLabel("Go to")).toHaveValue(section);
}
