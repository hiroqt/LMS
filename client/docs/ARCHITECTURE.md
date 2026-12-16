# Architecture and data flow

The app is a React and Vite frontend, adopting TypeScript file by file. Student and Instructor are the rebuilt UIs in `src/features/` (cut over 2026-11-17, D-021); Admin was rebuilt in `src/features/admin` on the same shell and design system (D-038). Feature `api/` modules read and write the browser-local role store through TanStack Query, so the .NET API can replace the storage adapter without screen changes. `src/main.tsx` mounts the app providers and React Router; one catch-all route selects `/student`, `/instructor`, or `/admin` with the legacy `roleRouter.js` parser, so query, hash, `.html`, and subpath URLs resolve as before. `src/shared/layout/AppShell.tsx` is the responsive Student/Instructor shell (sidebar, Student bottom bar, Instructor drawer, skip link, connection banner); Admin uses the same shell. `src/features/student`, `src/features/instructor`, and `src/features/admin` implement the three role workspaces; all three read the LMS API (Admin since D-105).

The shared model follows the ERD: users, subjects, classrooms, enrollments, modules, materials, activities, activity submissions, exams, and exam submissions. Exam questions and their options are nested within each exam; answer and per-question-grade maps are nested within each submission. IDs link classroom records to their subjects, instructor, modules, and students. Materials and what the official grade is made of (grading period, component, attendance, character) extend the supplied ERD.

## Supplied ERD

![LMS database schema ERD](lms-erd.png)

This is the schema reference supplied for the prototype. The frontend model adapts it for browser-local demonstration data.

Student and Instructor data come from the LMS API (D-032): each workspace loads one overview for the person being viewed (`GET /api/me/overview`) and sends every change to the API, which checks access, validates, scores exams and writes metadata-only audit rows. `features/instructor/api/store.ts` and `features/student/api/catalog.ts` map the overview into the shapes the screens already used. Admin reads the same database through `/api/admin` (D-105), so its activity and learning figures reflect what instructors and students do.

Admin's activity and learning summaries are counted by the LMS API from the LMS database (D-105).

Admin pages sit under plain sidebar section labels, one click each (D-038). Since D-105 Admin keeps nothing in the browser: every screen reads `/api/admin` on the LMS API (`src/features/admin/api`), which only an admin can call. School records (students, staff, subjects, classes, terms) come from ISMS through the gateway and are read-only; activity, learning figures, audit records and the LMS's own settings come from the LMS database. When the gateway cannot answer, the API falls back to the LMS's synced copy and says so. Audit summaries omit answers, submission text, comments, feedback, and setting values. See `docs/SYSTEM_ADMINISTRATION.md`.

The current role UI is an initial connected prototype: exam authoring supports a single multiple-choice question, and assignment attachments store a filename and comment only. Essay grading, other question types, exam-wide timers and attempt/review policies, full enrollment editing, and a student roster picker remain outside this implementation slice even though the ERD and flow documents describe them.

## Boundaries

There is no user sign-in yet: the Student and Instructor workspaces send a demo identity (`X-Demo-User-Id`, `X-Demo-Role`) that the LMS API accepts only in Development and Demo mode, and the API enforces access against it. The path is: browser -> LMS API (`../server`, port 5200) -> ISMS API (`../isms-api`, port 5100) -> ISMS database. The ISMS API checks an API client's id and key, then that client's permission for the operation, and exposes read-only routes; the LMS API holds no ISMS database connection. The LMS API stores LMS-owned data in its own MySQL database, `lmsdb`, with a synced copy of ISMS classes and class lists. The browser tests run against the API in Demo mode (fictional seed, one SQLite database per test). There is no upload service: attachments are file names.

Class meetings (D-072) add a third service beside the two APIs: a self-hosted LiveKit media server (`../meet-server`). Video and sound go between browsers and LiveKit over WebRTC. The LMS API checks the class list, issues each person a short join pass carrying what they may publish, runs the host's controls through LiveKit's room API, relays chat (saving it only when the instructor turns that on), and records meeting attendance from LiveKit's signed webhooks.

Enumeration uses case-insensitive, order-independent exact matching; matching uses case-insensitive exact text in the corresponding order. Essays await manual grading. Grades use the latest graded activity submission and the highest graded exam attempt, after any late penalty. The official grade (D-109) is worked out on the server from those scores, attendance and character, and is shown only once everything it is made of is recorded; missing work is never counted as 0 by itself.

### Admin overview layout — 2026-10-29

The Orbit screenshot guides Overview proportions: four compact KPI cards, a two-thirds Course Activity chart beside a one-third classroom-status summary, and a full-width recent-activity table. Supporting analytics retain three equal columns beneath the table. Workspace management actions are located in their respective sections and tabs. Narrow layouts stack panels and contain table scrolling. Status counts use the selected term across all dates; the latest five activity rows reuse the existing term/date-filtered events and suppress duplicate course/system entries. Empty activity remains explicitly empty, and sample chart values stay labeled. SVG hover coordinates use the screen transformation to handle aspect-ratio padding.

Recent activity on the Admin dashboard is the newest rows of the LMS API's audit log. There is no sample or fallback feed (D-105): with nothing recorded, the panel says so.
