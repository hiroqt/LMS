# Instructor end-to-end user flow

This is the instructor prototype flow. It was traced from the classic Instructor UI and is implemented by the rebuilt UI in `src/features/instructor/` (see “Since the rebuild” below). Start at **Instructor** in the role picker or open `/instructor`. The workspace uses fictional demo identities; it opens after the demo sign-in at `/login` (D-078), and there is no server account yet.

**Standalone flowchart:** [Open the scalable instructor flowchart](flowcharts/tmcc-instructor-user-flow.svg). Connector letters in the SVG match the student chart convention: follow a letter to any corresponding letter elsewhere in the diagram.

```mermaid
flowchart TD
    START([Open /instructor]) --> IDENT[Load active fictional instructor]
    IDENT --> MULTI{More than one active instructor?}
    MULTI -->|Yes| CHOOSE[Choose instructor; class selection and year filter reset]
    MULTI -->|No| ASSIGNED{Any active classrooms assigned?}
    CHOOSE --> ASSIGNED
    IDENT --> ASSIGNED

    ASSIGNED -->|No| EMPTY[Show no-classrooms message and Open Admin link]
    EMPTY -->|My classes dropdown is still available| NEWCLASS
    ASSIGNED -->|Yes| HOME[Overview: greeting, review queue, classes]
    HOME --> DASH[One screen: review queue, teacher announcements, review counts, class cards, review previews, and upcoming school events]
    DASH -->|Select a class card| A1((A))
    DASH -->|Review student work / open review queue| F1((F))
    DASH -->|Calendar| CAL[Calendar page: a whole month of class deadlines; change month]
    CAL -->|Select a class deadline| A5((A))
    DASH -->|Select a teacher announcement| B1((B))
    HOME -->|Announcements in the sidebar| SCHOOLNEWS[Read school announcements and this week's employee birthdays from ISMS]

    IDENT --> TOOLS[Shared top bar: search, notifications, breadcrumbs, role switch]
    TOOLS -->|Search class result| A2((A))
    TOOLS -->|Search material or assessment result| CLASSES[Open Classes view; result is not opened directly]
    TOOLS -->|Select one of up to 5 submission notifications| F2((F))
    TOOLS -->|Breadcrumb home| HOME
    TOOLS -->|Switch role| ROLE[Open Student, Instructor, or Admin workspace]

    IDENT --> SIDEBAR[Sidebar: Overview, Calendar, Gradebook, Question sets, expandable My classes]
    SIDEBAR -->|Calendar| CAL
    SIDEBAR -->|Choose existing class| A3((A))
    ISMS[ISMS classes and class lists, read through the LMS API] --> K1((K))
    SIDEBAR -->|Gradebook| G1((G))
    SIDEBAR -->|Question sets| QS1((QS))
    A1 --> A4((A))
    A2 --> A4
    A3 --> A4
    A5 --> A4
    A4 --> PICK[Choose a class; filter by All years or available year levels]
    PICK --> CLASS[Open class; choose among visible class tabs]
    K1 --> K2((K))
    K2 --> SYNCED[Each current-term ISMS class appears under its instructor with default grade settings and no module yet]
    SYNCED --> SIDEBAR
    CLASS --> HEADER[Class header: subject, year, section, term, enrolled count, and class code]
    HEADER --> TABS{Choose a class tab}

    TABS -->|Stream| STREAM[Read welcome post, up to 3 work updates, up to 2 material updates, upcoming 4 items, and About panel]
    STREAM -->|Upcoming / View classwork| D1((D))
    STREAM -->|View materials| C1((C))
    STREAM -->|Post class content| E1((E))
    TABS -->|Classwork| D2((D))
    TABS -->|Classwork › Modules| MODULES[One button per module; its page lists the submodules (add, rename, reorder) and columns of materials, assignments, and assessments, each with Add and Move]
    TABS -->|Classwork › Grading| GS[Choose the grading period and component of each piece of work, Save changes]
    TABS -->|Announcements| B2((B))
    MODULES -->|A material| C2((C))
    TABS -->|People| PEOPLE[Search active enrolled students by name, school ID number or email]
    TABS -->|Attendance| AT[Pick a month and its grading period, set school days, enter days present per student, Save]
    TABS -->|People › Character| CH[Pick a grading period, enter each student's character score, Save]
    TABS -->|Meetings| MT[Schedule, start, or delete a class meeting; Start meeting opens the meeting page]
    TABS -->|To review| F3((F))
    TABS -->|Create menu| E2((E))

    D1 --> D3((D))
    D2 --> D3
    D3 --> WORK[Search and filter All work, Assignments, or Assessments]
    WORK -->|Create menu| E3((E))
    WORK -->|Review published row, due date, points, and status| WORK
    WORK -->|Open a row: its grading page, with Close or Reopen| CLOSE[Close: refused with the students still to grade until everyone has a grade; Reopen returns it to published]
    CLOSE -->|Still to grade| F4((F))

    B1 --> B2
    B2 --> ANNOUNCEMENTS[Read class notices; choose New announcement]
    ANNOUNCEMENTS --> COMPOSE[Enter required title up to 120 characters and message up to 1,200]
    COMPOSE -->|Cancel| ANNOUNCEMENTS
    COMPOSE -->|Post announcement| POSTED[Save class, instructor, timestamp, and active status]
    POSTED --> B3((B))
    B3 -->|Student-facing result| STUDENTNOTICE[Notice appears in connected Student class Stream]
    B3 -->|Instructor-facing result| NEWSNOTICE[Notice appears in Teacher announcements on the instructor Overview]
    NEWSNOTICE -->|Select notice| B1

    C1 --> C3((C))
    C2 --> C3
    C3 --> MATERIALS[A module's materials, on its page]
    MATERIALS -->|Add material| E4((E))
    MATERIALS -->|Open a material| MATPAGE[Material page: the students' preview, Download, Replace or Remove the file, Add, Change, or Remove the YouTube video, Archive, Delete]
    MATERIALS -->|Student-facing result| STUDENTMAT[Material is shared through the connected Student workspace]

    E1 --> E2
    E3 --> E2
    E4 --> E2
    E2 --> E5((E))
    E5 --> CONTENT{Choose a content category}
    CONTENT -->|Material| MATFORM[New material page: module, starting on the one it was added from; title, resource type, optional description; an optional YouTube video link; an optional file, uploaded with progress]
    MATFORM -->|Save and share| MATSAVED[Add material to this class]
    MATSAVED --> C4((C))
    CONTENT -->|Assignment| ACTFORM[Assignment builder: optional preset; Details tab: module, title, short description, instructions, points]
    ACTFORM --> ACTRULES[Hand-in tab: written answer, files, link; file types and count; own-work statement. Dates and grading tab: dates, late work, its last day and its penalty, resubmission, when grades show, an optional rubric]
    ACTRULES -->|Manage rubrics| RUBRICS[Rubrics page: open, copy, delete, or write a rubric]
    RUBRICS -->|New rubric or Open| RUBRIC[Rubric editor: title; 1 to 12 criteria with 2 to 6 levels each; running total; a locked one keeps its criteria and can be copied]
    RUBRIC -->|Save| RUBRICS
    ACTRULES -->|Save draft| ACTDRAFT[Draft: listed as Draft, students can't see it; Edit draft reopens it]
    ACTDRAFT --> ACTFORM
    ACTRULES -->|Publish| ACTSAVED[Add active assignment to this class]
    ACTSAVED --> D4((D))
    ACTSAVED --> I1((I))
    CONTENT -->|Assessment| EXFORM[Choose module; enter title, instructions, due date, time limit, and attempts]
    EXFORM --> SOURCE{Questions}
    SOURCE -->|Write new questions| QUESTION[Enter points, one question, four answer choices, and correct answer; a new set for this subject]
    SOURCE -->|Use an existing question set| PICKSET[Choose one of your sets for this subject; the exam is worth its points]
    QUESTION -->|Save and share| EXSAVED[Add active assessment to this class]
    PICKSET -->|Save and share| EXSAVED
    EXSAVED --> D5((D))
    EXSAVED --> I1
    C4 --> MATERIALS
    D4 --> WORK
    D5 --> WORK
    I1 --> STUDENTWORK[Student opens assigned classwork and submits demo work]
    STUDENTWORK --> I2((I))

    F1 --> F4((F))
    F2 --> F4
    F3 --> F4
    I2 --> F4
    F4 --> REVIEW[Choose a pending submission for this class]
    REVIEW -->|Assignment| AGRADE[Assignment grading page with the student chosen: filters, versions, file viewer, points or rubric, late penalty, own dates, excused, saved comments, Save and next, Return, zip]
    AGRADE --> SCORE[Enter final score and optional feedback]
    AGRADE -->|Manual grading tab · Didn't hand in| NHI[Give one student a grade, or give 0 or any points to everyone who handed in nothing, after a confirmation]
    REVIEW -->|Assessment with essays| EXREVIEW[Exam grading page with the attempt open: the server's points and each essay to score]
    EXREVIEW --> SCORE
    SCORE --> VALID{Score from 0 through maximum?}
    VALID -->|No| SCORE
    VALID -->|Yes · Save grade| SAVEGRADE[Save grade and optional feedback through the LMS API]
    SAVEGRADE --> GRADED[Submission becomes graded and leaves pending queue]
    GRADED --> J1((J))
    J1 --> RESULT[Matching Student work detail shows the saved score and feedback]

    G1 --> G2((G))
    G2 --> GRADEBOOK[Choose a class, then Midterm, Finals or Final Grade]
    GRADEBOOK --> RULES[Read the school's weights and passing grade]
    RULES --> OG{Does the student have everything the grade is made of?}
    OG -->|Yes| GRADE[Parts, grade, equivalent and remarks]
    OG -->|No| MISSING[Missing: links to the work's grading, Attendance, Character or Classwork Grading]
    MISSING -->|Enter it and come back| GRADEBOOK
    GRADE -->|Breadcrumb home| HOME

    QS1 --> QS2((QS))
    QS2 --> SETS[Question sets: title, subject, question count, total points, exams using each, Locked badge]
    SETS -->|Open a set| SET{Has a student started an exam that uses it?}
    SET -->|No| EDITSET[Edit title and questions; Save question set]
    SET -->|Yes · Locked| VIEWSET[Read-only questions with an explanation]
    EDITSET -->|Make a copy| COPY[Unlocked copy titled “… (copy)”, used by no exam]
    VIEWSET -->|Make a copy| COPY
    COPY --> EDITSET
    SETS -->|Exam listed under Used by| D6((D))
    D6 --> WORK
```

### Connector key

- **A** — dashboard class cards, class search results, and the sidebar dropdown converge on assigned-class selection.
- **B** — instructor News opens a classroom announcement; publishing returns the notice to instructor News and the Student class Stream.
- **C** — Classwork › Modules leads to a module's page and its materials (D-096); **Add material** there crosses through **E** to the New material page and returns to the module.
- **D** — classwork connects with the published assignment and assessment listings.
- **E** — the Create menu and a module page's Add buttons open the content pages (New material, the assignment and assessment builders); old Create content links open them too (D-096).
- **F** — overview review actions, notifications, the To review section, and demo student submissions converge on pending review; one submission opens on its grading page (D-096).
- **G** — Gradebook navigation opens a class's official grades (D-110); what a grade is missing links back into the class.
- **H** — instructor breadcrumbs return to Overview; role switching redirects to another workspace.
- **I** — saved classwork reaches the Student demo submission path and returns to instructor review.
- **J** — saving a grade updates the matching Student work detail; there is no standalone Student Grades page.
- **QS** — Question sets lists the instructor's reusable sets; a new assessment can use one instead of new questions, and a locked set is changed by copying it (D-034).
- **K** — classes are not created in the LMS. They arrive from ISMS and appear in the sidebar and Classes page of the instructor who teaches them (D-031).

## Code-based details

- **Initial state:** the page chooses the first active instructor by default. When several are active, a selector lets the demo user switch instructors. Active classrooms are filtered by the selected instructor. With no active classrooms, the normal dashboard is replaced by a no-classrooms message and an Admin link; there is no Create class action; classes are assigned in ISMS.
- **Overview:** on a wide screen the whole dashboard fits without scrolling; a panel whose list is longer scrolls inside itself (D-088). There is one view; the News & announcements view was removed (D-090). Beside the Review queue, **Teacher announcements** lists the five latest active class announcements; selecting one opens that class's Announcements in Stream. It shows awaiting review and active assessment counts. Class cards show student and coursework counts. Year filters are **All years** plus year levels present in that instructor's assigned classrooms. The review panel previews at most three submissions. The **Upcoming deadlines** panel lists the next six deadlines of published work in the instructor's classes; each opens its class's Classwork. Its **Calendar** control opens the Calendar page, a month of class deadlines. There are no school dates: ISMS sends no school calendar (D-104). With no classes, the Overview keeps its panels under a note that classes come from ISMS.
- **Announcements (D-107):** a sidebar page (`/instructor/announcements`) with the school's announcements and **Birthdays this week**, both read from ISMS. Announcements are those for everyone and for personnel, for every branch or the instructor's own; birthdays are active employees of the instructor's branch, Monday to Sunday, without the year of birth. Nothing is posted from here: class announcements are still posted on the class page. Attached files are opened in ISMS.
- **Calendar:** a month grid of academic dates and class deadlines beside that month's list, opened from the sidebar, the Overview, or News (`/instructor/calendar?month=YYYY-MM`). Previous month, Next month, and This month change the month. A class deadline opens that class's Classwork; academic dates are informational.
- **Shared top bar:** search matches up to six displayed results from assigned classes, instructor materials, and assessments. A class result selects that class and opens Stream. A material or assessment result only changes to the Classes view; it does not open the specific result. Notifications contain up to five pending submissions and open the selected review. Breadcrumb home returns to Overview; the role switch navigates to Student, Instructor, or Admin.
- **Classes:** year-level filters are also available on the Classes page, which shows a chooser for the visible classrooms. The class header includes the subject, section, term, enrolled count, and enrollment code. Stream shows a static welcome post, up to three work updates, up to two material updates, up to four upcoming due items, and the About panel. Stream links into Classwork, Materials, or Create content.
- **Class sections (D-084):** a class page has six sections: Stream (announcements and the form to post one), Classwork (Coursework, Modules and Grading views; D-096, D-108), To review (with its count), People (Class list, Attendance and Character views), Meetings, and Reports, plus a **Create** menu (Material, Assignment, Assessment, Announcement; D-096). Where the tabs don't fit, a **Go to** menu lists the sections. The header is one compact card: path, code, section, and term; the title beside Start meeting; and students, coursework, and to review on one line. Links to the old tab names land on their new place.
- **Class tabs:** Classwork searches the selected class's assignment and assessment rows, and filters All, Assignments, and Assessments; rows show due date, points, "N of M graded", and Draft, Published or Closed; a row opens its grading page (D-096), an assignment row also has Edit, and a draft has Edit draft (D-059). People searches active enrolled student names, school ID numbers and email addresses, and shows each student's ID number once ISMS has sent it. Announcements lists active class notices and provides a required title/message composer. To review lists only pending items for the selected class, and each opens on its grading page (D-096). Modules (D-033, D-096) lists the class's modules; each opens its own page (`/instructor/classes/:classId/modules/:moduleId`) with its submodules (one level) and columns of the materials, assignments, and assessments placed in it and its submodules. There an instructor adds a submodule, renames it, moves it up or down, moves any item to another module or submodule of the class, and adds a material, assignment, or assessment that starts in that module.
- **Classes from ISMS:** the LMS API syncs the current term's ISMS classes and class lists into its database; the workspace shows the classes of the instructor being viewed ("Choose demo instructor" on Overview, a demo identity, not a sign-in). A class seen for the first time has no module: the instructor adds modules with **Add module** on the Modules view, and a create page in a class with no module says **Add a module first** (D-104). A class ISMS stops offering becomes read-only with its content kept. Modules, materials, assignments, assessments, announcements, and grades are LMS-owned and stored by the LMS API (D-032). ISMS classes have no class code.
- **Create content:** materials are added on the New material page (`/instructor/classes/:classId/materials/new`, D-096). The forms require a title and module; the module picker lists each module followed by its submodules ("Unit 1 › 1.1 Joins"). Materials additionally have one of four resource types (Study guide, Reading, Video, Practice set) and an optional description. Assignments open the **assignment builder** (D-059): Details, Hand-in, and Dates and grading tabs, each at its own URL, with presets (Homework, In-class activity, Project, Copy a previous assignment) and a Summary that shows the rules exactly as students will read them, with Preview as student, Save draft, and Publish. A published assignment opens in the same builder from its Classwork row (Edit) with one Save changes action; a closed one is read-only until it is reopened. On Dates and grading, **Take points off late work** (a whole percent per calendar day late, up to a cap) is available only with a due date and late work, and **Grade with a rubric** chooses one of the class's rubrics: the assignment is then worth the rubric's total, and the rubric can't be changed once work is graded (D-063). **Rubrics** (`/instructor/classes/:classId/rubrics`, from the assignment builder's Manage rubrics; D-096) lists the class's rubrics with Open, Copy, and Delete (confirmed; refused while an assignment uses it or a grade has used it). The rubric editor has a title and 1–12 criteria, each with 2–6 levels worth points, and a running total; a rubric that has been used to grade is locked: only its title changes, and Copy makes an editable copy. Assessments support instructions, due date, time limit (0 means none), and attempts allowed (1 to 20), and then either **Write new questions** (points, one required question, four required answer choices, and one correct answer; this creates a new question set for the class's subject) or **Use an existing question set** (one of the instructor's sets for that subject; the exam is worth the set's points). Each exam keeps its own dates, attempts, and time limit.
- **Announcements:** posting requires a nonblank title and message (maximum 120 and 1,200 characters). Saving associates the notice with the selected class and instructor and timestamps it. It appears in the instructor News list and the connected Student class Stream. Cancel closes the composer.
- **Submissions and grading:** the overview hero, review list, notification menu, and class To review section enter the same review flow; one submission opens on its grading page, the assignment's with the student chosen or the exam's with the attempt open (D-096). It holds handed-in assignments without a grade, and exam attempts with essays. Multiple-choice and true/false exams are graded by the server on submit, so they never wait for review. Assignments show the student's note, link, and uploaded files (Download), the typed file name only for work from before uploads, and **Open the grading page** (D-061). An exam review shows the server's points for each question and asks for points on each essay.
- **Attendance (D-035):** monthly totals, not a daily roll call. Pick a month (this month and the eleven before it, plus any older month already recorded), enter the month's school days (1 to the days in that month) and each student's days present (0 to the school days). Each row shows the live attendance % (days present ÷ school days × 100). **Save attendance** stores the whole month in one call (Saving…/Saved); out-of-range values show a field error, and lowering the school days below a saved entry is refused with the students named. Leaving a student blank before the first save means not recorded; a saved entry cannot be cleared. Attendance is 10% of the official grade of the grading period it is recorded for (D-109).
- **What the official grade is made of (D-108):** the school's grade is Term exam 30%, Quizzes 15%, Output 40%, Attendance 10% and Character 5% for Midterm and again for Finals, and the Final Grade is the average of the two. The LMS records these inputs and does not compute the grade yet. Every assignment and assessment has a **Grading period** and a **Counts toward** choice on its Details tab: a new assignment starts as Output, an assessment as its category suggests (Quiz and Long Quiz are Quizzes, Exam is Term exam), and the period starts as "Not chosen yet". **Classwork › Grading** lists all work, whatever its status, with both choices and the count still missing one; it is the only place to change them on a published assessment or closed work. **People › Character** holds one score from 0 to 100 per student and grading period; an emptied score is removed. Students see neither. On **Attendance**, each record belongs to a grading period: a month that covers both has one record for each, whose school days together fit in the month, and a month saved under the wrong term is moved with **The whole month belongs to …**. A saved record cannot be deleted.
- **Question sets:** each set belongs to one instructor and one subject they teach and can back exams in any of their classes for that subject. The page lists question count, total points, the exams that use each set (archived exams left out), and a **Locked** badge once any student has started one of those exams. An unlocked set can be edited (title, prompts, points, choices, answers; multiple-choice questions can be added; questions removed) and saved as a whole. A locked set is read-only, with an explanation; **Make a copy** (available on every set) creates an unlocked copy used by no exam, which can then be edited and chosen for new exams (D-034).
- **Gradebook (D-110):** the school's official grade for each student of a class. Choose the class, then **Midterm**, **Finals** or **Final Grade**; both stay in the URL. A line of text gives the rules: Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%, set by the school, passing grade 75. Midterm and Finals show each student's five parts, the grade (a whole number), the equivalent (1.00 to 5.00) and the remarks (Passed, Conditional, Failed). Final Grade shows Midterm, Finals, their average, the equivalent and the remarks. A grade shows only once everything it is made of is recorded; until then the row says what is missing ("Missing: 1 quiz score, a character score") and each item opens where it is entered. Work or attendance with no grading period holds back the grades it could change, and a notice links to Classwork › Grading. Nothing is edited on this page, and work never handed in is not a 0 until the instructor gives it one. Students do not see these grades.

## Completion and prototype limits

- Classes come from ISMS through the LMS API. Admin can still create demo subjects and classrooms in its browser-local demo data; those do not reach the Instructor or Student workspaces.
- Announcement completion means the notice is stored by the LMS API and shown in the instructor News view and the Student class Stream.
- A grade is complete when a valid score is saved. The submission is marked graded and removed from the pending queue. The Student sees the score and optional feedback in the matching work detail after returning to or refreshing the Student workspace; there is no standalone Student Grades page.
- There is no real account yet (`/login` takes the demo accounts, D-078 and D-080, and the instructor is a demo identity), no real file upload, and no class codes. The LMS API enforces who may see and change each class.

## Since the rebuild (2026-11-17)

The journeys above are unchanged and are verified by `e2e/instructor-flow.spec.ts`, `e2e/instructor-more.spec.ts`, and `e2e/shell.spec.ts`. The rebuilt UI adds:

- **A material's file opens full screen (D-079):** the material page shows the file as the card students see, which opens the same full-screen viewer; the File panel beside it keeps Download, Replace, Remove, and Make preview.
- **Class reports (D-078):** every class has a **Reports** tab for its instructor: the class's standing so far and the share of students at 75 or above, work handed in, attendance, and students at risk; scores per quiz, exam and assignment with how one assessment's scores spread; completion (turned in, late, missing, to grade, excused, not due yet); students at risk with the reasons (standing so far below 75, 2 or more missing works, attendance under 80%); attendance per month; and the instructor's other current classes side by side. **Download CSV** saves its tables; **Print or save as PDF** prints the report without the app around it. A student's **standing so far** is the official grade's weights over the parts that have a score, across both periods; it is not a grade and is always labelled "so far" (D-110). Work with no component is left out of it, and the tab says so with a button to Classwork › Grading. Passing is 75 for every class.
- **Old Office files and Make preview (D-078):** a material can be a Word, Excel or PowerPoint 97–2003 file (`.doc`, `.xls`, `.ppt`); one with macros or a password is refused with the reason. An Office file that has no preview (uploaded while the server had no converter, or the conversion failed) shows **Make preview** on its page whenever the server can make one now.
- **One announcement to several classes (D-078):** the New announcement form lists the instructor's current classes under **Post to**, this class ticked first, with Select all and Clear. Posting puts its own copy in each ticked class (all of them or none) and the toast says how many. With one class, the form is as before.
- **Sign-in and idle sign-out (D-078):** as for students. Profile → **Sign out** goes through the unsaved-changes check; the idle warning says when changes on the page would be lost (`e2e/idle-sign-out.spec.ts`).
- **Every screen, tab, open form, and selected submission has a URL**, so notifications and "Review" open straight into grading.
- **Search results open the matching class tab** (Modules for a material, or Classwork) instead of only the Classes view (D-017, D-096).
- **Deleting a material asks first** in a dialog that names it. Forms and the announcement composer explain missing fields inline and show character counts.
- **Grading** shows the server's points per question for exams with essays and asks for each essay's points; assignment scores start empty. Saving confirms with a message.
- **Gradebook** shows the school's official grade instead of a class's own weights (D-110); the server works out every number (the classic page showed NaN% for graded assignments).
- The class header shows the **class code with a copy button**.
- **Attendance tab** (D-035): monthly attendance per class (`e2e/attendance.spec.ts`); it counts toward the official grade (D-109).
- **Class meetings** (D-072): live video for the class on the school's own media server. The class header's **Start meeting** starts one now and opens the meeting page in the same tab; while one is on, a **Live now** banner above the tabs has **Join meeting**. The **Meetings** tab lists upcoming meetings (with **Schedule a meeting**, **Start**, and **Delete**, confirmed) and past ones with their length. The meeting page is full screen: a pre-join screen (camera preview, Microphone and Camera, starting with the mic on), then everyone's tiles with Microphone, Camera, **Share screen**, **Raise hand**, **Reactions**, **Chat**, **People**, **More** (Data saver, Grid or Speaker layout), pinning, and **Leave** (`e2e/meetings.spec.ts`). The instructor also has **Host controls** (lock the meeting; whether students may turn on their mic or camera, share their screen, or chat; save the chat; students join muted, which can also be set when scheduling), an actions menu on each person in **People** (Mute, Ask to unmute, Let speak, Lower hand, Stop their screen share, Remove from the meeting), **Mute everyone**, and **Leave** → **End the meeting for everyone**. The Overview dashboard lists live and coming meetings when there are any. A past meeting in the Meetings tab opens its page: **Attendance** (who joined, when, how often, and for how many minutes; **Download CSV**; not counted in monthly attendance) and the **Saved chat** with **Delete the saved chat**. On a computer, **Blur background** is on the pre-join screen and in More.
- **Closing an activity** (D-036): each Classwork row shows "N of M graded"; **Close** (and **Reopen** once closed) is on its grading page (D-096). Close is refused until every student on the class list has a grade and lists who is left, in a dialog; the grading page's **Manual grading** tab has **Didn't hand in** to grade students who handed in nothing, one at a time or with **Give 0 to everyone who didn't hand in** (confirmed; points default to 0). Closed work takes no more hand-ins or attempts; grades can still be corrected (`e2e/close-activities.spec.ts`).
- **Phones:** the drawer holds navigation and the class list and closes on any choice; search opens in a sheet.
- **Assessment builder** (D-040): Create on the Assessments card opens its own page (`…/assessments/new`, then `…/:id/edit`): Details, Questions (write them in sections with every type, import a file, or use a question set), Settings (dates, attempts, time limit, what students see after submitting, spelling, shuffle), and a summary with **Preview as student**, **Save draft**, and **Publish**. Publishing is refused while a question needs attention. Drafts show **Draft** in Classwork with **Edit draft** (`e2e/assessment-builder.spec.ts`, journey E in `instructor-more`).
- **Import** (D-041): a Word, Excel, CSV, or pasted exam becomes draft questions with the original text and warnings beside each; nothing is saved until the instructor saves.
- **Exam grading page** (D-043): Classwork's **Grading** opens `…/assessments/:id/grading` with Submissions (each answer beside its key, points overrides for typed answers), Spelling review (accept or reject near misses), and Item analysis (correct rate, top answers, a "Check the key" warning). **Fix answer key** re-scores every submitted attempt (D-042), also from a locked question set (`e2e/grading-accuracy.spec.ts`).
- **Assignment grading page** (D-061): Classwork's **Grading** on an assignment opens `…/assignments/:id/grading?filter=&student=`: every student on the class list with their latest version, filters with counts (All, Needs grading, Late, Missing, Graded, Returned), the written answer, the link, the files with a viewer for photos, PDF and text (Word, PowerPoint and Excel are download-only) and "Same file as another student", earlier versions, points and feedback with **Save** and **Save and next**, grades for students who handed in nothing after the last day, and, when grades wait to be returned, **Return** for one student or **Return all graded** (`e2e/assignment-grading.spec.ts`).
- **Assignment grading, Phase 3** (D-064): the Score field takes the raw points, and late work on an assignment with a late penalty shows the sum ("18 − 20% (2 days late) = 14.4 of 20") and **Waive the late penalty for this student**; the list shows the score after the penalty. An assignment with a rubric is graded by choosing a level for each criterion (every one is needed). On a student's work: **Give this student more time** (their own due date and last day), **Remove their own dates**, **Excuse from this assignment** / **No longer excused**, each confirmed; the list shows "Own due date" and **Excused** (a filter of its own; excused students are left out of Needs grading, Missing and the gradebook). The feedback has **Saved comments** (add, edit, delete) and **Save this feedback as a comment**. With held grades, **Return selected (N)** returns the students ticked. **Download all work (.zip)** saves every student's latest work. The class Submissions tab sends an assignment with a rubric to this page (`e2e/assignment-grading-more.spec.ts`).

Implementation references: [Instructor workspace](../src/features/instructor/InstructorApp.tsx), [screens and class tabs](../src/features/instructor/pages/), [data, rules, and writes](../src/features/instructor/api/), [shared shell](../src/shared/layout/AppShell.tsx), and the [selector test fixture](../src/features/instructor/api/testing/roleStore.js).
