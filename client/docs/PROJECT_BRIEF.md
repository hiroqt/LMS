# Project brief

## Goal

Demonstrate a fictional college Information Technology LMS to developers and school management through connected student, instructor, and admin workspaces. Open each role directly without sign-in. The frontend uses the supplied ERD as a starting point, with additions for materials and the school's official grade.

## Role outcomes

- Admin: monitor total students and faculty, active course sections and users, shared weekly activity, and learning outcomes. Manage users, subjects, classrooms, and enrollments through paginated directories. The System Administration sidebar group contains local settings, academic terms, a non-enforced role matrix, metadata-only audit history, and CSV reports. Admin can create/download a browser-local backup; Reset Demo saves a snapshot before restoring seed data.
- Instructor: manage assigned classrooms, enrollment, modules, materials, announcements, activities, and exams; configure attempts, timers, and review; grade submissions and essays with feedback; read each class's official grade in the Gradebook.
- Student: browse enrolled classrooms and coursework, read instructor announcements, join with a code, submit an attachment filename with a comment, take exams, review attempts, and see grades. Resubmission and late work follow instructor settings.

## Experience goals

- Keep the existing Student dashboard unchanged. Apply its Poppins typography, soft green surfaces, and rounded cards to the Instructor and Admin workspaces, which share a responsive shell with a collapsible desktop sidebar, mobile navigation drawer, and role/user switching. Admin follows the dashboard reference pattern recorded in `.agents/skills/admin-dashboard-design/SKILL.md` for layout only; retain the LMS palette and TMCC identity.
- Keep each role's dashboard focused on its primary job: the existing Student experience, instructor submissions awaiting review, and admin setup and enrollment.
- Derive Admin activity and completion summaries from timestamped browser-local LMS records. Keep chart preview values dashboard-only and label them when the selected scope has no matching timestamps; keep the activity feed distinct from an audit log.
- Keep the role-specific task flows understandable from overview through completion, with the supplied ERD as the data relationship reference.

## Boundaries and acceptance

- The role workspaces are frontend-only React/Vite with fictional college data: no accounts, real uploads, or cross-device persistence.
- Subjects, instructors, and schedules belong to the school's ISMS. The LMS reads them through a separate ISMS API (`../isms-api`) and the LMS API (`../server`), never by connecting to the ISMS database. It is shown at `/isms-link`, and the Instructor workspace lists ISMS classes and class lists instead of creating classes (D-031); coursework and grades move to the LMS API in later phases.
- Student and Instructor data and submissions are stored by the LMS API (D-032). Admin keeps browser-local demo data; Admin Reset Demo restores its seed records after saving a separate local snapshot.
- Exams support multiple choice, true/false, essay, enumeration, and matching. Essays need instructor grading; remaining types use simple local automatic grading. Both exam-wide and per-question timers can be disabled or configured; retry and correct-answer visibility settings are configurable.
- The Gradebook shows the school's official grade: Term exam 30%, Quizzes 15%, Output 40%, Attendance 10%, Character 5%, passing at 75. The weights are the school's, not a setting, and the server works every grade out (D-109, D-110).
- Document Student, Instructor, and Admin journeys in matching role flow documents and standalone SVG charts.
- Validate with lint/build and visual role journeys at desktop and mobile widths. Browser-local data and client-side policies are not suitable for real classroom use.
