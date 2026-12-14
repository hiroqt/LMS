namespace Lms.Api.Admin;

// What /api/admin sends. School records (people, subjects, classes, terms) come from ISMS and are
// read-only; activity and learning figures are counted from the LMS database. Nothing here is a
// sample: a figure the LMS cannot know is absent, never invented.

// ---------------------------------------------------------------- Dashboard

/// <param name="Students">Active students in ISMS.</param>
/// <param name="Faculty">Active employees with subjects handled in ISMS.</param>
/// <param name="ActiveCourses">Classes (subject + section) ISMS offers in the current term.</param>
/// <param name="LmsClasses">Of those, the classes the LMS has synced and can hold content for.</param>
public sealed record AdminTotals(int Students, int StudentsEnrolledThisTerm, int Faculty, int TeachingThisTerm, int ActiveCourses, int LmsClasses);

/// <summary>People who used the LMS, by when they were last seen. Counted from sign-ins.</summary>
/// <param name="Now">Signed in and active within the idle limit.</param>
/// <param name="Students">Of <paramref name="Month"/>: students. Likewise instructors and admins.</param>
public sealed record AdminActiveUsers(int Now, int Today, int Week, int Month, int Students, int Instructors, int Admins, int EverSignedIn);

/// <param name="Source">"isms" (the whole school) or "lms" (only what the LMS has synced).</param>
/// <param name="Note">Why the LMS copy was used, when it was.</param>
public sealed record AdminSummary(string? Term, AdminTotals Totals, AdminActiveUsers ActiveUsers, string Source, string? Note, DateTimeOffset AsOf);

/// <summary>One calendar day in the school's time zone.</summary>
/// <param name="Date">yyyy-MM-dd.</param>
/// <param name="Coursework">Assignments and exams created.</param>
/// <param name="Submissions">Work handed in.</param>
/// <param name="StudentsSubmitting">Different students who handed something in.</param>
/// <param name="Comments">Comments written by students.</param>
/// <param name="Changes">Audit-log rows other than sign-ins.</param>
public sealed record AdminDay(string Date, int Materials, int Coursework, int Announcements, int Submissions, int StudentsSubmitting, int Comments, int SignIns, int Changes);

public sealed record AdminClassActivity(string ClassId, string Name, string? Section, string Instructor, int NewContent, int Submissions);

public sealed record AdminActivity(int Days, IReadOnlyList<AdminDay> Series, IReadOnlyList<AdminClassActivity> Classes, IReadOnlyList<AdminAuditRow> Recent);

/// <param name="Expected">Students on the class list times published coursework, less excused work.</param>
/// <param name="SubmissionRate">Percent of <paramref name="Expected"/> handed in; null with nothing expected.</param>
/// <param name="AverageScore">Average of the scores the gradebook counts, in percent; null with nothing graded.</param>
public sealed record AdminClassAnalytics(
    string ClassId, string Name, string? Section, string Instructor,
    int Students, int Coursework, int Expected, int HandedIn, decimal? SubmissionRate, decimal? AverageScore, int AwaitingGrading);

/// <param name="OnTimeRate">Percent of handed-in work with a due date that was in on or before it.</param>
public sealed record AdminAnalytics(
    int Classes, int ClassesWithCoursework, int PublishedCoursework,
    int Expected, int HandedIn, decimal? SubmissionRate, decimal? OnTimeRate, decimal? AverageScore,
    int Graded, int AwaitingGrading, IReadOnlyList<AdminClassAnalytics> ByClass);

/// <param name="Status">"ok", "warning", "down" or "off".</param>
public sealed record AdminIntegration(string Key, string Name, string Status, string Detail, DateTimeOffset? At);

public sealed record AdminIntegrations(IReadOnlyList<AdminIntegration> Items, DateTimeOffset CheckedAt);

// ---------------------------------------------------------------- Directories

/// <param name="Kind">"student", "staff", or for the signed-in list the LMS role.</param>
/// <param name="LastSeenAt">Null until the person has signed in to the LMS.</param>
public sealed record AdminUser(
    string Id, string? Number, string Name, string? Email, string Kind, bool Active,
    string? Position, string? Department, bool Faculty, bool Teaching,
    DateTime? LastSeenAt, DateTime? LastSignInAt, int SignIns);

public sealed record AdminUserPage(IReadOnlyList<AdminUser> Items, int Page, int PageSize, int Total, string Source, string? Note);

/// <param name="IsmsAccountTypes">The ISMS account types (userType) that sign in with this role.</param>
/// <param name="SignedIn">People who have signed in with this role.</param>
public sealed record AdminRole(string Key, string Name, string Description, IReadOnlyList<int> IsmsAccountTypes, IReadOnlyList<string> Can, IReadOnlyList<string> Cannot, int SignedIn, int ActiveThisMonth);

public sealed record AdminRoles(IReadOnlyList<AdminRole> Items, bool SignInWithIsmsAccounts);

public sealed record AdminCourse(
    string Id, string? SubjectCode, string SubjectName, string? Section, string InstructorId, string InstructorName, string? Term, bool Active,
    int Students, int Modules, int Materials, int Coursework, DateTime? LastActivityAt, DateTime SyncedAt);

public sealed record AdminCoursePage(IReadOnlyList<AdminCourse> Items, int Page, int PageSize, int Total);

public sealed record AdminCourseStudent(string Id, string Name, bool Active);

public sealed record AdminCourseDetail(AdminCourse Course, IReadOnlyList<AdminCourseStudent> Students);

/// <param name="LmsClasses">Classes of this subject the LMS has synced for the current term.</param>
public sealed record AdminSubject(int Id, string? Code, string Name, decimal? Units, bool Active, int LmsClasses);

public sealed record AdminSubjectPage(IReadOnlyList<AdminSubject> Items, int Page, int PageSize, int Total, string Source, string? Note);

/// <param name="LmsClasses">Classes the LMS holds for this school year or semester (any status).</param>
public sealed record AdminTermRow(int Id, string Name, bool IsCurrent, bool? Active, int LmsClasses);

public sealed record AdminTerms(string? Current, IReadOnlyList<AdminTermRow> SchoolYears, IReadOnlyList<AdminTermRow> Semesters, string Source, string? Note);

// ---------------------------------------------------------------- Audit, settings

/// <summary>Metadata only: who, what and which record; never the content.</summary>
public sealed record AdminAuditRow(long Id, DateTime At, string ActorId, string ActorName, string ActorRole, string Category, string Action, string Target, string? TargetId, string Summary);

public sealed record AdminAuditPage(IReadOnlyList<AdminAuditRow> Items, int Page, int PageSize, int Total, IReadOnlyList<string> Categories);

/// <summary>The settings an admin can change. Shown on the sign-in page (GET /api/lms/info).</summary>
public sealed record AdminSettingValues(string SchoolName, string SupportEmail, string SignInNotice);

/// <summary>A value set on the server (appsettings or the environment); shown, not edited here.</summary>
public sealed record AdminServerSetting(string Name, string Value, string Help);

public sealed record AdminSettings(AdminSettingValues Values, IReadOnlyList<AdminServerSetting> Server, DateTime? UpdatedAt, string? UpdatedBy);

/// <summary>What anyone may read before signing in.</summary>
public sealed record LmsInfo(string SchoolName, string SupportEmail, string SignInNotice);

public sealed record AdminReport(string Key, string Name, string Description, int Rows);

public sealed record AdminReports(IReadOnlyList<AdminReport> Items);
