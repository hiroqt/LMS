# Official grade, Phase 2: compute it and show it in the Gradebook

Status: **draft, 2026-12-16. PR 1 (the calculation and its endpoint) is open. PR 2 (the Gradebook and Reports, D-110) is built on top of it and must not be released until the school answers the questions below.**
Builds on Phase 1 (D-108, pull request 122, merged into `main` on 2026-12-16).
The decision is D-109.

| Phase | What | Status |
|---|---|---|
| 1 | Record the inputs: grading period, component, attendance per period, character | Merged (PR 122) |
| **2** | **Compute Midterm, Finals and Final Grade; show them in the Gradebook** | **This plan** |
| 3 | Export the Excel file ISMS imports; keep a copy of what was submitted | Outlined at the end |

## The problem

Instructors have two grading systems, and the one that shows a number is the wrong one.

- The Gradebook lets each instructor set Activity weight, Exam weight and Passing score (40, 60 and 60
  by default). It treats quizzes and exams alike, and leaves out attendance and character.
- The school's grade is fixed: Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%, for
  Midterm and again for Finals. The Final Grade is the average of the two.

After Phase 2 there is one system, and no instructor can change its weights.

## What ISMS already decides

Read from our copy of the TMCC site (`Grades.aspx`, `GradesArchive.aspx.vb`). The registrar should confirm
it is still the rule, but the LMS must give the same result as ISMS, so this is the starting point.

| Grade | Equivalent | Remarks |
|---|---|---|
| 98-100 | 1.00 | PASSED |
| 95-97 | 1.25 | PASSED |
| 92-94 | 1.50 | PASSED |
| 88-91 | 1.75 | PASSED |
| 85-87 | 2.00 | PASSED |
| 82-84 | 2.25 | PASSED |
| 79-81 | 2.50 | PASSED |
| 76-78 | 2.75 | PASSED |
| 75 | 3.00 | PASSED |
| 70-74 | 4.00 | CONDITIONAL |
| Below 70 | 5.00 | FAILED |

- **The passing grade is 75.** The LMS's 60 came from the prototype.
- **ISMS expects whole numbers.** Its Grades page has no equivalent for a grade between two rows: 75.5 or
  97.4 leaves the Equivalent blank. Its printed report has the same gap in Remarks between 74 and 75.
- **ISMS takes three sheets per class:** Midterm, Final Term and Final Grade.

## How the grade is computed

For one student and one grading period:

1. **Each piece of work** gives a percentage: score / total x 100. The score is the one the Gradebook
   counts today (`CountedScoresAsync`): after late penalties, the latest graded assignment or the highest
   graded attempt. Excused work is left out.
2. **Term exam, Quizzes, Output:** the average of the percentages of the work in that part.
3. **Attendance:** days present / school days x 100, over that period's records.
4. **Character:** the score entered for that period.
5. **Period grade:** the five parts times their weights, added, then rounded to a whole number (.5 goes up).

Each part is kept to 2 decimals (66.67), and the grade is worked out from that number, so the parts on
screen give the same grade by hand.

**Final Grade:** the average of the two rounded period grades, rounded the same way. Using the rounded
grades means anyone can check it by hand from the two sheets in ISMS.

| | Term exam 30% | Quizzes 15% | Output 40% | Attendance 10% | Character 5% | Grade |
|---|---|---|---|---|---|---|
| Midterm | 80 | 90 | 85 | 95 | 100 | 24 + 13.5 + 34 + 9.5 + 5 = **86** |
| Finals | 70 | 80 | 78 | 90 | 100 | 21 + 12 + 31.2 + 9 + 5 = 78.2, so **78** |
| Final Grade | | | | | | (86 + 78) / 2 = **82**, 2.25, PASSED |

### No grade until it is complete

A period grade stays blank, with the reason, until all of these are true:

- Every part has something to count.
- Every published piece of work in the period has a score for that student, or the student is excused.
- The period has attendance for the student, and a character score.

**Nothing becomes 0 on its own.** Leaving missing work out would raise the grade; counting it as 0 would
fail a student over something not yet checked. The instructor decides, with what already exists: grade it,
record "not handed in", or excuse it.

Work with no grading period or component cannot be placed, so the class shows a notice that links to
**Classwork > Grading** until every piece has both.

How PR 1 applies this where the plan did not say:

- **Work counts once it is published or closed.** Drafts and archived work never do.
- **Work that cannot be placed holds back the grades it could change.** With no grading period it could
  belong to either, so Midterm and Finals both wait. With a period and no component, only that period waits.
- **An attendance record with no grading period** (one saved before Phase 1) holds both back the same way.
- **Attendance needs the student in every record of the period.** A student left out of one month is not
  counted as 0 days, and the month is not skipped.
- **A part with a missing score is blank too**, not an average of what is scored so far.
- **Every reason is listed at once**, so the instructor sees all that is left.

## What people see

### Gradebook (instructor)

- **Choose a class**, then **Midterm, Finals or Final Grade**. Both are in the URL.
- **A line of text, not fields:** "Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%.
  Set by the school. Passing grade: 75."
- **Midterm and Finals:** one row per student with the five parts, the grade, equivalent and remarks.
- **Final Grade:** one row per student with Midterm, Finals, Final Grade, equivalent and remarks.
- **An incomplete row** says what is missing ("Missing: 2 quiz scores, a character score") and links to
  where it is entered.
- **Removed:** Activity weight, Exam weight, Passing score and the category averages table.

### Class reports (instructor)

Reports need a number during the term, before any grade is complete. They change from the old 40/60 overall
to **Standing so far**: the official weights over the parts that have scores, across both periods, divided
by the weights of those parts. It needs at least one scored quiz, exam or output. It is always labelled
"so far", and never shown as a grade.

- Pass rate and "below passing" use 75 instead of each class's own number. **More students will be flagged
  than today**, because the default was 60. Tell instructors before release.
- Work with no component is left out of the standing, so the notice above also shows in Reports.

How PR 2 applies this where the plan did not say (D-110):

- **The standing needs a component, not a period.** Work with a component counts toward its part before
  it has a grading period; attendance counts whatever its period. Work with no score yet and excused work
  are left out, so the standing is never lowered by what is only missing. A 0 that was given is a score.
- **The standing is kept to 1 decimal, .5 up.** The class's standing is the average of its students'.
- **Pass rate per piece of work** is the share of graded students at 75% of its points or above.
- **A missing score names its work** (`reasons[].work`), so the row's link opens that work's grading page.
- **Both pages read again every time they open**, so a score just entered is never missing from them.
- **Remarks are shown as "Passed", "Conditional", "Failed"**; the API keeps ISMS's capitals for Phase 3.

### Students and admins

- **Students see nothing new** (D-108): not the grade, the standing or the character score, until the school
  decides.
- **Admin is unchanged.** Its figures come from scores, not from the weights.

## What changes in the code

**No database change.** Phase 1 stored everything needed. The `gradebook_settings` table stays, unused, so
going back to the previous version works. A later release can drop it.

| Where | Change |
|---|---|
| `server/.../Submissions/OfficialGrades.cs` (new, PR 1) | Weights, passing grade, equivalents, rounding and the calculation. No database access, so every rule is unit tested. The only place the numbers are written |
| `server/.../Submissions/OfficialGradeEndpoints.cs` (new, PR 1) | `GET /api/classes/{classId}/official-grades`, for the class's own instructor. The answer is described in `server/README.md` |
| `server/.../Submissions/GradebookEndpoints.cs` | The `PUT` goes. The `GET` keeps the category averages and loses weights, overall and passed, for students too |
| `server/.../Submissions/ReportEndpoints.cs` | Standing so far, and 75 |
| `server/.../Me/OverviewEndpoints.cs`, `client/src/shared/api/overview.ts` | The client stops reading gradebook settings. The API keeps sending them for one more release, because a browser still holding the old client fails without them |
| `client/.../pages/GradebookPage.tsx` | Rebuilt as above |
| `client/.../pages/class/ReportsTab.tsx`, `client/.../api/reports.ts` | Wording, including the CSV and print views |

- **Rounding:** use `MidpointRounding.AwayFromZero`. Plain `Math.Round` in C# rounds 74.5 to 74, which turns
  a pass into a conditional.
- **The client never computes a grade.** The server sends the result and the rules it used.
- **Weights are constants**, not a setting. If the school wants different weights per subject, they move to
  an admin setting (see question 2).

## Tests

- **Unit:** the worked example above; each edge of the table (69.5, 74.4, 74.5, 75, 97.5, 100); a blank for
  each missing part; excused work; late penalties; a month split between two periods.
- **Equivalence:** the LMS table gives the same result as the ISMS table for every whole number from 0 to 100.
- **API:** only the class's instructor gets the grades; a student and another instructor are refused.
- **Browser (PR 2):** enter the last missing score and see the grade appear; phone width; keyboard and axe.
  PR 1 has no page, so it checks the same journey through the API.
- **Changed journeys**, each needing a line in the decision: `instructor-more` SETTINGS (edits the weights)
  and `instructor-new` "gradebook warns when weights do not add up to 100%" are removed. Server tests that
  set weights (`SubmissionTests`, `CloseTests`, `ReportTests`) are rewritten.

## Delivery

PR 122 is merged, so both start from the new `main`.

| PR | What | Visible to instructors |
|---|---|---|
| 1 | The calculation, its endpoint and tests | No |
| 2 | The Gradebook, and Reports with Standing so far; the old weights go | Yes |

Gradebook and Reports change together, so the two never disagree. Deploying needs the LMS API and the
client only: no database step, and nothing for ISMS or the gateway.

## Questions for the school

PR 1 can start with the suggested answers, because each rule is in one file. **Do not release PR 2 until
questions 1 to 6 are answered.**

| # | Question | Suggested answer |
|---|---|---|
| 1 | Are 75 to pass, 70-74 conditional, and the equivalents above still the rule? | Yes, as in ISMS |
| 2 | Are the weights the same for every subject, including laboratory, PE, NSTP and OJT? | Yes |
| 3 | Is each period grade rounded to a whole number before the two are averaged? | Yes, .5 goes up |
| 4 | Inside a part, does each quiz count the same, or does a 50-item quiz count more than a 10-item one? | Each counts the same |
| 5 | What if a part has nothing to count: a class with no quizzes, or a student excused from all of them? | No grade until the school gives a rule |
| 6 | Is work never handed in a 0? | The instructor decides, for each student |
| 7 | When may students see their official grade, and the parts? Not needed for Phase 2 | Once it is final in ISMS |

Why question 3 matters: with 74.4 and 75.4, rounding first gives (74 + 75) / 2 = 74.5, so 75, PASSED.
Keeping decimals gives 74.9, CONDITIONAL.

## Phase 3, so Phase 2 leaves room for it

ISMS imports `.xlsx` on its Grades page. From the same code:

- It reads the **first sheet** and looks for one row with all five headers: `Student ID`, `Full Name`,
  `Grade`, `Equivalent`, `Remarks`. It stops at the first row with no Student ID.
- Students are matched by school ID number, which Phase 1 already stores.
- **The template ISMS offers for download has only the first three headers**, so a file made from it is
  refused. The LMS's file must have all five.
- INCOMPLETE, DROPPED and UNOFFICIAL WITHDRAWAL are decided by a person, so the export needs a way to choose
  them.
- A submitted sheet needs a saved copy, so a score changed later does not silently change what was sent.

The server can already write `.xlsx` (DocumentFormat.OpenXml), so no new package is needed.
