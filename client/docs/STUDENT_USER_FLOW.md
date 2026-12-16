# Student user flow

This chart describes the student-facing flows implemented in the TMCC LMS prototype. Begin at **Today**, after the demo sign-in at `/login` (D-078); there is no server account yet. All names, classes, events, and assessments are fictional demo data.

**Standalone flowchart image:** [Open the scalable SVG](flowcharts/tmcc-student-user-flow.svg). It uses standard process, decision, start/end, and letter-connector symbols.

```mermaid
flowchart TD
    A([Open TMCC LMS]) --> B[Today dashboard]

    B --> C{Choose a workspace action}
    C -->|News and announcements| N[Switch dashboard to News & announcements]
    N --> N1[Read teacher announcements]
    N --> N2[Read school announcements from ISMS]

    C -->|Calendar icon| CAL[Calendar: class deadlines]
    C -->|Tasks| T[Tasks list]
    C -->|My classes| CL[Choose a class]
    C -->|Search| S[Search classes, assessments, and materials]
    C -->|Notifications bell| NO[Open upcoming assessment reminder]
    C -->|Today| P[Choose the demo student to view]
    C -->|Due this week count| TW[Tasks: Due this week selected]
    C -->|Missing count| TM[Tasks: Missing selected]
    C -->|Done count| TD[Tasks: Done selected]
    C -->|Week activities summary| CAL
    C -->|Active class| CL
    C -->|Assessment shortcut| AD
    C -->|Material shortcut| MD

    CAL --> CAL1[Browse months or this week's agenda]
    CAL1 --> CAL2{Select a date entry}
    CAL2 -->|Assessment deadline| AD
    CAL2 -->|Academic event| CAL1

    T --> T1[Choose filter: Due soon, Due this week, Missing, or Done]
    T1 --> T2[Browse matching assessments]
    TW --> T2
    TD --> T2
    TM --> T2
    T2 -->|Open an assessment| AD
    T2 -->|No matching work| T1

    CL --> CL1[Open class Stream]
    CL1 --> CL2{Choose class tab}
    CL2 -->|Stream| STREAM[Read class updates and open linked work or material]
    CL2 -->|Classwork| CW[Browse or filter Quiz, Long Quiz, and Exam]
    CL2 -->|Modules| MODS[Module buttons; open a module's own page to see its assessments, activities, assignments, and materials in four columns and its submodules, then open one or go back to Modules]
    CL2 -->|Materials| MAT[Materials by module and submodule, or newest first; filter by type; search]
    CL2 -->|People| PEOPLE[Search the student roster]
    CL2 -->|Attendance| CLAT[Read own attendance % per month]
    CL2 -->|Meetings| CLMT[Upcoming and past class meetings; Join meeting from the Live now banner]
    STREAM -->|Open assessment| AD
    STREAM -->|Open material| MD
    CW -->|Open assessment| AD
    AD -->|Closed by the instructor| CLOSED[Shows Closed with no hand-in or start; a grade given without work reads Not handed in]
    MAT -->|Open material| MD
    PEOPLE -->|Choose another class or workspace item| CL

    S --> S1{Choose a result}
    S1 -->|Class| CL
    S1 -->|Assessment| AD
    S1 -->|Material| MD
    NO --> AD

    AD[Assessment details] -->|Back to classwork| CW
    AD -->|Start assessment or practice again| Q[Timed question flow]
    Q --> Q1[Choose an answer; it saves to the class record]
    Q1 -->|Previous, next, or question list| Q
    Q1 -->|Timer expires| Q2[Advance to next question]
    Q1 -->|Submit assessment| CONF{Confirm submission}
    Q -->|Review and submit| CONF
    Q -->|Exit assessment, confirmed| AD
    Q -->|Previous, next, or question list| Q
    CONF -->|Keep working| Q
    CONF -->|Confirm submit| R[Result and answer review]
    Q2 -->|Last question times out| R
    R -->|Back to classwork| CW
    R -->|Practice again| Q

    MD[Material detail] -->|Play its YouTube video, preview the file, download it, read the description| MD1[Back; no previous or next material, D-102]
    MD1 -->|Back to class| MAT

    P -->|Reset immediately| B
```

## How to read this flow

- **Today** is the starting point and the workspace breadcrumb returns to it. The dashboard can switch between Overview and News & announcements; its due, completed, activity, class, assessment, and material shortcuts open the corresponding workspace path.
- The **calendar** is opened from the top bar or the dashboard. It lists the due dates of the student's classwork only, and each leads to its assessment details. ISMS sends no school calendar, so there are no school dates (D-104).
- **Tasks** groups assessments by due status. Selecting an assessment opens the same details view as calendar, notifications, search, and classwork.
- A **class** opens on Stream. Its tabs provide Stream, Classwork, Modules, Materials, People, Attendance, and Meetings. Modules (D-033) shows each module with its submodules nested under it and the materials and assessments placed in each. Attendance lists the student's own months, newest first: days present, school days, and attendance % (days present ÷ school days × 100), or "Not recorded" when the instructor has not entered their days. A month shows its grading period once the instructor has chosen one, and a month that covers both Midterm and Finals has a row for each (D-108). It counts toward the official grade, which students do not see in the LMS (D-109, D-110). Assessment and material detail back buttons return to their matching class tab, or to the module page when opened from one (D-077).
- **Class meetings** (D-072): while the instructor has a meeting on, a **Live now** banner above the class tabs has **Join meeting** (it replaces the Discord link). The meeting page opens in the same tab on a pre-join screen: the camera preview, Microphone (off to start, and not available when the instructor hasn't let students speak) and Camera, then **Join now**. A meeting that hasn't started shows **Waiting for the instructor** and joins by itself when it starts. In the meeting: **Raise hand** (shown first in People, to everyone), **Reactions** (six, on your tile for a few seconds), **Chat** (with an unread count; everyone sees when the instructor saves it; links open), **People**, **Share screen** on a computer when the instructor allows it, and **More** for **Data saver** (stops other people's video, keeps sound and shared screens) and Grid or Speaker layout; anyone can be pinned. A shared screen fills the meeting with everyone in a strip. On a phone, Chat and People open as a sheet. When the instructor asks you to unmute, a prompt offers **Turn on mic** or **Not now**; changes to what students may do, the lock, and chat saving are said above the meeting. The Today dashboard lists live and coming meetings when there are any; a live one joins from its row. A past meeting in the Meetings tab opens its page with the saved chat, when the instructor saved it. On a computer, **Blur background** is on the pre-join screen and in More; it is remembered. **Leave** ends with **Join again** and **Back to class**. The **Meetings** tab lists upcoming and past meetings, read-only.
- Starting an assessment starts, or resumes, an attempt on the LMS API, which sends the questions without their answers. Each question has its own 60-second timer in the browser; the server enforces the exam's overall time limit and attempt limit. Answers save to the server as the student works. Timeouts advance automatically; the final timeout submits. Manual submission asks for confirmation before showing the result.
- The server scores multiple-choice and true/false answers on submit; the result shows the score and which questions were right without revealing the correct options. Work handed in and grades are stored by the LMS API (D-032). Material review state lasts only for the current app session. Today's "Choose demo student" switches which student the workspace shows; this is a demo identity, not a sign-in.

## Prototype boundaries

There is no real account yet: `/login` takes the demo accounts (D-078, D-080), and the student is a demo identity chosen on Today, which the LMS API accepts only in Development and Demo mode. Work, attempts, grades and uploaded assignment files are saved by the LMS API (D-055, D-060).

## Since the rebuild (2026-11-17)

The journeys above are unchanged and are verified by `e2e/student-flow.spec.ts` and `e2e/shell.spec.ts`. The rebuilt UI adds:

- **A material's file opens full screen (D-079):** a material page shows what the instructor wrote, then the file as a card with a picture of it; opening the card shows the file in a dark full-screen viewer with Print, Download, Open in a new tab, the page number, and zoom. Esc closes it.
- **Sign-in and idle sign-out (D-078):** the workspace opens only after the demo sign-in at `/login`, which then returns to the page asked for. Profile → **Sign out**. After 4 minutes without activity (mouse, keys, touch, scrolling, in any tab), a dialog counts down 60 seconds with **Stay signed in**; at 5 minutes every tab goes to `/login`, which says why, and signing in again returns to the same page with typed work kept. A live meeting, or waiting for one to start, never times out (`e2e/idle-sign-out.spec.ts`).
- **Every screen has a URL** (`/student/tasks?status=Missing`, `/student/classes/<id>?tab=Materials`, `/student/assessments/<id>/quiz`, …), so Back, Forward, refresh, and shared links work.
- **Tasks** shows the four statuses as one-tap filters with counts instead of a dropdown.
- **Exams show the instructor's grade and feedback** on the assessment page once graded, plus "View your result" (D-015).
- **Quiz:** number keys 1–4 pick answers, the timer and progress stay visible while scrolling, and timer milestones are announced politely. Per-question timers keep the same rules but are timestamp-based, so a sleeping phone cannot slow them.
- **Navigation (D-023):** Dashboard (formerly Today), My Classes, Tasks & Assessments, Calendar, and News & Announcements, which is now its own page instead of a toggle on the dashboard. On phones these are in the bottom bar (Dashboard, Classes, Tasks, Calendar, News), with a search sheet.
- **School announcements (D-107):** News & Announcements shows the school's announcements from ISMS above the teachers' ones: those for everyone and for students, for every branch or the student's own. Five show first, then **Show all**. When ISMS can't be reached the section says so, with **Try again**; teacher announcements still show. Employee birthdays are never shown to students.
- **Dashboard (D-066, D-071):** greeting with the date and term week, the Next due tile with the latest announcements beside it, then Tasks & Assessments (status buttons that count the work due this week, missing, and done, over the next deadlines with due-date pills) beside an Academic Calendar timeline, and My Classes as one row of cards that scrolls sideways when they outnumber the width.
- **Offline:** after one visit the app opens without a connection, and answers keep saving on the device.
- **Closed activities** (D-036): once the instructor closes an assignment or assessment it shows **Closed** and offers no hand-in or start; a grade the instructor gave without anything handed in reads **Not handed in** with the score (`e2e/close-activities.spec.ts`).
- **Handing in an assignment** (D-060): the assignment page lists the instructions and the rules in plain words, and a **Your work** card shows the state (Assigned, Draft, Turned in, Missing, Graded, Returned, Not handed in, and Late). The written answer and link save as the student types; files are chosen (or photographed on phones) and upload one at a time with progress, Cancel, and Retry or Remove when one is refused. **Turn in** confirms exactly what is handed in (and "This is my own work" when asked), then shows a receipt with the time, the version, and each file's code, which stays after a reload. **Take back** and **Turn in a new version** appear when the assignment allows them; earlier versions are listed. Once the work is handed in, the instructions and the rules are hidden (the rubric stays until the grade shows it), and they come back with the editor after Take back or Turn in a new version (D-074). Past the due date with late work off, the card gives the reason and nothing can be edited. Uploading and turning in need a connection, and the card says so offline (`e2e/assignment-work.spec.ts`).
- **Own due dates, excused work, late penalties and rubrics** (D-065): when the instructor gave the student more time, the page, the rules and every list (Tasks, Today, Calendar) use the student's own due date, and the rules say "Your due date: … (your instructor gave you more time)". An excused student sees **Excused** and that nothing needs to be handed in and it does not count toward their grade; there is no editor or Turn in, work already handed in stays visible, and the assignment is never due or missing in their lists. Late work with a penalty: the turn-in confirmation says what turning in now loses, and the grade shows the points given, the percent taken off and days late, and the score after it, or "Late penalty waived". An assignment with a rubric shows it before handing in, and the grade shows the level chosen for each criterion. A grade held until returned shows none of this (`e2e/assignment-work-more.spec.ts`).
- **Question types** (D-040): besides multiple choice, quizzes can ask true or false, identification, enumeration, essay, modified true or false (the underlined phrase is read out), and matching. Section directions sit above their questions; the assessment page and the quiz header say how spelling is checked. Typed answers save on their own (D-043), and the submit dialog lists unanswered questions.
- **Results** show Correct, Partly correct, Incorrect, or Waiting for grading per question, spelling notes, and the correct answers only when the instructor allows it; "Your score was updated" appears after the instructor fixes a key (`e2e/quiz-types.spec.ts`).

Implementation references: [Student workspace](../src/features/student/StudentApp.tsx), [screens](../src/features/student/pages/), [data and rules](../src/features/student/api/), [fictional seed data](../src/data.js), and [project scope](PROJECT_BRIEF.md).
