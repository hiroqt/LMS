import { describe, expect, it } from "vitest";
import { CLASS_TABS, instructorPaths, monthParam, placeOf, sectionFromSlug, sectionSlug } from "./paths";

describe("class page places (D-084)", () => {
  it("lands every tab name from before on its new section and view", () => {
    expect(placeOf("Announcements")).toEqual({ section: "Stream" });
    expect(placeOf("Modules")).toEqual({ section: "Classwork", view: "modules" });
    expect(placeOf("Materials")).toEqual({ section: "Classwork", view: "materials" });
    expect(placeOf("Create content")).toEqual({ section: "Classwork", view: "create" });
    expect(placeOf("Submissions")).toEqual({ section: "To review" });
    expect(placeOf("Attendance")).toEqual({ section: "People", view: "attendance" });
    expect(placeOf("Classwork")).toEqual({ section: "Classwork", view: "work" });
    expect(placeOf("People")).toEqual({ section: "People", view: "list" });
    for (const section of ["Stream", "To review", "Meetings", "Reports"] as const) expect(placeOf(section)).toEqual({ section });
  });

  it("takes a known view from the URL and ignores any other", () => {
    expect(placeOf("Classwork", "materials")).toEqual({ section: "Classwork", view: "materials" });
    expect(placeOf("Classwork", "attendance")).toEqual({ section: "Classwork", view: "work" });
    expect(placeOf("People", "attendance")).toEqual({ section: "People", view: "attendance" });
    expect(placeOf("People", "nonsense")).toEqual({ section: "People", view: "list" });
  });

  it("writes links in the new form, so old names still lead to the right place", () => {
    const page = (tab: (typeof CLASS_TABS)[number], extra?: Parameters<typeof instructorPaths.classPage>[2]) => instructorPaths.classPage("it 101", tab, extra);
    expect(page("Stream")).toBe("/instructor/classes/it%20101");
    expect(page("Announcements")).toBe("/instructor/classes/it%20101");
    expect(page("Materials")).toBe("/instructor/classes/it%20101?tab=Classwork&view=materials");
    expect(page("Classwork")).toBe("/instructor/classes/it%20101?tab=Classwork");
    expect(page("Submissions", { review: "s-9" })).toBe("/instructor/classes/it%20101?tab=To+review&review=s-9");
    expect(page("Attendance")).toBe("/instructor/classes/it%20101?tab=People&view=attendance");
    expect(page("Create content", { create: "material" })).toBe("/instructor/classes/it%20101?tab=Classwork&view=create&create=material");
    expect(page("Stream", { compose: true })).toBe("/instructor/classes/it%20101?compose=announcement");
    expect(page("Classwork", { view: "modules" })).toBe("/instructor/classes/it%20101?tab=Classwork&view=modules");
  });

  it("turns sections into tab values without spaces, and back", () => {
    expect(sectionSlug("To review")).toBe("to-review");
    expect(sectionFromSlug("to-review")).toBe("To review");
    expect(sectionFromSlug("unknown")).toBe("Stream");
  });
});

describe("calendar path (D-088)", () => {
  it("writes the month as YYYY-MM, and no month for the current one", () => {
    expect(instructorPaths.calendar()).toBe("/instructor/calendar");
    expect(instructorPaths.calendar(new Date(2026, 0, 15))).toBe("/instructor/calendar?month=2026-01");
    expect(monthParam(new Date(2026, 11, 1))).toBe("2026-12");
  });
});
