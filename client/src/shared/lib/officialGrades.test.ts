import { describe, expect, it } from "vitest";
import { characterScoreError, componentOf, periodOf, suggestComponent } from "./officialGrades";

describe("official grade inputs (D-108)", () => {
  it("suggests a component from an assessment's label", () => {
    expect(["Quiz", " long QUIZ ", "Exam", "Practical exam", ""].map(suggestComponent)).toEqual(["quiz", "quiz", "term_exam", "", ""]);
  });

  it("reads only periods and components it knows", () => {
    expect([periodOf("midterm"), periodOf("prelim"), periodOf(null)]).toEqual(["midterm", "", ""]);
    expect([componentOf("output"), componentOf("attendance"), componentOf(undefined)]).toEqual(["output", "", ""]);
  });

  it("takes character scores from 0 to 100 with at most 2 decimals", () => {
    for (const ok of ["", " ", "0", "100", "88.5", "90.25"]) expect(characterScoreError(ok)).toBeUndefined();
    for (const bad of ["-1", "101", "100.5", "90.125", "ten", "1e1"]) expect(characterScoreError(bad)).toMatch(/0 to 100/);
  });
});
