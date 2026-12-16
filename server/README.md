# LMS API

ASP.NET Core (.NET 10) backend for the LMS. It pulls subjects, instructors, class schedules and
class rosters from the school's ISMS and gives them to the React client, and it has its own MySQL
database, `lmsdb`, for everything the LMS owns (Phase 2, in progress).

The LMS does not create subjects or classes. ISMS owns them. The LMS reaches ISMS **only through
the ISMS API over HTTP**, using a client id and API key. It never connects to the ISMS database.

```
React client ──/api/*──▶ LMS API (this) ──X-Client-Id / X-Api-Key──▶ ISMS API ──▶ ISMS
                         │  in-memory cache (TTL, stale-serve)
                         └─▶ lmsdb (MySQL): ISMS reference copy + LMS-owned tables
```

## Layout

| Path | What |
|---|---|
| `Lms.slnx` | Solution: the web project and its tests |
| `src/Lms.Api/` | The web project (minimal APIs) |
| `src/Lms.Api/Isms/` | `IIsmsClient` (typed `HttpClient`: paging, timeout, retry), `IIsmsCatalog` + in-memory cache, options |
| `src/Lms.Api/Classes/` | Mapping ISMS schedules to LMS classes, `ClassId` |
| `src/Lms.Api/Endpoints/` | HTTP endpoints, ISMS error → problem-details mapping |
| `src/Lms.Api/Data/` | `LmsDbContext`, the entities, and EF migrations (`Data/Migrations`) |
| `src/Lms.Api/Sync/` | `IsmsReferenceSync` (ISMS classes and class lists into `lmsdb`) and its background worker |
| `tests/Lms.Api.Tests/` | xUnit + `WebApplicationFactory`, with ISMS replaced by a stub `HttpMessageHandler` |

## Configure ISMS credentials

The API key must **never** go in a committed file. Use user-secrets locally, environment variables elsewhere:

```bash
cd server/src/Lms.Api
dotnet user-secrets set Isms:ClientId "<client id issued by ISMS>"
dotnet user-secrets set Isms:ApiKey   "<api key issued by ISMS>"
```

Environment-variable form: `Isms__ClientId`, `Isms__ApiKey`, `Isms__BaseUrl`.

If `Isms:BaseUrl`, `Isms:ClientId` or `Isms:ApiKey` is missing, the app refuses to start and says which one.

### Which ISMS API: `v1` or `gateway`

`Isms:Api` picks the API the LMS reads from. Both sit behind the same `IIsmsClient`, so the
catalog, the sync and the endpoints are the same either way.

| `Isms:Api` | Talks to | Needs |
|---|---|---|
| `v1` (default) | The stand-in ISMS API in `../isms-api` (`/v1/...`), for local development and the tests | `Isms:BaseUrl`, `Isms:ClientId`, `Isms:ApiKey` |
| `gateway` | The school's centralized gateway (`/api/terms/current`, `/api/classes`, `/api/classes/{scheduleRefId}/subjects/{subjectId}/roster`) | `Isms:BaseUrl` (the gateway's root URL), `Isms:ApiKey` (the LMS's gateway key). No client id |

To read from the gateway locally:

```bash
cd server/src/Lms.Api
dotnet user-secrets set Isms:Api     "gateway"
dotnet user-secrets set Isms:BaseUrl "<gateway root URL>"
dotnet user-secrets set Isms:ApiKey  "<the LMS's gateway key>"
```

On a server, set `Isms__Api`, `Isms__BaseUrl` and `Isms__ApiKey` as environment variables. The
gateway has no CORS on purpose: only this server calls it, never the browser. `gateway.http` has
requests for checking the gateway and the LMS side by side.

How the gateway's data is mapped (`Isms/Gateway/GatewayIsmsClient.cs`):

- The current term is the gateway's open school year and semester. With no open semester, the
  LMS treats no term as current and lists the open school year's classes.
- A gateway class (schedule + subject) with several instructors becomes one LMS class per
  instructor, each with that instructor's meetings. A class with no instructor yet is left out.
- A "TBA" meeting has empty times and room 0.
- Class lists are per schedule + subject (so irregular students are right), one request per class.
- `/api/subjects` and `/api/instructors` are read off the current classes; an instructor has an
  id and a full name (in `lastName`) only.
- Requests are spaced at `Isms:MaxRequestsPerMinute` and, after a 429, held for a minute. Held
  requests fail as rate limited without being sent, so read endpoints fall back to their cached copy.

| Setting | Default | Notes |
|---|---|---|
| `Isms:BaseUrl` | `http://localhost:5100` in Development, otherwise empty (required) | |
| `Isms:Api` | `v1` | `v1` or `gateway`; see above |
| `Isms:ClientId` / `Isms:ApiKey` | none (required; the gateway needs no client id) | user-secrets or environment variables only |
| `Isms:MaxRequestsPerMinute` | 240 | gateway only; the gateway allows this client 300 per minute |
| `Isms:TimeoutSeconds` | 10 | per attempt |
| `Isms:MaxRetries` | 2 | network errors, timeouts, 408/502/503/504. Never 401/403/429 |
| `Isms:PageSize` | 200 | ISMS max is 200. Every page is followed |
| `Isms:CacheTtlSeconds` | 300 | how long a cached ISMS read counts as fresh |
| `Isms:MaxStaleSeconds` | 86400 | how long past the TTL a cached copy may still be served while ISMS is down. 0 turns this off |
| `Cors:AllowedOrigins` | `[]`; `["http://localhost:5173"]` in Development | there is no allow-any-origin option |

## Database (lmsdb)

`lmsdb` runs on the development MySQL in Docker (port 3307), next to the stand-in ISMS database.
Its user, `lms_api_rw`, has rights on `lmsdb` only, so the LMS still cannot read ISMS tables.
See `../isms-api/db/README.md` to create it.

```bash
cd server/src/Lms.Api
dotnet user-secrets set ConnectionStrings:LmsDb "Server=127.0.0.1;Port=3307;Database=lmsdb;User=lms_api_rw;Password=dev_only_lms_change_me;"
cd ../..
dotnet tool restore
dotnet ef database update --project src/Lms.Api          # apply migrations
dotnet ef migrations add <Name> --project src/Lms.Api --output-dir Data/Migrations   # after a model change
```

For a host where `dotnet ef` cannot reach the database, write the SQL by hand from the migration: `dotnet ef migrations script --idempotent` with this MySQL provider emits `IF NOT EXISTS … BEGIN … END` blocks, which MySQL rejects outside a stored procedure. Use `CREATE TABLE IF NOT EXISTS` with the indexes inside it, an `information_schema.statistics` check for an index on an existing table, and `INSERT IGNORE` into `__EFMigrationsHistory`.

The initial migration sets `utf8mb4_bin` before creating tables so base64url class IDs and their foreign keys compare case-sensitively. This migration is intended for a fresh LMS schema; do not reapply or edit migration history on an existing database.

The API refuses to start without `ConnectionStrings:LmsDb`. A test fails when the model changes
without a migration.

| Group | Tables |
|---|---|
| ISMS reference (written only by the sync) | `isms_classes`, `isms_class_students` |
| LMS-owned | `modules` (optional parent for submodules), `materials`, `announcements`, `questionnaires`, `questions`, `question_options`, `question_expected_answers`, `coursework`, `submissions`, `submission_answers`, `stored_files`, `submission_files`, `grades`, `grade_rubric_scores`, `coursework_exceptions`, `rubrics`, `rubric_criteria`, `rubric_levels`, `saved_comments`, `gradebook_settings`, `attendance_months`, `attendance_entries`, `character_scores`, `meetings`, `meeting_attendance`, `meeting_chat_messages`, `audit_log` |

Every LMS-owned row records `created_at`, `created_by`, `updated_at` and `updated_by`. ISMS people
are stored by their ISMS reference ids, never as LMS accounts.

**ISMS sync.** At startup and every `Lms:Sync:IntervalMinutes` (default 15) the API copies the
current term's ISMS classes and their class lists into `lmsdb`. Rows are never deleted: a class or
student ISMS stops listing is marked inactive and the LMS content for it is kept. An empty answer
from ISMS preserves existing classes or roster memberships. Stale cache fallbacks are rejected by the sync (read endpoints may still serve them). All required data is fetched before writes, and database updates commit in one transaction; a failed sync keeps the previous copy. Set `Lms:Sync:Enabled` to `false`
to turn it off. Each run asks ISMS for every class list, one at a time; at real-school scale this
needs to respect the ISMS API's rate limit (120 requests per minute by default). With the gateway
the LMS paces itself (`Isms:MaxRequestsPerMinute`), so a run takes about a quarter of a second per
class. A class list the gateway answers 404 for is skipped and its previous copy kept (with `v1` it still fails the whole sync).

## Run

```bash
cd server
dotnet run --project src/Lms.Api      # http://localhost:5200, OpenAPI at /openapi/v1.json (Development)
dotnet build Lms.slnx
dotnet test Lms.slnx
```

Run the ISMS API on `http://localhost:5100` first. Then `GET /api/isms/status` tells you
whether the LMS can reach it and whether ISMS accepts the credentials, and `GET /api/lms/status`
reports the database and the last sync. `server.http` has example requests.

HTTPS redirection and HSTS are on outside Development only.

## Endpoints

All responses are camelCase JSON. Errors are RFC 7807 problem details (`application/problem+json`)
with a `code` field. Every list endpoint returns `{ "items": [...], "source": "isms", "syncedAt": "<ISO-8601>" }`.
`syncedAt` is when the LMS fetched that data from ISMS.

| Method | Path | Returns |
|---|---|---|
| GET | `/api/classes?instructorId=&schoolYearId=&semesterId=&term=current` | classes: `id, scheduleId, subjectId, subjectCode, subjectName, sectionId, sectionName, instructorId, instructorName, schoolYearId, semesterId, meetings[{day,timeFrom,timeTo,roomId,modality}]` |
| GET | `/api/classes/{id}/students` | `studentId, enrollmentId, firstName, middleName, lastName` |
| GET | `/api/lms/status` | `database { reachable, pendingMigrations }`, `sync { at, termName, classes, activeClasses, students, error }` (null before the first sync), `checkedAt` |
| GET | `/api/subjects` | ISMS subjects: `id, code, name, units, status` |
| GET | `/api/instructors` | ISMS instructors: `id, employeeNo, firstName, middleName, lastName, suffix, honorific, departmentId, status` |
| GET | `/api/isms/status` | `{ reachable, authorized, checkedAt, detail }`. Always 200. Never contains the key or base URL |

A **class** is one section + subject + instructor offering. ISMS schedule rows with the same
`scheduleId + subjectId + instructorId` are merged into one class, and their meetings are
de-duplicated. The class `id` is the base64url form of those three values. It is stable, safe to
put in a URL, and decodes back to the ISMS schedule without a lookup table. Any id the LMS did
not issue returns 404.

`term=current` limits classes to the school year and semester that ISMS flags as current, and
adds a `term` object (`schoolYearId, schoolYearName, semesterId, semesterName`) to the response.
When ISMS flags no current term, nothing is filtered and `term` is `null`.

There is **no POST/PUT/PATCH/DELETE** for classes or subjects, because ISMS owns them.

### Errors

| Situation | LMS answers |
|---|---|
| ISMS answers 401 (bad client id/key) | **502** `isms_unauthorized`. The LMS server is misconfigured; the browser user did nothing wrong |
| ISMS answers 403 (client lacks permission) | **502** `isms_forbidden` |
| ISMS unreachable, timing out or 5xx, with no usable cached copy | **503** `isms_unavailable` + `Retry-After` |
| ISMS answers 429, with no usable cached copy | **503** `isms_rate_limited` + `Retry-After` |
| ISMS unreachable or 429, and a cached copy is younger than TTL + MaxStale | **200** with the cached data; `syncedAt` shows its age |
| ISMS answers 404 (for example, an unknown schedule) | **404** `isms_not_found` |
| ISMS sends a body the LMS cannot parse | **502** `isms_bad_response` |

A 401 or 403 from ISMS is never hidden behind stale data, so a credentials problem shows up straight away.

## Class content (Phase 2, step 2)

Modules, materials and announcements are stored in `lmsdb`. ISMS classes are never created or
edited here; the content hangs off the synced classes.

**Who is asking (demo only).** Sign-in arrives in Phase 4. Until then the client sends the person
it is "viewing as" in `X-Demo-User-Id` (an ISMS reference id, such as `EMP-0003` or `STU-0011`)
and `X-Demo-Role` (`instructor` or `student`). Anyone can send any value, so this is **not
authentication**. It is on only when `Lms:DemoIdentity:Enabled` is `true`, which
`appsettings.Development.json` sets; everywhere else these routes answer 401. The server still
enforces every rule below against that identity, so real sign-in only changes where the identity
comes from.

| Who | Can |
|---|---|
| The class's instructor (ISMS) | Read everything, including archived items; create and change content while ISMS still offers the class (409 after that) |
| A student on the class's active ISMS class list | Read modules, active materials and active announcements; 403 on any change |
| Anyone else | 404, as if the class did not exist |

| Method | Route | Notes |
|---|---|---|
| GET | `/api/me/classes` | `{ role, items }`: the caller's active classes, with `termName` and `meetings` |
| GET | `/api/me/school-announcements` | `{ available, items, asOf, isStale }`: the school's announcements from ISMS for the caller's side (students, or personnel) and branch, newest first (D-107). The caller cannot choose either. `available` is false without the gateway. 502/503 when ISMS fails and there is no earlier copy |
| GET | `/api/me/birthdays` | Instructors only (403 for students): `{ available, weekStart, weekEnd, items[{ name, position, department, date }], asOf, isStale }`, this week's employee birthdays in the caller's branch. Never the year of birth |
| GET | `/api/classes/{classId}/modules` | Ordered by `sortOrder`. `parentModuleId` marks a submodule |
| POST | `/api/classes/{classId}/modules` | `{ title, parentModuleId?, sortOrder? }`. Two levels at most; `sortOrder` defaults to the next number |
| PATCH | `/api/classes/{classId}/modules/{id}` | `{ title?, sortOrder? }` |
| GET | `/api/classes/{classId}/materials?moduleId=&page=&pageSize=` | Paged `{ items, page, pageSize, total }` |
| POST | `/api/classes/{classId}/materials` | `{ moduleId, title, kind, description?, videoUrl?, fileName?, fileType?, fileSize? }`. `kind` is one of the seven types on the Instructor form. `videoUrl` is a link to one YouTube video, stored as `https://www.youtube.com/watch?v=<id>` (D-101); any other link is a 400 on `videoUrl`. No file: `fileName` and the rest are text only, as before uploads. To send the file, use `…/materials/upload` |
| POST | `/api/classes/{classId}/materials/upload` | Multipart: `moduleId`, `title`, `kind`, `description?`, `videoUrl?`, then `file`. The material and its file are saved together or not at all ([material files](#class-material-files-d-067)). 201 with the material |
| PUT | `/api/classes/{classId}/materials/{id}/file` | Multipart `file`: adds a file to the material or replaces its file. 409 when another change to its file got there first |
| DELETE | `/api/classes/{classId}/materials/{id}/file` | Takes the file off; the material stays |
| GET | `/api/classes/{classId}/materials/{id}/file` | The file, as a download. Instructor of the class, or a student on its class list while the material is active; anyone else 404 |
| GET | `/api/classes/{classId}/materials/{id}/preview` | The PDF copy of a Word, PowerPoint or Excel file, when `file.preview` is `ready`; 404 otherwise |
| POST | `/api/classes/{classId}/materials/{id}/file/preview` | **Make preview** (D-078): makes the missing PDF copy of an Office file, as an upload does, and returns the material (`file.preview` `ready` or `failed`). 409 when the file needs none, already has one, is being made by another request, the server has no converter, or the file was replaced meanwhile |
| GET | `/api/materials/previews` | `{ enabled }`: whether this server can make previews, so the Instructor page offers Make preview only then |
| PATCH | `/api/classes/{classId}/materials/{id}` | `{ title?, kind?, description?, videoUrl?, status?, moduleId? }`, where `videoUrl` sets the YouTube video and an empty one removes it (D-101), status is `active` or `archived`; `moduleId` moves it to another module or submodule of the same class |
| DELETE | `/api/classes/{classId}/materials/{id}` | 204. Its file and preview are deleted too. 409 when a change to its file got there first |
| GET | `/api/classes/{classId}/announcements?page=&pageSize=` | Newest first, paged; `postedBy` is the instructor's ISMS id |
| POST | `/api/classes/{classId}/announcements` | `{ title (≤120), message (≤1,200) }` |
| PATCH | `/api/classes/{classId}/announcements/{id}` | `{ status }`: archive or restore |
| POST | `/api/announcements` | `{ classIds (1–20), title, message }`: one copy in each of the instructor's classes, all or none (D-078). Another instructor's class is 404; a class ISMS no longer offers is 409 with `classIds` and nothing is posted |

Validation errors are 400 with field errors. Every change writes an `audit_log` row (who, action,
what, id) in the same transaction, never the text itself. The ISMS sync gives every offered class
a `gradebook_settings` row, once (unused since D-110, kept for one release), and no module: a class has
none until its instructor makes one.
Earlier syncs added a starter module ("Unit 1 · Foundations") to every class; each sync now
removes one the system created that nobody has renamed or moved and that holds no submodule,
material or coursework. Demo mode still seeds that module, as the demo instructors' own content.

## Coursework (Phase 2, step 3)

**Questionnaires** are reusable question sets owned by one instructor; one questionnaire can back
exams in several sections. Only the owner sees one (others get 404, students 403). Once any
student has started an exam that uses it, its questions are locked (409) so recorded answers keep
pointing at the questions they answered.

| Question type | Send | Stored as |
|---|---|---|
| `multiple_choice` | `options: [{ text, isCorrect }]`, 2–10, exactly one correct | options |
| `true_false` | `correctAnswer: true/false` | options "True" and "False" |
| `essay` | prompt only (graded by the instructor) | — |
| `enumeration` | `expectedAnswers: [...]`, 1–20 | expected answers |
| `matching` | `pairs: [{ left, right }]`, 2–20 | option (left) + expected answer (right) with the same sort order |

Every question has `prompt`, `points` (more than 0, at most 1000) and an optional
`timeLimitSeconds` (0 means none).

| Method | Route | Notes |
|---|---|---|
| GET | `/api/questionnaires` | The caller's questionnaires with question count, total points, `locked`, and `usedBy` (each exam using it: `examId, examTitle, classId, subjectName, sectionName`; archived exams left out) |
| POST | `/api/questionnaires` | `{ title, subjectId? }`; `subjectId` must be a subject the caller teaches |
| POST | `/api/questionnaires/{id}/copy` | Owner only (others 404). A deep copy (questions, choices, accepted answers, pairs) titled "… (copy)", unlocked, owned by the caller, same subject |
| GET / PATCH | `/api/questionnaires/{id}` | Full view with correct answers (owner only) / `{ title }` |
| PUT | `/api/questionnaires/{id}/questions` | `{ questions: [...] }` replaces the whole list in one transaction; errors name the position, e.g. `questions[2].pairs` |
| GET | `/api/classes/{classId}/coursework?type=&page=&pageSize=` | Soonest due first. Students see published and closed work whose `availableFrom` has passed. Instructors also get `gradedCount` and `rosterCount` |
| GET | `/api/classes/{classId}/coursework/{id}` | Same visibility |
| POST | `/api/classes/{classId}/coursework` | `{ type (assignment or exam), moduleId, title, instructions?, maxPoints (assignments), dueAt?, availableFrom?, allowLate?, allowResubmission?, maxAttempts? (1–20), timeLimitMinutes? (0–600), questionnaireId (exams), gradingPeriod?, gradeComponent?, status? }` |
| PATCH | `/api/classes/{classId}/coursework/{id}` | Any of the fields above except `type`; `""` clears `gradingPeriod` or `gradeComponent`, which can change whatever the status. `status` is draft, published or archived. It cannot set or leave `closed` (400 pointing to the actions below) |
| POST | `/api/classes/{classId}/coursework/{id}/close` | Published work only. 409 with `ungraded: [{ studentId, name }]` until every student active on the class list is graded |
| POST | `/api/classes/{classId}/coursework/{id}/reopen` | Closed work back to published |

An exam is worth the total points of its questionnaire and cannot be published without
questions. An exam can use only the caller's own questionnaire, and only one for the class's
subject (or one with no subject). Several exams can share one questionnaire; each keeps its own
dates, attempts and time limit. Assignments cannot have a questionnaire. Students never receive `questionnaireId`,
questions or answers from these routes; they get questions when they start an attempt (step 4).

**Closing (D-036).** "Graded" means: assignment, the student's latest submission has a grade;
exam, at least one attempt is graded (an attempt whose essays still wait is not). Closed work
refuses hand-ins and starting, saving or submitting attempts (409); grades can still be corrected.
Close and reopen each write a metadata-only audit row.

## Submissions and grading (Phase 2, step 4)

Every rule is checked by the server: when work is available, due dates and late work, attempt
limits, the exam time limit, and scoring. Correct answers reach only the class's instructor.

**Exams (students).** `POST …/coursework/{id}/attempts` starts an attempt, or returns the open one
(so a reload resumes it). The response holds the questions without answers: choices for multiple
choice and true/false, how many items an enumeration expects, and for matching the left items with
the right-hand items in alphabetical order. Answers are saved with `PUT …/attempts/{attemptId}/answers`
and the attempt is handed in with `POST …/attempts/{attemptId}/submit` (answers may be sent with it).

| Rule | Behaviour |
|---|---|
| Attempts | `maxAttempts` (1 when not set); 409 once used |
| Due date | Starting or handing in after `dueAt` is refused unless `allowLate` |
| Time limit | Saving stops at start + `timeLimitMinutes` (or the due date, when late work is not allowed), plus 60 seconds' grace; a later submit records the saved answers only |
| Per-question time limits | Stored and sent to the client, but not enforced by the server yet |

**Scoring.** Multiple choice and true/false are all or nothing. Enumeration ignores case, spacing
and order and gives points in proportion to the expected answers given. Matching gives points in
proportion to correct pairs. Essays wait for the instructor. An exam with no essays is graded on
submit (`graded_by` = `auto`). Points are rounded to two decimals.

**Assignments (students).** A student works on a draft (text, a link, uploaded files), turns it in
for a receipt, and can take it back before the due date: see
[Assignment drafts and files](#assignment-drafts-and-files-d-055-d-058). The older
`POST …/coursework/{id}/submissions` with `{ text?, fileName? }` (a typed file name, no file) still
works. A second hand-in needs `allowResubmission`. `late` is true when handed in after the due date.
`GET …/coursework/{id}/my-submissions` lists the student's own work with score and feedback,
including their draft and any version they took back.

**Grading (the class's instructor, also after ISMS stops offering the class).**

| Method | Route | Notes |
|---|---|---|
| GET | `…/coursework/{id}/submissions` | Every attempt, plus `missing`: students on the class list who have handed nothing in |
| GET | `…/coursework/{id}/submissions/{submissionId}` | The attempt with the correct answers beside the student's |
| PUT | `…/coursework/{id}/submissions/{submissionId}/grade` | Assignments `{ points, feedback? }`. Exams `{ answerPoints: { questionId: points }, feedback? }`; every written essay needs points, and the score is the sum of all answers |
| PUT | `…/coursework/{id}/students/{studentId}/grade` | `{ points, feedback? }` for a student who handed in nothing: creates a "not handed in" record (graded, no work, `submittedAt` null, `notHandedIn: true`) or corrects it. 409 when the student handed in or has an attempt in progress |
| POST | `…/coursework/{id}/grade-missing` | `{ points, feedback? }` for every active student with no submission at all, in one transaction and one audit row; returns `{ graded }`. Never overwrites |
| GET | `/api/classes/{classId}/gradebook` | `{ students }`: each student's averages for assignments and for assessments (`graded`, `average`); a student sees only their own row. No weights, overall or passed since D-110, and no `PUT` |
| GET | `/api/classes/{classId}/report` | The class report (D-078), instructor only: `passingGrade` (75), `unplacedWork`, `summary` (`average`: the class's standing so far; `passRate`: the share of students at 75 or above; work handed in, attendance, at risk), `work` (per quiz, exam and assignment: average, median, highest, lowest, pass rate, a ten-band `spread`, and turned in, late, missing, to grade, excused, not due yet), `students` (`standing`, missing, attendance, `reasons`: `below_passing` (standing so far under 75), `missing_work` (2 or more), `low_attendance` (under 80%)), and `attendance` per month. Scores are the gradebook's (`GradebookEndpoints.CountedScoresAsync`), so the two agree. Nothing is stored |
| GET | `/api/me/class-reports` | Each of the instructor's current classes with its report summary, to compare sections |

The score that counts is from graded work only: the latest graded assignment submission or the
highest graded exam attempt, after any late penalty; excused work is left out
(`GradebookEndpoints.CountedScoresAsync`). A "not handed in" grade counts like any graded work, and
once a student has one they can no longer hand in or start an attempt for that coursework (409). A
class has no weights or passing score of its own (D-110): the grade is the school's, below.

**Standing so far (D-110).** The class report needs a number during the term, before any grade is
complete. A student's `standing` is the official weights over the parts that have a score, across
both periods, divided by the weights of those parts, to 1 decimal
(`OfficialGrades.StandingSoFar`). Work needs a component to count, not a grading period; work with
no score yet and excused work are left out. It is null until a quiz, an exam or an output has a
score. It is not a grade, and every label in the client says "so far". `unplacedWork` counts the
published or closed work with no period or no component, so the report can say what it left out.

**Official grade inputs (D-108).** The school's grade is Term exam 30%, Quizzes 15%, Output 40%,
Attendance 10% and Character 5%, for Midterm and for Finals; the Final Grade is the average of the
two. The LMS stores what it needs: `gradingPeriod` (`midterm`,
`finals`) and `gradeComponent` (`term_exam`, `quiz`, `output`) on coursework, a period on each
attendance record, character scores, and the school ID number (`studentNo`) the class list sync
brings. New work without a `gradeComponent` gets a suggested one: assignments are `output`, exams
follow their category. Students get null for both. Migration: `OfficialGradeInputs`; it adds the
columns and `character_scores`, suggests components for existing work, and widens the attendance
index. On MySQL the new index must exist before the old one is dropped, because the old one backs
the `class_id` foreign key (error 1553).

| Method | Route | Notes |
|---|---|---|
| GET | `/api/classes/{classId}/character` | Instructor only: every score (`studentId`, `gradingPeriod`, `score`) |
| PUT | `/api/classes/{classId}/character/{midterm or finals}` | `{ entries: [{ studentId, score }] }`: 0 to 100, at most 2 decimals; null removes a score, students left out keep theirs |

**Official grades (D-109).** `GET /api/classes/{classId}/official-grades` works the grade out from
those inputs, for the class's own instructor only (a student gets 403, another instructor 404; it
still answers after ISMS stops offering the class). Nothing is stored. The instructor's Gradebook
shows it (D-110). Every rule and number is in
`Submissions/OfficialGrades.cs`, which has no database access; `OfficialGradeEndpoints.InputsAsync`
reads what it needs. The plan and the questions still open with the school are in
`client/docs/OFFICIAL_GRADES_PLAN.md`.

- **A piece of work** counts once it is published or closed. Its score is the gradebook's
  (`CountedScoresAsync`: after late penalties, the latest graded assignment, the highest graded
  attempt), in percent of its points. Each piece in a part counts the same.
- **A part** (Term exam, Quizzes, Output) is the average of its work, kept to 2 decimals.
  **Attendance** is days present ÷ school days × 100 over the period's records. **Character** is the
  score entered.
- **A period grade** is the parts times 30, 15, 40, 10 and 5, rounded to a whole number with .5 going
  up (`MidpointRounding.AwayFromZero`). The **Final Grade** is the average of the two rounded period
  grades, rounded the same way. 75 and up is PASSED, 70 to 74 CONDITIONAL, below 70 FAILED; the
  equivalents (1.00 to 5.00) are ISMS's.
- **A grade is null until it is complete**, and `reasons` says why. Nothing missing becomes 0, and
  nothing missing is left out. Excused work is left out.

| `reasons[].code` | Meaning |
|---|---|
| `unplaced_work` | `count` pieces have no grading period, or belong to this period and have no component |
| `unplaced_attendance` | `count` attendance records have no grading period |
| `nothing_to_count` | `part` (`term_exam`, `quiz`, `output`) has no work, or the student is excused from all of it |
| `missing_scores` | `count` pieces in `part` have no score for the student; `work` lists their coursework ids |
| `no_attendance` | The period has no attendance record |
| `attendance_missing` | The student is not in `count` of the period's records |
| `no_character` | No character score for the period |

The answer is `{ classId, rules, unplacedWork, unplacedAttendance, students }`. `rules` has the
`weights`, `passingGrade`, `conditionalGrade` and the `equivalents` table, so the client never
writes them. Each student has `studentId`, `studentNo`, `name`, `midterm`, `finals` and
`finalGrade`. A period has `termExam`, `quizzes` and `output` (`percent`, `counted`, `missing`,
`excused`), `attendance` (`percent`, `daysPresent`, `schoolDays`), `character`, `grade`,
`equivalent`, `remarks` and `reasons`; `finalGrade` has `grade`, `equivalent` and `remarks`.

**Monthly attendance.** Monthly totals, not a daily roll call: attendance % = days present ÷
school days × 100. It is 10% of the official grade of the grading period it is recorded for (D-109).

| Method | Route | Notes |
|---|---|---|
| GET | `/api/classes/{classId}/attendance` | Months, newest first, with `entries` (`studentId`, `daysPresent`); a student gets only their own entry |
| PUT | `/api/classes/{classId}/attendance/{year}/{month}` | `{ schoolDays, entries: [{ studentId, daysPresent }], gradingPeriod?, recordId? }`; creates or updates one record in one transaction. Students left out keep their saved days |

A month has one record, or one for each grading period when it covers both; together they cannot
exceed the days in the month. Without a `gradingPeriod` the month's only record is updated and keeps
its own; a month with two records needs one. A period is given to a record that has none, or makes a
second record beside the other term's. `recordId` moves that record to the given period instead.

The class's instructor writes, only while ISMS offers the class (409 after). School days are 1 to
the days in that month; days present are 0 to the school days, for students active on the class
list. Lowering the school days below a saved entry is refused, naming the students to change first.

## Demo mode

`ASPNETCORE_ENVIRONMENT=Demo` runs the API on its own, with no MySQL and no ISMS API:

```bash
cd server
ASPNETCORE_ENVIRONMENT=Demo dotnet run --project src/Lms.Api --no-launch-profile --urls http://localhost:5299
```

- **Data.** The fictional people, classes, materials and quizzes in `client/src/data.js`, exported
  to `src/Lms.Api/Demo/demo-seed.json` by `npm run demo-seed` in `client/` (CI fails when they
  differ). People and classes are served through a built-in fake ISMS, with the same ids as the
  browser-local seed (`instructor-1`, student `s0`, class `biology`).
- **Sandboxes.** Each `X-Demo-Sandbox` header value gets its own freshly seeded SQLite database
  (without the header, the `default` one), so parallel browser tests never see each other's
  changes. Files live in `Lms:Demo:DataDirectory` and are deleted at startup.
- **Time.** Seed dates are read in `Lms:Demo:TimeZone` (Asia/Manila). `Lms:Demo:Now`, for example
  `2026-10-23T09:00:00+08:00`, starts the server's clock at a fixed moment, as the browser tests do.
- The demo identity is on, and CORS allows ports 5173 and 4173.

Never run demo mode on a server other people can reach: anyone can say who they are.

`GET /api/me/overview` returns everything a workspace shows in one call: classes with class size,
modules, materials, announcements, coursework, submissions, class lists, gradebook settings (unused since D-110; sent for one more release), attendance months and (instructors only) character scores and school ID numbers.
Students get only published, available work, active content, their own submissions and their own attendance.
`GET /api/people` lists who the client can view as, when the demo identity is on.

## Caching

`IIsmsCatalog` is the LMS's read-side copy of ISMS data. Today it is `MemoryIsmsCatalog`, which is
per process and lost on restart. Each key is fetched by one request at a time, so a burst of
requests on a cold cache calls ISMS once. A database-backed copy can implement the same interface
later without changing the endpoints.

## Not in this slice

- The client does not use the content, coursework or submission endpoints yet (steps 5 and 6).
  (Sign-in is now real where the gateway is used: see "Sign-in with ISMS accounts (Phase B)".)

## Sign-in with ISMS accounts (Phase B)

With `Isms:Api` = `gateway`, people sign in with their **ISMS email and password**. The LMS has no
accounts of its own and never stores a password.

```
Browser ──POST /api/auth/login {email,password}──▶ LMS API ──POST api/auth/login (X-Api-Key)──▶ gateway ──▶ ISMS
        ◀── Set-Cookie: lms_session (HttpOnly) ───        ◀── {email, accounts:[{userId,userName,firstName,userType}]}
```

The browser never calls the gateway. The LMS's gateway key needs the `auth.login` scope.

| Method | Path | What |
|---|---|---|
| GET | `/api/auth/session` | `{ mode, user }`. `mode`: `accounts` (this sign-in), `demo` (no sign-in; demo headers), `none`. `user`: `{ id, role, name }` or null |
| POST | `/api/auth/login` | `{ email, password }` → `{ status: "signedIn", user }`, or `{ status: "chooseAccount", accounts: [{ key, role, name, userName }] }` when the email has several accounts |
| POST | `/api/auth/choose` | `{ key }` from that list → `{ status: "signedIn", user }`. Only works with the cookie from the login, for 5 minutes |
| POST | `/api/auth/logout` | Ends the session; 204 |

**Who can sign in** (`Lms:Auth:StudentUserTypes`, `InstructorUserTypes`, `AdminUserTypes`): ISMS
userType 33 signs in as a student (`userId` = `students_tbl.RefID`), 2 (staff) as an instructor
(`userId` = `employees_tbl.RefID`) and 1 (super admin) as an admin, who opens only the admin
workspace. Guardians (22) and anything else get **403** `no_lms_account`. Staff who teach nothing
see an empty workspace.

**The session.** A random 32-byte token in the `lms_session` cookie: HttpOnly, `SameSite=Lax`,
`Secure` outside Development (`Lms:Auth:SecureCookie` overrides), no expiry date, so it ends with the
browser. Only its SHA-256 is kept, in the `sessions` table. It ends after `IdleMinutes` (30) without
a request, `MaxHours` (12) after sign-in, on `/api/auth/logout`, or when the same browser signs in
again. Expired rows are deleted at each sign-in.

**Who is asking**, for every request (`Identity/UserIdentity.cs`): the session cookie first; where
`Lms:DemoIdentity:Enabled` is on, the demo headers otherwise. The API **refuses to start** with the
demo identity on outside Development, Demo and the test host. Every content route needs one or the
other (401 without). `/api/classes`, `/api/classes/{id}/students`, `/api/subjects` and
`/api/instructors` are open only where the demo identity is on; otherwise they need a signed-in
instructor. `/api/lms/status` and `/api/isms/status` stay open.

**Other sites.** CORS allows credentials for the exact `Cors:AllowedOrigins` only. A change sent with
the cookie, and every `/api/auth` POST, must carry an `Origin` that is allowed or the API's own,
otherwise **403**. In production, serve the client and the API from the same site (for example
`lms.school.edu` and `lms.school.edu/api`, or `api.lms.school.edu`), or the browser will not send a
`SameSite=Lax` cookie.

**Limits.** The gateway allows the LMS's key 60 sign-ins a minute for everyone together and has no
per-account lockout, so the LMS adds its own:

| Setting | Default | |
|---|---|---|
| `Lms:Auth:LoginsPerMinutePerAddress` | 10 | per client address; then **429** |
| `Lms:Auth:GatewayLoginsPerMinute` | 50 | for everyone; then **503** `sign_in_busy` + `Retry-After` |
| `Lms:Auth:FailuresPerEmail` / `FailureWindowMinutes` | 5 / 15 | wrong passwords for one email; then **429** `too_many_attempts`, without asking the gateway |

A 429 from the gateway holds sign-ins (only) for a minute. Sign-ins are never retried.

**Errors.** The gateway answers its login errors with a sentence in the problem `title` and no code,
so `Isms/Gateway/GatewayAuthClient.cs` matches those exact titles. If the gateway's wording changes,
wrong passwords will show as a configuration error until the titles there are updated.

| Gateway | LMS answers |
|---|---|
| 401 "Invalid email or password." | **401** `invalid_credentials` |
| 403 "The account is inactive." | **403** `account_inactive` |
| 400 | **400** `invalid_request` |
| any other 401 / 403 (the LMS's key, the `auth.login` scope) | **502** `isms_unauthorized` / `isms_forbidden` |
| 429 | **503** `sign_in_busy` |
| 5xx, unreachable | **503** `isms_unavailable` |

Apply the `Sessions` migration before signing in (`dotnet ef database update --project src/Lms.Api`).

## Admin workspace (D-105)

Everything under `/api/admin` needs the `admin` role: **401** with no user, **403** for an instructor
or a student. An admin gets **403** on the class routes (`/api/classes/...`, `/api/me/...`). Lists take
`page` (from 1) and `pageSize` (1 to 100, default 20); anything else is **400**.

| Method | Route | Returns |
| --- | --- | --- |
| GET | `/api/lms/info` | Open. School name, support email and sign-in notice, for the sign-in page |
| GET | `/api/admin/summary` | Term, totals (students, faculty, active courses) and active users |
| GET | `/api/admin/activity?days=7\|14\|30` | Per-day counts, the busiest classes, the newest audit rows |
| GET | `/api/admin/analytics` | Hand-in rate, on-time rate, average score, work waiting for a grade |
| GET | `/api/admin/integrations` | ISMS API, school directory, database, class sync, sign-in, meetings |
| GET | `/api/admin/users?kind=students\|staff\|signed-in` | A page of people (`search`, `status`, `role`) |
| GET | `/api/admin/roles` | The three roles, their ISMS account types, how many signed in |
| GET | `/api/admin/courses`, `/api/admin/courses/{id}` | Classes the LMS has synced; one class with its list |
| GET | `/api/admin/subjects` | The ISMS subject catalog |
| GET | `/api/admin/terms` | Current term, school years, semesters |
| GET | `/api/admin/audit` | Audit rows (`category`, `role`, `search`, `from`, `to` as `yyyy-MM-dd`) |
| GET, PUT | `/api/admin/settings` | The LMS's own settings; a change is audited by name, not value |
| GET | `/api/admin/reports`, `/api/admin/reports/{key}` | The report list; one report as CSV (audited) |

**Where the numbers come from.** Head counts, terms and the people and subject directories are read
from the gateway (`/api/summary`, `/api/terms`, `/api/students`, `/api/employees`, `/api/subjects`)
with the LMS's own client key. When a route is missing (an older gateway answers 404), fails, or
`Isms:Api` is `v1`, the answer comes from the LMS's synced copy (`isms_classes`,
`isms_class_students`) with `source: "lms"` and a `note` that it is not the whole school. Activity,
learning figures, audit rows and accounts are counted from the LMS database; days are calendar days
in `Lms:TimeZone`. Nothing is estimated or filled in.

Apply the `AdminWorkspace` migration first (tables `user_activity` and `system_settings`, one index
on `audit_log`). A sign-in upserts `user_activity` and writes an `auth` audit row.

## Attempt retention (D-042)

Once a day (first run five minutes after startup) the API anonymizes old attempts: answer text,
enumeration items, matching answers and a submission's text and link are cleared and its uploaded
files are deleted (the `stored_files` row stays, without its name), while scores, points and
grades stay. A term's attempts are cleared once it is more than `Lms:Retention:AttemptTerms` terms
behind the current one, and only for classes ISMS no longer offers. Terms are ordered by ISMS school
year and semester ids. Nothing runs when no class is offered. Each run that clears something writes
one metadata-only audit row. Demo mode has no retention job.

| Setting | Default | Notes |
|---|---|---|
| `Lms:Retention:AttemptTerms` | 2 | to be confirmed by the registrar or data protection officer (RA 10173) |
| `Lms:Retention:Enabled` | `true` | `false` turns the daily job off |

## Assignment drafts and files (D-055, D-058)

The shapes are in [`client/docs/ASSIGNMENTS_API_CONTRACT.md`](../client/docs/ASSIGNMENTS_API_CONTRACT.md) §5–§9.

**Hand-in settings** on an assignment (`POST`/`PATCH …/coursework`): `submissionKinds` (`text`,
`file`, `link`), `allowedFileTypes` (`pdf`, `word`, `powerpoint`, `excel`, `image`, `text`),
`maxFiles` (1 to 5) and `honorStatement`. They are enforced on save, at upload and at turn-in.

| Method | Route (under `/api/classes/{classId}/coursework/{id}`) | Notes |
|---|---|---|
| POST | `…/draft` | The student's draft, created when there is none. After turned-in work it starts as a copy of it |
| PUT | `…/draft` | `{ text, link }` (autosave); null clears one |
| POST | `…/draft/files` | One file, `multipart/form-data`, field `file`. 20 a minute per student |
| DELETE | `…/draft/files/{fileId}` | Takes the file off the draft |
| POST | `…/draft/turn-in` | `{ honorStatement? }`. Answers the work and a receipt; a repeat answers the same receipt |
| POST | `…/unsubmit` | Takes back the latest turned-in work: it becomes `withdrawn` (kept, hidden from instructors) and a draft with the same content takes its place |
| GET | `/api/files/{fileId}` | The file, as a download only (`nosniff`, attachment, `Content-Security-Policy: sandbox`) |

**What happens to an upload.** It is streamed to `tmp/` in the file store while its size and
SHA-256 are counted; its type is decided **from its bytes** (the name only has to agree); the
assignment's settings are checked; it is sent to the virus scanner; and only then is it moved to
its place under a random key and recorded in `stored_files`. A refused upload leaves nothing
behind. Old Office formats, macro-enabled files, ZIP and anything unrecognized are refused with
the reason. **Class materials** also take old Office files (`.doc`, `.xls`, `.ppt`, D-078):
`OldOffice` reads the compound file (`CompoundFile`, bounded at every step) and refuses one that
is not a real Word, Excel or PowerPoint document, holds macros (a VBA project, an Excel 4.0 macro
sheet, a PowerPoint VBAInfo record), or is password-protected (also an encrypted `.docx`). A file is on a draft or version through `submission_files`, so a new draft reuses the
files of the version it was copied from; the bytes are deleted when the last link goes, and by
[retention](#attempt-retention-d-042).

**Who can download.** The student who uploaded the file, and the instructor of its class once
the file is part of handed-in work (not a draft, not a version taken back). Everyone else gets
the same 404 as for a file that doesn't exist.

| Setting | Default | Notes |
|---|---|---|
| `Lms:Files:Root` | `App_Data/files` in Development; a folder per sandbox in Demo mode; otherwise **required** | Keep it outside any web root, back it up, and make it writable by the API only |
| `Lms:Files:Scanner` | `none` in Development and Demo mode; otherwise **required** | `clamav` or `none`. `none` is refused outside Development and Demo mode. It is not a scanner: it refuses only a file that starts with `LMS-VIRUS-SCAN-TEST-FILE`, so the refusal can be tried out |
| `Lms:Files:AllowUnscannedUploads` | `false` | **Test deployments only**, for a host that can't run clamd (such as shared hosting). With `true` *and* `Scanner` = `none`, the API starts outside Development and Demo and accepts uploads without a virus scan: files are still type-checked, recorded as `not_scanned`, and a warning is logged at every start-up. The switch alone changes nothing. Remove both before real use |
| `Lms:Files:ClamAv:Host` / `Port` / `TimeoutSeconds` | `127.0.0.1` / `3310` / `60` | clamd over TCP (`INSTREAM`). Set clamd's `StreamMaxLength` to at least `26M` |
| `Lms:Files:UploadsPerMinute` | 20 | Per person |
| `Lms:Files:Converter` | LibreOffice when it is installed, otherwise `none` | `libreoffice` or `none`: what makes the PDF previews of Office materials. `libreoffice` without LibreOffice stops the API from starting |
| `Lms:Files:LibreOffice:Path` / `TimeoutSeconds` / `MaxConcurrent` | found on the PATH or in the usual install folder / `45` / `2` | `soffice`. The time covers the wait for a free slot |

The API refuses to start without a folder and a scanner, like a missing connection string. To
try ClamAV locally:

```bash
cd server
docker compose -f docker-compose.clamav.yml up -d        # first start downloads the virus database
cd src/Lms.Api
dotnet user-secrets set Lms:Files:Scanner clamav
```

When clamd can't be reached the upload fails with 503 and nothing is kept; the student tries again.

### Class material files (D-067)

An instructor's file for a material goes through the same steps as a student's: received under
25 MB, its type decided from the bytes, scanned, then kept under a random key in `stored_files`
(with no `coursework_id`). `materials.file_id` points at it. A material has at most one file.
Replacing or removing it deletes the old bytes only after the database change commits, and
retention never touches material files.

**Previews.** A PDF, image or text file is shown as it is. A Word, PowerPoint or Excel file gets a
PDF copy during the upload, after the scan: LibreOffice runs headless with its own throwaway
profile and folder, at most `MaxConcurrent` at once, and is stopped after `TimeoutSeconds`. The
copy must pass the PDF check before it is kept in `materials.preview_file_id`. `preview_status`
says how it went: `ready`, `failed` (the material is still saved and downloadable), or `off` (no
converter). A material's `file` carries `preview` (that status, null for a PDF, image or text file)
and `previewSize`, the copy's bytes, which is what the preview downloads. The API logs at start-up
which converter it uses. To try previews locally:

```bash
brew install --cask libreoffice     # macOS; on Ubuntu: apt-get install libreoffice-writer libreoffice-impress libreoffice-calc
```

In production, run LibreOffice inside the API's container with no outside network. Demo mode
seeds every material with a file from `src/Lms.Api/Demo/files` (made by `tools/demo-files`),
including Office files with ready-made previews, so previews work there without LibreOffice.

### Class material videos (D-101)

A material may also carry one YouTube video in `materials.video_url`, with or without a file.
`YouTube.Canonical` accepts `watch?v=`, `youtu.be/`, `shorts/`, `live/`, `embed/` and
`youtube-nocookie.com/embed/` links and stores `https://www.youtube.com/watch?v=<id>`; the
client's `shared/lib/youtube.ts` applies the same rule. The API never fetches anything from
YouTube: the student's browser loads the player, and only after they press Play.

## Late penalties, a student's own dates, rubrics (D-062)

The shapes are in [`client/docs/ASSIGNMENTS_API_CONTRACT.md`](../client/docs/ASSIGNMENTS_API_CONTRACT.md) §10–§13.

**Late penalty.** `latePenaltyPercentPerDay` (0 is none) and `latePenaltyMaxPercent` on an
assignment. Days late are calendar days in `Lms:TimeZone` (default `Asia/Manila`), at least 1 for
any late work. The grade row keeps the instructor's raw points and one flag, `penalty_waived`
(`waivePenalty` on the grade route); the penalty is worked out whenever the grade is read, so
`score` (after the penalty), `rawScore`, `penaltyPercent` and `daysLate` always agree with the
assignment's settings. The gradebook uses `score`.

**A student's own dates, and excused work** (the class's instructor, assignments only):

| Method | Route (under `/api/classes/{classId}/coursework/{id}/students/{studentId}`) | Notes |
|---|---|---|
| PUT | `…/extension` | `{ dueAt, closeAt? }`: the student's own due date and last day for late work |
| DELETE | `…/extension` | Back to the class's dates |
| PUT | `…/excuse` | Excused: nothing to hand in, and out of the average, the graded count and the close rule |
| DELETE | `…/excuse` | |

One row in `coursework_exceptions` per student and assignment holds both. `AssignmentRules`
reads it, so the turn-in verdict, drafts, taking work back, `late`, the penalty and "not handed
in" grades all use the student's own dates. Students receive theirs as `turnIn.dueAt`,
`turnIn.closeAt` and `turnIn.extended`.

**Rubrics** belong to a class: `GET/POST /api/classes/{classId}/rubrics`,
`GET/PUT/DELETE …/rubrics/{id}`, `POST …/rubrics/{id}/copy`, and
`GET …/coursework/{id}/rubric` for an assignment's own (students too). An assignment with a
`rubricId` is worth the rubric's total and is graded with `rubric: { criterionId: levelId }`. A
rubric locks once a grade has used it; copy it to change it.

**Comment bank:** `GET/POST /api/comment-bank`, `PUT/DELETE …/{id}`: the instructor's own saved
feedback comments, at most 200.

**All the work at once:** `GET …/coursework/{id}/submissions.zip` streams every student's latest
handed-in version, a folder per student, up to 250 MB of files.

| Setting | Default | Notes |
|---|---|---|
| `Lms:TimeZone` | `Asia/Manila` | The zone calendar days late are counted in |

## Class meetings (D-072)

Live video for a class, like Google Meet, on a LiveKit media server we host ourselves
(`../meet-server/`, plan in `../client/docs/MEETINGS_PLAN.md`). The browser sends video and sound
to the media server. This API decides who may join and what each person may publish, and records
attendance from the media server's webhooks. Migration: `Meetings` (`meetings`,
`meeting_attendance`, `meeting_chat_messages`).

```
browser ──join pass──▶ LiveKit (WebRTC) ──signed webhooks──▶ this API ──▶ meeting_attendance
   └──/api/classes/{id}/meetings──▶ this API ──room API (Twirp)──▶ LiveKit
```

**Settings.** Without a URL, key, and secret, meetings are off: they can be listed and scheduled,
and starting or joining answers 503 `meetings_off`. The key and secret go in user-secrets, never in
a committed file. Locally, with `meet-server/` running:

```bash
cd server/src/Lms.Api
dotnet user-secrets set Lms:Meet:Url "ws://localhost:7880"
dotnet user-secrets set Lms:Meet:ApiKey "lms-dev"
dotnet user-secrets set Lms:Meet:ApiSecret "dev_only_livekit_secret_change_me_0123"   # meet-server's placeholder
```

| Setting | Default | Notes |
|---|---|---|
| `Lms:Meet:Url` | none | What browsers connect to: `wss://…` when live, `ws://localhost:7880` locally |
| `Lms:Meet:ApiUrl` | `Url` with `http(s)` | The room API this server calls, if it differs from `Url` |
| `Lms:Meet:ApiKey`, `Lms:Meet:ApiSecret` | none | The media server's key and secret. A secret under 32 characters stops the API from starting |
| `Lms:Meet:JoinPassMinutes` | 2 | How long a pass can be used to join. The page uses it at once; once in, LiveKit keeps the person in with passes of its own |
| `Lms:Meet:EmptyRoomMinutes` | 5 | A room nobody joins, or everyone has left, closes after this, which ends the meeting |
| `Lms:Meet:ChatMessagesPerMinute` | 30 | Per person |
| `Lms:Meet:HandChangesPerMinute` | 20 | Per person (raise or lower), then 429 |

The media server sends its webhooks to `POST /api/meetings/livekit-webhook` (`meet-server/livekit.yaml`).
Use `https://` once the API runs outside Development. Only a webhook signed with the secret,
carrying the SHA-256 of its body, is read. Each one is applied once, by its participant session id, and a signature without an expiry is refused. **Each arrival is checked again:** LiveKit can't take back a pass, so someone the instructor removed, or who is no longer on the active class list, is disconnected as soon as `participant_joined` arrives and isn't counted as attending. The ISMS sync also disconnects a student it takes off a class list from that class's live meeting. In
Demo mode the room name starts with the sandbox (`sandbox.random`), because webhooks carry no
sandbox header (L-104).

`GET /api/me/meetings`: the viewer's live meetings and the next 14 days', across their classes (at most 10, `{ meeting, className }`), for the dashboards to poll.

All the rest are under `/api/classes/{classId}/meetings`. The instructor and the active class list can read and
join. Everyone else gets 404.

| Method | Path | Who | What |
|---|---|---|---|
| GET | `…/meetings` | class | Live, then upcoming (soonest first), then past (newest first) |
| POST | `…/meetings` | instructor | `{ title?, scheduledStart?, startNow?, settings? }`. One live meeting per class (409 `already_live`) |
| GET | `/{id}` | class | One meeting, with `savedChatMessages` |
| PATCH | `/{id}` | instructor | `{ title?, scheduledStart?, locked?, settings? }`. A live change reaches everyone at once |
| DELETE | `/{id}` | instructor | Only before it starts |
| POST | `/{id}/start` | instructor | Creates the room. 409 `ended` after it ended |
| POST | `/{id}/end` | instructor | Closes the room for everyone. Ends even if the media server can't be reached |
| POST | `/{id}/join` | class | `{ serverUrl, token, expiresAt, identity, name, role, meeting }`. 409 `not_started` or `ended`, 403 `locked` or `removed` |
| POST | `/{id}/people/{personId}/mute` | instructor | Mutes their mic. Only they can unmute (remote unmute is off) |
| POST | `/{id}/mute-all` | instructor | Everyone but the instructor |
| POST | `/{id}/people/{personId}/let-speak` | instructor | `{ allowed }`. Only when students may not turn on their own mic |
| POST | `/{id}/people/{personId}/ask-unmute` | instructor | Sends them `lms.ask-unmute` |
| POST | `/{id}/people/{personId}/stop-share` | instructor | Stops their screen share. They can share again |
| POST | `/{id}/people/{personId}/lower-hand` | instructor | Clears their `lms.hand` |
| POST | `/{id}/people/{personId}/remove` | instructor | Disconnects them. They can't rejoin this meeting, not even with a pass they still hold (the webhook puts them out) |
| POST | `/{id}/hand` | class, in the meeting | `{ raised }`. Sets or clears the `lms.hand` attribute (the API's time), which everyone sees, late joiners too |
| POST | `/{id}/chat` | class, in the meeting | `{ text }` (1000 characters). Saved only while `saveChat` is on |
| GET | `/{id}/chat` | class | The saved chat |
| DELETE | `/{id}/chat` | instructor | Deletes the saved chat |
| GET | `/{id}/attendance` | instructor | Each person's first join, last leave, stays, and minutes (overlaps once) |

**Settings of a meeting:** `studentsJoinMuted` (on), `studentsMayUnmute` (on), `studentsMayVideo`
(on), `studentsMayShareScreen` (off), `studentsMayChat` (on), `saveChat` (off). The join pass
carries the rights (`canPublishSources`). A student with nothing to publish gets `canPublish:
false`, because LiveKit reads an empty source list as "everything". A right taken away during the
meeting is unpublished at once. A locked meeting still lets back in anyone who was already in it.

**What the page trusts:** chat (`lms.chat`) and "ask to unmute" (`lms.ask-unmute`) come only from
the server, as data messages with no sender. The room's metadata carries the title, the lock,
`saveChat`, and the student rights. Raised hands and reactions are the page's own data messages.

**Errors:** 503 `meeting_server_unavailable` (no answer), 502 `meeting_server_rejected_key` (the
key or secret doesn't match the media server), 409 `meeting_server_refused` (any other refusal).

**Tests:** `MeetingTests` use a stand-in media server. `LiveKitContractTests` call a real one
when `LMS_TEST_LIVEKIT_URL` is set (`http://127.0.0.1:7880` with `meet-server/` up). API CI runs
LiveKit as a service and sets `LMS_REQUIRE_LIVEKIT=1`.

