# System Administration module

## Purpose

Give the Admin role the system administration pages the terms of reference list, on real data (D-105): System configuration, Academic term configuration, User management, Role management, Course management, Audit logs and System reports. Each reads the LMS API under `/api/admin`, which only an admin can call.

## Navigation

Overview first, then plain section labels with every destination one click away (D-038):

- Courses: Course management (tabs: Classes, Subjects).
- People and access: User management (tabs: Students, Staff, Signed in to the LMS), Role management.
- Oversight: Audit logs, System reports.
- System: Academic terms, System configuration.

## Pages and their data

| Page | Shows | Source | Can change |
| --- | --- | --- | --- |
| System configuration | School name, support email, sign-in notice; the server's own settings for reference | LMS database (`system_settings`); server configuration | The three school details. Saved through the API, validated there, audited |
| Academic terms | Current term, school years, semesters, LMS classes in each | ISMS (`terms`) | Nothing: terms are opened and closed in ISMS |
| User management | Students and staff with number, email, status; who signed in to the LMS and when | ISMS (`students`, `employees`); LMS `user_activity` | Nothing: people and accounts are managed in ISMS |
| Role management | Admin, Instructor, Student: ISMS account types, what each can and cannot do, how many have signed in | LMS API configuration (`Lms:Auth`) and `user_activity` | Nothing: a role follows the ISMS account type |
| Course management | Classes with instructor, class-list size, modules, materials, coursework, last activity; class list; subjects | LMS copy of ISMS classes; ISMS (`subjects`) | Nothing: subjects, sections and enrollment are ISMS records |
| Audit logs | Who, role, category, action, record, time, short summary; search, category, role and date filters | LMS `audit_log` | Nothing. Export as CSV |
| System reports | Class activity, Learning summary, LMS accounts, Audit log as CSV | Written by the API from current records | Nothing. Each download is audited |

## Rules

- No sample, mock or filler data. A figure the LMS cannot know is shown as a dash; an empty period or list says so in words.
- When the ISMS gateway cannot answer, the API falls back to what the LMS has synced and the page says the list is not the whole school.
- Directories follow one pattern: search and labelled filters together above the records, a table that scrolls sideways on phones, and pagination that always shows.
- Audit records are metadata only: never answers, submission text, comments, feedback, or setting values. Timestamps and actors are never invented; an actor with no name on record is shown by id.
- Roles are enforced by the LMS API, not by this page: `/api/admin` answers 403 to instructors and students, and class pages answer 403 to an admin.

## Limits

The LMS does not write to ISMS, so creating or editing people, subjects, sections, enrollments and terms stays in ISMS. There are no backups, scheduled jobs, or a permission matrix in the LMS.
