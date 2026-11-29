# Class tools plan: idle sign-out, announcements to several sections, preview extras, class reports

Four requests from 2026-11-29, for instructors and students (not Admin). Each one was checked
against `main` first, and every choice below is the user's answer to a question asked before any
code changed. Decision: D-078 in [`ui-memory/DECISIONS.md`](ui-memory/DECISIONS.md). Approved
2026-11-29.

Two other requests were already built, and are not part of this plan:

- **Closing schoolwork.**
  - **By hand:** Close and Reopen on each Classwork row (D-036).
  - **Automatically:** the due date, "Accept late work until", and "Available from" (D-054).
  - **Tests:** the 66 server tests for closing, due dates, and late work pass on `main`.
- **Previews of PDF, Word, PowerPoint, Excel, image, and text materials.** Built by D-067 (PRs
  #70–#73). Office previews need LibreOffice on the server.

## Where things are today (2026-11-29)

| Area | Today |
|---|---|
| Sign-in | `/login` lets any filled-in email and password in (D-044). Nothing is stored, so `/student` and `/instructor` also open straight from the address bar. There is no Sign out |
| Idle time | Nothing happens however long a page sits unused |
| Announcements | One class at a time, from that class's Announcements tab. A class is one subject and one section from ISMS |
| Material previews | An Office file uploaded while the server had no LibreOffice keeps no preview for good. Old `.doc`, `.xls`, and `.ppt` files are refused |
| Instructor reports | None. Each class has the Gradebook (category averages, weights, standing), item analysis per exam, monthly attendance, and "N of M graded" per Classwork row |

## Delivery

One PR each, reviewed and tested before merging, in this order:

| PR | What |
|---|---|
| 0 | This plan and D-078 |
| 1 | Sign-in check and sign-out after 5 minutes idle (client only) |
| 2 | One announcement to several sections (API and client) |
| 3 | Material preview extras: make a missing preview, accept old Office files (API and client) |
| 4 | The Reports tab in each class (API and client) |

PR #91 (student module page, comments) was still open when this was written and also edits the
class page. Branches start from `main` and are updated once it merges.

## 1. Sign-in check and sign-out after 5 minutes idle

**What people get**

1. **The workspaces open only after signing in.** Student and Instructor pages, including `/`,
   send someone who isn't signed in to `/login`. Signing in returns them to the page they asked
   for, when it belongs to the workspace they chose. Admin is unchanged.
2. **Sign out** is added to the profile menu in both workspaces. In the Instructor workspace it
   goes through the "unsaved changes" check like any other way of leaving.
3. **What counts as activity:** moving the mouse, clicking, typing, scrolling, or touching the
   screen, in any tab of the LMS.
4. **After 4 minutes without activity**, a dialog says "You'll be signed out in 60 seconds" with a
   visible countdown and two buttons, **Stay signed in** and **Sign out now**.
   - Closing the dialog (Escape) also keeps the person signed in.
   - Moving the mouse behind the dialog doesn't dismiss it, so the warning can't vanish unread.
   - The countdown isn't read aloud every second. The dialog is announced once when it opens.
   - This meets WCAG 2.2.1: a warning, a simple way to extend, and more than 20 seconds to do it.
5. **At 5 minutes** every open LMS tab goes to `/login`. The sign-in page says "You were signed out
   after 5 minutes without activity."
6. **Live meetings never time out.** While someone is in a meeting, or waiting on its page for the
   instructor to start, the LMS counts them as active.
7. **In a quiz or exam**, typing, clicking, and scrolling are activity like anywhere else. Answers
   already save as they are typed, and leaving the page saves what is left, so a sign-out loses
   nothing.
8. **Unsaved builder changes** (an assessment or assignment builder left open with unsaved edits)
   are lost at an idle sign-out, as when a tab is closed. The warning dialog says so whenever that
   page has unsaved changes.

**How it works**

- **One shared record.** Signing in writes `tmcc-session` to `localStorage`: the account's
  workspaces and the time of the last activity. Nothing else goes in it: no email, no password.
  - Every tab reads and writes the same record, so all tabs share one idle clock.
  - Each tab writes its activity at most every 10 seconds.
  - Removing the record (Sign out, or the 5 minutes) reaches the other tabs through the `storage`
    event, and they go to `/login` too.
- **Timers are rechecked, not trusted.** Each tab sets one timer for the next checkpoint (warn or
  sign out). When it fires, the tab rereads the shared time, because another tab may have been
  used. Background tabs and a computer waking from sleep fire late; the tab works out the time
  then and signs out at once if 5 minutes have passed. Returning to a tab
  (`visibilitychange`) rechecks too.
- **Opening the LMS** after more than 5 minutes away counts as signed out.
- **Storage blocked** (some private windows): the session lives in that tab's memory, so that tab
  works and the others ask to sign in.
- **Signing out** removes the record, then goes to `/login`. Leaving the page unmounts open quizzes
  and work, which saves their last answers. The data cache is then cleared, so the next person at
  a shared computer sees nothing of the last one's work.
- **Meetings** hold the session open with `useHoldSession(active)` while the room is `waiting` or
  `connected`. This writes the activity time every 30 seconds.
- **Limit:** until real accounts exist (ISMS plan, Phase 4) this runs only in the browser. The LMS
  API still trusts the demo headers (D-032) and has no session to expire. When real sign-in comes,
  the server's session ends after the same 5 minutes and this code keeps the warning.

**Tests**

- Vitest: the session record (expiry, a damaged record, storage blocked) and the idle timer with
  fake timers (warn at 4:00, sign out at 5:00, Stay signed in, another tab's activity, a held
  session).
- Playwright, with the clock the suite already installs:
  - a signed-out visit goes to `/login`, and signing in returns to the page
  - warn at 4 minutes, Stay signed in
  - sign out at 5 minutes, with the message
  - two tabs signing out together
  - a quiz answer typed before the sign-out is still there after signing back in
  - Sign out from the profile menu
- The test fixture signs every page in by default. A spec opts out with `signedIn: false`.

## 2. One announcement to several sections

**What people get**

- The New announcement form in a class's Announcements tab gets **Post to**: a checkbox list of
  the instructor's current classes (subject code, name, and section). The class it was opened from
  is ticked, and there are **Select all** and **Clear** buttons.
- Posting makes **one copy in each ticked class**. The toast says how many: "Posted to 3 classes".
  Students of each class see it in their class stream and dashboard as today.
- **Copies are independent.** Archiving or restoring one leaves the others as they are.

**How it works**

- `POST /api/announcements` with `{ classIds, title, message }`.
  - The server checks that the instructor teaches every class and that each is still offered, the
    same check as posting to one class.
  - All copies are saved in one transaction, so it saves all or none. A refusal names the
    classes it was refused for.
  - Each copy is audited like a single post.
  - At most 20 classes per post.
- The single-class endpoint stays as it is.

**Tests:** server tests for access, all-or-none, the limit, and the audit. A Playwright journey posts
to two classes and checks both streams.

## 3. Material preview extras

**What people get**

1. **Make preview.** An instructor's material page shows **Make preview** for a Word, PowerPoint,
   or Excel file that has no preview (none was made, or making one failed), whenever the server
   has a converter. It runs the same conversion as an upload and shows the result. Students see the
   preview once it exists.
2. **Old Office files are accepted for materials:** `.doc`, `.xls`, and `.ppt`. They preview the same
   way, as a PDF copy. Assignment hand-ins keep today's file types.

**How it works**

- `POST /api/classes/{classId}/materials/{id}/file/preview`. Instructor of the class only. Refused
  while a conversion for that file is already running, and when the server has no converter.
- **Old Office files are checked from their bytes** (the compound-file format) and are stricter
  than the new formats:
  - The file must be a real Word, Excel, or PowerPoint document.
  - It is refused when it has macros (a VBA project) or is password-protected.
  - It is virus-scanned, then converted to PDF like the others.
  - LibreOffice runs as it does today, headless, with its own throwaway profile.
- **Local previews:** LibreOffice is not installed on the user's Mac, by their choice. Office
  previews work in Demo mode (ready-made), in CI (`LMS_REQUIRE_LIBREOFFICE=1`), and with the
  `lms-libreoffice:scratch` Docker image used for testing.

**Tests:** server tests for the new types, macros, password protection, a renamed non-Office file,
and Make preview (access, no converter, already running). A Playwright journey makes a missing
preview.

## 4. The Reports tab in each class

Instructors only. A **Reports** tab beside the class's other tabs, for that class (one subject and
one section).

**What it shows**

| Part | Contents |
|---|---|
| Scores per assessment | For each quiz, exam, and assignment: average, median, highest, lowest, a chart of how scores spread, and the pass rate against the class's passing score (Gradebook, 60 by default) |
| Completion | For each piece of work: turned in, turned in late, missing, still to grade, and excused |
| Students at risk | Anyone below the passing score overall, with 2 or more missing works, or under 80% attendance. Each is listed with the reasons and links to their work |
| Attendance | The class's attendance rate per month and the students under 80% |
| Compare with my other sections | This class beside the instructor's other current classes: average, pass rate, completion, attendance |

- **Charts** are drawn by the app as SVG, so no chart library is added. Each chart has its numbers
  in a table beside it for screen readers and keyboard users.
- **Download CSV:** the report's tables in one file. It uses the same CSV rules as meeting
  attendance (a byte-order mark, local times, and formula-looking cells made safe).
- **Print / save as PDF:** a print layout without the app's navigation, so the browser can save it
  as a PDF.
- **The numbers follow the Gradebook's rules**, so the two always agree:
  - graded work only
  - the latest graded assignment submission
  - the highest graded exam attempt
  - late penalties applied
  - excused work left out

**How it works**

- `GET /api/classes/{classId}/report`, instructor of the class only. It computes everything on the
  server from the same code the Gradebook and grading use, so the browser never works the rules
  out itself.
- `GET /api/me/class-report-summary`: the summary line for each of the instructor's current
  classes, for the comparison.
- No new tables; nothing is stored.

**Tests:** server tests for each number against a seeded class, including late penalties, excused
work, "not handed in" grades, and a class with no grades yet. A Playwright journey opens the tab and
compares sections, with axe and 320px checks, CSV download, and print.

## Not in this plan

- Real accounts and server-side sessions (ISMS plan, Phase 4).
- An Admin idle timeout.
- Editing an announcement after posting, and linked copies.
- Old Office files for assignment hand-ins.
- Reports for students, and reports across a whole subject or term.
