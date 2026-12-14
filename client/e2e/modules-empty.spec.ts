import { expectNoAxeViolations } from "./a11y";
import { callApi, expect, INSTRUCTOR, openClassTab, openRole, test } from "./fixtures";

// D-104: a class gets no made-up starter module. The instructor adds modules themselves, and a
// student sees a module only once it holds something.

test.describe("Modules without a starter", () => {
  test("instructor adds a top-level module from the Modules view", async ({ page }) => {
    await openRole(page, "instructor");
    await page.getByRole("complementary").getByRole("button", { name: /^IT101 Introduction to Programming/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Introduction to Programming" })).toBeVisible();
    await openClassTab(page, "Modules");

    await page.getByRole("main").getByRole("button", { name: "Add module", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add a module" });
    // An empty title is refused in place.
    await dialog.getByRole("button", { name: "Add module" }).click();
    await expect(dialog.getByText("Enter a title.")).toBeVisible();
    await dialog.getByRole("textbox", { name: /Module title/ }).fill("Unit 2 · Control flow");
    await dialog.getByRole("button", { name: "Add module" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("list", { name: "Modules" }).getByRole("button", { name: "Unit 2 · Control flow" })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("a student does not see a module until it has something in it @all", async ({ page, sandbox }) => {
    const created = await callApi<{ id: number }>(page, sandbox, INSTRUCTOR, "POST", "/api/classes/biology/modules", { title: "Unit 2 · Control flow" });

    await page.goto("/student/classes/biology?tab=Modules");
    const modules = page.getByRole("list", { name: "Modules" });
    await expect(modules.getByRole("button", { name: "Unit 1 · Foundations" })).toBeVisible();
    await expect(modules.getByRole("button", { name: "Unit 2 · Control flow" })).toHaveCount(0);

    await callApi(page, sandbox, INSTRUCTOR, "POST", "/api/classes/biology/materials", {
      moduleId: created.id,
      title: "Loops cheat sheet",
      kind: "Study guide",
      description: "for and while, side by side.",
    });
    await page.reload();
    await expect(modules.getByRole("button", { name: "Unit 2 · Control flow" })).toBeVisible();
  });
});
