# Admin dashboard: TOR alignment and implementation plan

> **Status (2026-12-14): implemented on `feature/admin-dashboard` (D-105).** Differences from the plan
> below: the handler has one `terms` action (school years and semesters together) instead of two, the
> gateway routes reuse the existing scopes (no new scope or `appsettings` change), and the LMS API
> falls back to its synced copy when a gateway route is missing. The current behaviour is described in
> `ADMIN_USER_FLOW.md` and `SYSTEM_ADMINISTRATION.md`; this file is kept as the record of the review.

Written 2026-12-14 from a read of `client/src/features/admin`, `server/src/Lms.Api`, the centralized
gateway (`Isms.Api (centralized)`) and the TMCC `APIHandler.aspx.vb`. Nothing here is built yet.

## 1. Where Admin stands today

Every Admin screen reads and writes one browser `localStorage` record (`tmcc-lms-roles-v1`,
`features/admin/data/storage.js`). The people, subjects and classrooms in it are generated from
`src/data.js` (`features/admin/data/lmsData.js:7`). Admin makes no call to the LMS API.

Three consequences:

- **The numbers are fictional.** Totals count the seed users, not ISMS students or employees.
- **Admin no longer sees Student or Instructor work.** Those workspaces moved to the LMS API (D-032),
  so the `activities`, `activitySubmissions`, `examSubmissions` and `announcements` arrays Admin reads
  stay empty. The activity charts fall back to hard-coded sample bars
  (`OverviewPage.tsx:137,148,152`, `WeeklyBars.tsx:13`).
- **Admin has no sign-in.** `AppRouter.tsx:56` opens `/admin` for anyone. The LMS API has no admin
  role (`Identity/CurrentUser.cs`), and an ISMS super admin (userType 1) is refused at sign-in with
  `no_lms_account` (`Identity/AuthEndpoints.cs:127`).

## 2. TOR checklist

"Screen" is whether the UI element exists. "Real data" is whether it shows data from ISMS or the LMS database.

### Dashboard

| TOR element | Screen | Real data | What is there now |
|---|---|---|---|
| Total Students | Yes | No | `OverviewPage.tsx:128`, counts seed users with role `student` |
| Total Faculty | Yes | No | `OverviewPage.tsx:129`, counts seed users with role `instructor` |
| Active Courses | Yes | No | `OverviewPage.tsx:130`. Counts every active classroom and ignores the term filter (`adminDashboardData.js:169`) |
| Active Users | Yes | No | `OverviewPage.tsx:131`. It is the number of accounts flagged active, not people who used the LMS |
| Course Activity | Yes | No | Weekly bars from `createdAt` on local records. Sample bars until an admin creates something |
| Student Activity | Yes | No | Same. Submissions never reach this store, so it is always the sample |
| Learning Analytics | **No** | No | `buildAdminDashboard` computes `analytics` (`adminDashboardData.js:188`) but no component renders it. `docs/ADMIN_USER_FLOW.md:10` says it is on Overview; it is not |
| System Activity | Yes | No | Weekly bars and latest three events, from local records |
| Integration Status | **No** | Partly | Not in Admin. A standalone `/isms-link` page shows `GET /api/isms/status`, reachable by URL only |

### System Administration module

| TOR element | Screen | Real data | What is there now |
|---|---|---|---|
| System Configuration | Yes, labelled "Settings" | No | Institution name, timezone, current term, alert toggles, browser backup. The scheduled backup card is display only |
| Academic Term Configuration | Yes | No | Local terms with add, edit, make current, archive. ISMS is the real owner of school years and semesters |
| User Management | Yes | No | Search, filter, add, activate, deactivate. No edit. Fictional people |
| Role Management | Yes | No | Permission matrix saved locally. It enforces nothing |
| Course Management | Yes | No | Subjects and Classrooms tabs plus Enrollments, all local |
| Audit Logs | Yes | No | Only this browser's Admin actions. The LMS API already writes a real `audit_log` table, but nothing reads it |
| System Reports | Yes | No | Seven CSV exports built from the local record |

**Result:** 14 of the 16 elements have a screen, 2 are missing (Learning Analytics, Integration Status),
and none of the 16 shows real data.

## 3. What each element should read from

The chain is: React client → LMS API (`server`) → gateway (`Isms.Api (centralized)`) → TMCC
`APIHandler.aspx.vb` → ISMS MySQL. The browser only ever talks to the LMS API.

| Element | Owner | Source |
|---|---|---|
| Total Students, Total Faculty | ISMS | New `APIHandler` action (counts). Nothing in the gateway lists or counts people today |
| Active Courses | ISMS | Count of current-term classes. Gateway `classes` has no total today |
| Active Users | LMS | Sign-ins. `sessions` rows are deleted when they expire (`SessionStore.PruneAsync`), so history needs a new table |
| Course Activity | LMS | `materials`, `announcements`, `coursework`, `meetings` timestamps |
| Student Activity | LMS | `submissions.submitted_at`, attempts started, `meeting_attendance`, `comments` |
| Learning Analytics | LMS | `submissions`, `grades`, `gradebook_settings`, `attendance_*`, class lists |
| System Activity | LMS | `audit_log` (written today for content, files, grading, coursework) |
| Integration Status | LMS | `GET /api/isms/status`, `GET /api/lms/status`, plus gateway `GET /api/health` |
| System Configuration | LMS | New `system_settings` table |
| Academic Terms | ISMS | New `APIHandler` actions. Gateway exposes only the current term |
| User Management | ISMS, plus LMS last-seen | New `APIHandler` list actions |
| Role Management | LMS | New `role_permissions` table; roles themselves come from ISMS `userType` |
| Course Management | ISMS, plus LMS content counts | Existing class data, admin-wide |
| Audit Logs | LMS | `audit_log` |
| System Reports | Both | Server-built CSV from the sources above |

## 4. Decisions to confirm before building

Each has a recommended default; the plan below assumes it.

1. **Who is an admin.** Recommended: ISMS `userType` 1 (super admin) maps to the LMS `admin` role
   through a new `Lms:Auth:AdminUserTypes` setting, optionally narrowed by a list of user ids.
2. **Who counts as faculty.** Recommended headline: employees teaching at least one class this term.
   Supporting line: all active employees. (ISMS has no faculty flag; `employees_tbl` holds registrars
   and other staff too.)
3. **What "active users" means.** Recommended headline: distinct people who signed in during the last
   30 days. Supporting line: signed in now.
4. **ISMS-owned records are read-only in the LMS.** Recommended: Admin lists users, subjects, classes,
   enrollments and terms but does not create or edit them. Those stay in TMCC (`UsersManagement`,
   `SchoolYear`, `Semesters`, `Schedules`). The current "Add person", "Create subject", "Create
   classroom" and "Enroll student" actions would be removed.
5. **Term dates.** `schoolyear_tbl` and `semester_tbl` hold no start or end dates. Recommended: the LMS
   stores optional dates per term for its own date ranges; the term list itself stays ISMS-owned.

## 5. Implementation plan

### Phase 0: Admin sign-in (prerequisite for every admin endpoint)

LMS API (`server/src/Lms.Api`):

- `Identity/CurrentUser.cs`: add `Admin = "admin"`.
- `Identity/AuthOptions.cs`: add `AdminUserTypes` (default `[1]`); `RoleOf` returns `admin` for them.
- `Identity/UserIdentity.cs`: add `RequireAdmin()` (401 with no user, 403 for any other role).
- `Identity/DemoIdentity.cs`: accept `X-Demo-Role: admin` (Development, Demo and Testing only).
- Write `auth` rows to `audit_log` for sign-in and sign-out (metadata only).

Client:

- `shared/session/account.ts`: `AccountRole` gains `admin`.
- `app/router/AppRouter.tsx`: `/admin` goes through `signedInAs` and `AccountGate` like the other workspaces.
- `AdminApp.tsx`: `ProfileSummary` and `ADMIN_ACTOR` use the signed-in account, not "Taylor Morgan".

This builds on the sign-in work on `feature/gateway-sign-in`, which is still uncommitted in `server`.

### Phase 1: New `APIHandler` actions (TMCC) and their gateway routes

All are GET, read-only, parameterised through `clsMaster.dynamicQuery`, and follow the existing
pattern in `APIHandler.aspx.vb` (`IsGet`, `ReadOptionalId`, `ReadPaging`, `Text`/`ToInt`, camelCase
anonymous objects).

| `action` | Gateway route | Scope | Reads | Returns |
|---|---|---|---|---|
| `summary` (new) | `GET /api/summary?syId&semesterId` | `summary.read` (new) | `students_tbl`, `employees_tbl`, `enrollments_tbl`, `schedules_tbl`, `scheduleitems_tbl` | `schoolYearId`, `semesterId`, `students {active, inactive, enrolledThisTerm}`, `employees {active, inactive, teachingThisTerm}`, `classes {active}` |
| `students` (new) | `GET /api/students?search&status&page&pageSize` | `students.read` | `students_tbl` | Paged list with `total`; same fields as the existing single `student` |
| `employees` (new) | `GET /api/employees?search&status&departmentId&teaching&page&pageSize` | `employees.read` | `employees_tbl` left join `department_tbl` | Paged list with `total`; same fields as the existing single `employee`, plus `teachingThisTerm` |
| `school-years` (new) | `GET /api/terms/school-years` | `terms.read` | `schoolyear_tbl` | `id`, `syFrom`, `syTo`, `isCurrent` (Standing = 1), `status` |
| `semesters` (new) | `GET /api/terms/semesters` | `terms.read` | `semester_tbl` | `id`, `name`, `isCurrent` (StandingID = 1), `status` |
| `subjects` (new) | `GET /api/subjects?status&page&pageSize` | `subjects.read` (new) | `subjects_tbl` | `id`, `code`, `name`, `units`, `status`, `total` |
| `classes` (extend) | `GET /api/classes` | `classes.read` | same query | Add `total` (count of distinct `RefID` + `SubjectID` keys) |

Counting rules for `summary`, matching how TMCC itself counts:

- Active students: `students_tbl.Status = 1`.
- Enrolled this term: distinct `enrollments_tbl.StudentID` where `Status = 1`, `StudentStatus = 1`,
  `SYID = @syId` and, when given, `SemesterID = @semesterId` (the same filter `class-roster` uses).
- Active employees: `employees_tbl.Status = 1`.
- Teaching this term: distinct `scheduleitems_tbl.InstructorID` on `schedules_tbl` rows with
  `Status = 1` for the term.
- Active classes: the `classes` key query, counted.
- With no `syId`, use `ResolveTerm` as `classes` does; return `no_current_term` when there is none.

For each action, five edits (the gateway has no test project, so add requests to `Isms.Api.http`):

1. `tmcc (official)/APIHandler.aspx.vb`: a `Case` in the `Select` at line 22 and a `Get…` function.
2. `Isms.Api/Infra.cs`: a constant in `IsmsEndpoints` and in `IsmsEndpoints.All` (the allowlist).
3. `Isms.Api/Services/SchoolDataService.cs` and `Models/SchoolDataModels.cs`: a method and a record.
4. `Isms.Api/Security/ApiKeyAuthenticationHandler.cs`: any new scope in `Scopes` and `Scopes.All`, then
   in `Clients:LMS:Scopes` in both `appsettings.json` and `appsettings.Development.json`.
5. A controller action with `[Authorize(Policy = Scopes.X)]`. The gateway's fallback policy only
   requires a valid key, so an action without this attribute is open to every client.

Not in this phase: an `accounts` action (ISMS login accounts and their status). The login query runs
through the `sp_details` stored procedure (`LogIn` mode), whose definition is not in the repository,
so which tables hold student and guardian accounts has to be read from the database first.

### Phase 2: LMS API reads the new gateway routes

- `Isms/IIsmsClient.cs`: add `GetSummaryAsync`, `GetStudentsAsync`, `GetEmployeesAsync`; point
  `GetSchoolYearsAsync`, `GetSemestersAsync` and `GetSubjectsAsync` at the real lists in gateway mode
  (today `GatewayIsmsClient` derives them from the current term and its classes).
- Implement in `Isms/Gateway/GatewayIsmsClient.cs` and `GatewayModels.cs`.
- Keep the other two ISMS sources working: `Isms/IsmsClient.cs` (`v1`; add matching `/v1` endpoints
  and columns to `isms-api`, whose `Student` and `Enrollment` entities map only ids and names today)
  and `Demo/DemoMode.cs` `DemoIsmsClient` (counts from the demo seed).
- Serve through `IIsmsCatalog` so the dashboard reads the cached copy (`Isms:CacheTtlSeconds`, 300 s)
  and stays inside the gateway's 300 requests per minute. Responses carry `syncedAt` and `isStale`.

### Phase 3: LMS database additions (one EF migration)

| Table | Purpose |
|---|---|
| `user_activity` (`user_id`, `role`, `name`, `first_seen_at`, `last_seen_at`, `last_sign_in_at`, `sign_in_count`) | Active Users and "last seen" in User Management. Upserted at sign-in and in `SessionStore.TouchAsync` |
| `sync_runs` (`started_at`, `finished_at`, `term_name`, `classes`, `active_classes`, `students`, `error`) | Integration Status history. `SyncState.Last` is in memory and lost on restart |
| `system_settings` (`key`, `value`, audit columns) | System Configuration |
| `role_permissions` (`role`, `module`, `action`, `allowed`) | Role Management |
| `term_dates` (`school_year_id`, `semester_id`, `starts_on`, `ends_on`) | Optional LMS-side dates (decision 5) |
| `audit_log` indexes on (`category`, `created_at`) and (`actor_role`, `created_at`) | Audit filters and weekly counts |

### Phase 4: LMS API admin endpoints

New folder `server/src/Lms.Api/Admin/` (`AdminEndpoints.cs`, `AdminModels.cs`, query classes),
mapped as `app.MapGroup("/api/admin").RequireAdmin()` and registered in `Program.cs`. Separate
endpoints per panel, so an ISMS outage leaves the LMS-owned panels working.

| Endpoint | TOR element | Reads |
|---|---|---|
| `GET /api/admin/summary` | Total Students, Total Faculty, Active Courses, Active Users | ISMS `summary` (cached) + `user_activity` + `sessions` |
| `GET /api/admin/activity/courses?range` | Course Activity | Weekly counts of materials, announcements, coursework published, meetings held; latest events |
| `GET /api/admin/activity/students?range` | Student Activity | Weekly counts of hand-ins, attempts started, meeting joins, comments; distinct students active |
| `GET /api/admin/analytics?syId&semesterId` | Learning Analytics | Completion rate, on-time rate, average score, pass rate against `passing_score`, missing work, attendance rate, with a per-class table |
| `GET /api/admin/activity/system?range` | System Activity | `audit_log` weekly counts by category; latest events |
| `GET /api/admin/integrations` | Integration Status | ISMS probe, gateway health, database and pending migrations, last and next sync, file scanner, meeting server |
| `GET`, `PUT /api/admin/settings` | System Configuration | `system_settings`, plus read-only server facts (sign-in mode, ISMS mode, sync interval) |
| `GET /api/admin/terms`, `PUT /api/admin/terms/{sy}/{sem}/dates` | Academic Term Configuration | ISMS lists + `term_dates` |
| `GET /api/admin/users?role&status&search&page`, `GET /api/admin/users/{id}` | User Management | ISMS `students` / `employees` + `user_activity` |
| `GET`, `PUT /api/admin/roles` | Role Management | `role_permissions` |
| `GET /api/admin/subjects`, `GET /api/admin/classes?…`, `GET /api/admin/classes/{id}` | Course Management | `isms_classes`, `isms_class_students`, ISMS subjects, LMS content counts |
| `GET /api/admin/audit?category&role&actor&from&to&page` | Audit Logs | `audit_log`, names resolved from `user_activity` |
| `GET /api/admin/reports/{type}.csv` | System Reports | users, courses, rosters, activity, terms, roles, audit |

Rules carried over from the current Admin: audit rows stay metadata-only; analytics are aggregates;
each report download and each settings, role or term-date change writes an `admin` audit row.
Tests follow `tests/Lms.Api.Tests` (`LmsApiFactory`, `StubIsmsHandler`, demo headers with role `admin`),
including 401 and 403 for every route.

### Phase 5: Client

- New `features/admin/api/` modules and TanStack Query hooks, in the shape of `features/isms-link`
  (`getJson`, query keys, `shouldRetryApiRead`, `QueryError` for failures, skeletons while loading).
- `OverviewPage`: totals from `/summary`; the three activity panels from their endpoints; add a
  **Learning analytics** panel and an **Integration status** panel (reuse `isms-link/components/StatusPanel`).
  Remove the hard-coded sample bars; an empty range shows an empty state.
- Directory pages read their endpoints with server-side search, filters and paging. Create and edit
  controls for ISMS-owned records go (decision 4).
- Rename the "Settings" destination to "System configuration" so the navigation matches the TOR.
- Retire `features/admin/data/*` once every page has moved (`storage.js` `getStudentExtensions`
  has no remaining caller).
- Same-PR records: a `DECISIONS.md` entry (Admin is server-backed; AGENTS.md currently requires
  browser-local sources), `FLOW_PARITY.md`, `ADMIN_USER_FLOW.md`, `SYSTEM_ADMINISTRATION.md`,
  `AGENTS.md`, and a rewritten `e2e/admin-flow.spec.ts` (it encodes the local add, enroll and reset journeys).

### Suggested order

1. Phase 0, then `GET /api/admin/integrations` and its panel (uses endpoints that already exist).
2. Phase 1 `summary` end to end, through Phase 2, to `/api/admin/summary`: the four totals become real.
3. Activity, analytics and audit endpoints (LMS database only, no ISMS work).
4. Phase 1 list actions, then User Management, Course Management and Academic Terms.
5. Settings, roles, reports; then remove the local data layer and update docs and tests.

## 6. Risks

- `APIHandler.aspx.vb` is deployed with the TMCC site, and the gateway separately. A new LMS release
  must tolerate an older handler (`unknown_action` reaches the LMS as 502).
- Status columns in ISMS are stored as numbers, `TINYINT(1)` or numeric text depending on the table
  (`APIHandler.aspx.vb`, `ToInt`). Check each column before writing the count queries.
- The local e2e suite already fails 26 to 39 tests on a clean `main`; compare against that baseline.
