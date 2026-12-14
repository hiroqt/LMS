using System.Globalization;
using Lms.Api.Data;
using Lms.Api.Demo;
using Lms.Api.Identity;
using Lms.Api.Isms;
using Lms.Api.Meetings;
using Lms.Api.Submissions;
using Lms.Api.Sync;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Lms.Api.Admin;

/// <summary>
/// The admin workspace (/api/admin): every route needs a signed-in admin (401 without a user, 403
/// for a student or an instructor). School records are read from ISMS and cannot be changed here;
/// the only writes are the LMS's own settings. Admin writes and report downloads are audited.
/// </summary>
public static class AdminEndpoints
{
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 100;
    private const int MaxAuditExportRows = 10000;

    private static readonly string[] ReportKeys = ["classes", "learning", "accounts", "audit"];

    public static IEndpointRouteBuilder MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        // What the sign-in page may show: nothing here is private.
        app.MapGet("/api/lms/info", async (LmsDbContext db, CancellationToken ct) =>
        {
            var values = await SettingValuesAsync(db, ct);
            return TypedResults.Ok(new LmsInfo(values.SchoolName, values.SupportEmail, values.SignInNotice));
        }).WithName("LmsInfo").WithSummary("The school's name, support contact and sign-in notice.");

        var admin = app.MapGroup("/api/admin").RequireAdmin();

        // ------------------------------------------------------------ dashboard
        admin.MapGet("/summary", async (IIsmsDirectory directory, LmsDbContext db, IOptions<AuthOptions> auth, TimeProvider time, CancellationToken ct) =>
        {
            var counts = await directory.GetHeadCountsAsync(ct);
            var terms = await directory.GetTermsAsync(ct);
            var now = time.GetUtcNow().UtcDateTime;

            var lmsClasses = await db.IsmsClasses.AsNoTracking().CountAsync(c => c.IsActive, ct);
            var term = terms.Data.CurrentTermName
                ?? await db.IsmsClasses.AsNoTracking().Where(c => c.IsActive && c.TermName != null).Select(c => c.TermName).FirstOrDefaultAsync(ct);

            var idleSince = now - auth.Value.Idle;
            var signedInNow = await db.UserSessions.AsNoTracking()
                .Where(s => s.Role != null && s.ExpiresAt > now && s.LastSeenAt > idleSince)
                .Select(s => new { s.UserId, s.Role }).Distinct().CountAsync(ct);
            var seen = await db.UserActivity.AsNoTracking().Select(a => new { a.Role, a.LastSeenAt }).ToListAsync(ct);
            var month = seen.Where(a => a.LastSeenAt > now.AddDays(-30)).ToList();

            var data = counts.Data;
            return TypedResults.Ok(new AdminSummary(
                term,
                new AdminTotals(data.StudentsActive, data.StudentsEnrolledThisTerm, data.Faculty, data.TeachingThisTerm, data.ActiveClasses, lmsClasses),
                new AdminActiveUsers(
                    signedInNow,
                    seen.Count(a => a.LastSeenAt > now.AddDays(-1)),
                    seen.Count(a => a.LastSeenAt > now.AddDays(-7)),
                    month.Count,
                    month.Count(a => a.Role == CurrentUser.Student),
                    month.Count(a => a.Role == CurrentUser.Instructor),
                    month.Count(a => a.Role == CurrentUser.Admin),
                    seen.Count),
                counts.Source, counts.Note, counts.AsOf));
        }).WithName("AdminSummary");

        admin.MapGet("/activity", async Task<IResult> (int? days, LmsDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            if (days is not (null or 7 or 14 or 30)) return BadRequest("days must be 7, 14 or 30.");
            return TypedResults.Ok(await AdminQueries.ActivityAsync(db, days ?? 7, time.GetUtcNow().UtcDateTime, ct));
        }).WithName("AdminActivity");

        admin.MapGet("/analytics", async (LmsDbContext db, TimeProvider time, CancellationToken ct) =>
            TypedResults.Ok(await AdminQueries.AnalyticsAsync(db, time.GetUtcNow().UtcDateTime, take: 8, ct))).WithName("AdminAnalytics");

        admin.MapGet("/integrations", async (
            IIsmsClient isms, IIsmsDirectory directory, LmsDbContext db, SyncState sync, IServiceProvider services,
            IOptions<IsmsOptions> ismsOptions, IOptions<SyncOptions> syncOptions, IOptions<MeetingOptions> meet, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow();
            var demo = services.GetService<DemoOptions>() is { Enabled: true };
            var items = new List<AdminIntegration>();

            if (demo)
            {
                items.Add(new("isms", "ISMS API", "off", "Demo mode: the LMS uses a built-in practice school and does not contact ISMS.", now));
            }
            else
            {
                var probe = await isms.ProbeAsync(ct);
                items.Add(probe.StatusCode switch
                {
                    null => new("isms", "ISMS API", "down", "ISMS could not be reached or did not respond in time.", now),
                    401 => new("isms", "ISMS API", "down", "ISMS rejected the LMS's API key (401).", now),
                    403 => new("isms", "ISMS API", "down", "ISMS accepted the key but refused the request (403): a permission is missing.", now),
                    429 => new("isms", "ISMS API", "warning", "ISMS is reachable but is rate limiting the LMS (429).", now),
                    >= 200 and < 300 => new("isms", "ISMS API", "ok", "ISMS is reachable and accepted the LMS's key.", now),
                    var code => new("isms", "ISMS API", "down", $"ISMS answered an unexpected status ({code}).", now),
                });
            }

            var counts = await directory.GetHeadCountsAsync(ct);
            items.Add(counts.Source == DirectorySource.Isms
                ? new("directory", "School directory", "ok", "Head counts, terms, and the student, staff and subject lists are read from ISMS.", counts.AsOf)
                : new("directory", "School directory", demo ? "off" : "warning", counts.Note ?? "The LMS is showing its own synced copy.", counts.AsOf));

            var reachable = false;
            var pending = 0;
            try
            {
                reachable = await db.Database.CanConnectAsync(ct);
                // Only MySQL is managed by migrations; demo and test databases are created from the model.
                if (reachable && db.Database.ProviderName == "MySql.EntityFrameworkCore" && db.Database.GetMigrations().Any())
                    pending = (await db.Database.GetPendingMigrationsAsync(ct)).Count();
            }
            catch (Exception) when (!ct.IsCancellationRequested)
            {
                reachable = false;
            }
            items.Add(!reachable ? new("database", "LMS database", "down", "The LMS database could not be reached.", now)
                : pending > 0 ? new("database", "LMS database", "warning", $"{pending} database update{(pending == 1 ? " has" : "s have")} not been applied yet.", now)
                : new("database", "LMS database", "ok", "The LMS database is reachable and up to date.", now));

            var last = sync.Last;
            items.Add(demo ? new("sync", "Class sync", "off", "Demo mode: classes come from the built-in practice school.", null)
                : !syncOptions.Value.Enabled ? new("sync", "Class sync", "off", "The scheduled copy of classes and class lists from ISMS is turned off on this server.", null)
                : last is null ? new("sync", "Class sync", "warning", "No copy of classes from ISMS has finished since the LMS API started.", null)
                : last.Error is not null ? new("sync", "Class sync", "down", $"The last copy of classes from ISMS failed: {last.Error}", last.At)
                : new("sync", "Class sync", "ok",
                    $"{last.ActiveClasses} classes and {last.Students} class-list entries copied{(last.TermName is null ? "" : $" for {last.TermName}")}. Runs every {Math.Max(1, syncOptions.Value.IntervalMinutes)} minutes.",
                    last.At));

            items.Add(ismsOptions.Value.UsesGateway && !demo
                ? new("sign-in", "Sign-in", "ok", "People sign in with their ISMS accounts.", null)
                : new("sign-in", "Sign-in", "off", "Sign-in with ISMS accounts is off on this server (it needs the ISMS gateway).", null));

            items.Add(meet.Value.Configured
                ? new("meetings", "Class meetings", "ok", "Class meetings are connected to the media server.", null)
                : new("meetings", "Class meetings", "off", "Class meetings are turned off on this server.", null));

            return TypedResults.Ok(new AdminIntegrations(items, now));
        }).WithName("AdminIntegrations");

        // ------------------------------------------------------------ people
        admin.MapGet("/users", async Task<IResult> (string? kind, string? search, string? status, string? role, int? page, int? pageSize,
            IIsmsDirectory directory, LmsDbContext db, CancellationToken ct) =>
        {
            if (PageError(page, pageSize) is { } bad) return bad;
            if (status is not (null or "" or "active" or "inactive")) return BadRequest("status must be active or inactive.");
            var (number, size) = (page ?? 1, pageSize ?? DefaultPageSize);
            bool? active = status switch { "active" => true, "inactive" => false, _ => null };

            if (kind == "signed-in")
            {
                var query = db.UserActivity.AsNoTracking();
                if (!string.IsNullOrWhiteSpace(role)) query = query.Where(a => a.Role == role);
                if (!string.IsNullOrWhiteSpace(search))
                {
                    var like = AdminQueries.LikePattern(search);
                    query = query.Where(a => (a.Name != null && EF.Functions.Like(a.Name, like, AdminQueries.LikeEscape)) || EF.Functions.Like(a.UserId, like, AdminQueries.LikeEscape));
                }
                var total = await query.CountAsync(ct);
                var rows = await query.OrderByDescending(a => a.LastSeenAt).ThenBy(a => a.Id).Skip((number - 1) * size).Take(size).ToListAsync(ct);
                var users = rows.Select(a => new AdminUser(
                    a.UserId, null, string.IsNullOrWhiteSpace(a.Name) ? a.UserId : a.Name, null, a.Role, true, null, null, false, false,
                    Utc(a.LastSeenAt), Utc(a.LastSignInAt), a.SignInCount)).ToList();
                return TypedResults.Ok(new AdminUserPage(users, number, size, total, DirectorySource.LmsCopy, null));
            }

            if (kind is not ("students" or "staff")) return BadRequest("kind must be students, staff or signed-in.");
            var request = new IsmsDirectoryQuery(search, active, number, size);
            var people = kind == "students" ? await directory.GetStudentsAsync(request, ct) : await directory.GetEmployeesAsync(request, ct);

            // When each person on this page last used the LMS, if they ever signed in.
            var lmsRole = kind == "students" ? CurrentUser.Student : CurrentUser.Instructor;
            var ids = people.Data.Items.Select(p => p.Id).ToList();
            var activity = await db.UserActivity.AsNoTracking().Where(a => ids.Contains(a.UserId) && a.Role == lmsRole).ToDictionaryAsync(a => a.UserId, ct);
            var items = people.Data.Items.Select(p =>
            {
                var seen = activity.GetValueOrDefault(p.Id);
                return new AdminUser(
                    p.Id, p.Number, p.Name, p.Email, kind == "students" ? "student" : "staff", p.Active, p.Position, p.Department, p.Faculty, p.Teaching,
                    seen is null ? null : Utc(seen.LastSeenAt), seen is null ? null : Utc(seen.LastSignInAt), seen?.SignInCount ?? 0);
            }).ToList();
            return TypedResults.Ok(new AdminUserPage(items, people.Data.Page, people.Data.PageSize, people.Data.Total, people.Source, people.Note));
        }).WithName("AdminUsers");

        admin.MapGet("/roles", async (LmsDbContext db, IOptions<AuthOptions> auth, IOptions<IsmsOptions> isms, IServiceProvider services, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow().UtcDateTime;
            var seen = await db.UserActivity.AsNoTracking().Select(a => new { a.Role, a.LastSeenAt }).ToListAsync(ct);
            int SignedIn(string role) => seen.Count(a => a.Role == role);
            int Recent(string role) => seen.Count(a => a.Role == role && a.LastSeenAt > now.AddDays(-30));
            var options = auth.Value;
            var demo = services.GetService<DemoOptions>() is { Enabled: true };

            // What the LMS API enforces for each role. The role itself comes from the person's ISMS account type.
            AdminRole[] roles =
            [
                new(CurrentUser.Admin, "Admin", "Oversees the LMS: totals, activity, audit records, reports and settings.",
                    TypesOf(options.AdminUserTypes, 1),
                    ["See school-wide totals, activity and learning figures", "Look up students, staff, subjects and classes", "Read the audit log and download reports", "Change the LMS's own settings"],
                    ["Open a class as its instructor or student", "See submissions, answers, grades or feedback", "Change ISMS records: people, subjects, classes, enrollment or terms"],
                    SignedIn(CurrentUser.Admin), Recent(CurrentUser.Admin)),
                new(CurrentUser.Instructor, "Instructor", "Teaches the classes ISMS assigns to them.",
                    TypesOf(options.InstructorUserTypes, 2),
                    ["Build modules, materials, assignments and exams in their own classes", "Grade work and keep the gradebook and attendance", "Post announcements and hold class meetings"],
                    ["Open a class ISMS has not assigned to them", "Change the class list, which comes from ISMS", "Open the admin workspace"],
                    SignedIn(CurrentUser.Instructor), Recent(CurrentUser.Instructor)),
                new(CurrentUser.Student, "Student", "Learns in the classes ISMS enrolls them in.",
                    TypesOf(options.StudentUserTypes, 33),
                    ["Read materials and announcements in their own classes", "Hand in assignments and take exams", "See their own grades and feedback"],
                    ["Open a class they are not enrolled in", "See another student's work or grades", "Open the admin workspace"],
                    SignedIn(CurrentUser.Student), Recent(CurrentUser.Student)),
            ];
            return TypedResults.Ok(new AdminRoles(roles, isms.Value.UsesGateway && !demo));
        }).WithName("AdminRoles");

        // ------------------------------------------------------------ courses
        admin.MapGet("/courses", async Task<IResult> (string? search, string? status, int? page, int? pageSize, LmsDbContext db, CancellationToken ct) =>
        {
            if (PageError(page, pageSize) is { } bad) return bad;
            if (status is not (null or "" or "active" or "inactive")) return BadRequest("status must be active or inactive.");
            var (number, size) = (page ?? 1, pageSize ?? DefaultPageSize);
            var query = AdminQueries.Courses(db, search, status);
            var total = await query.CountAsync(ct);
            var rooms = await query.OrderBy(c => c.SubjectCode).ThenBy(c => c.SubjectName).ThenBy(c => c.SectionName).ThenBy(c => c.Id)
                .Skip((number - 1) * size).Take(size).ToListAsync(ct);
            return TypedResults.Ok(new AdminCoursePage(await AdminQueries.CourseRowsAsync(db, rooms, ct), number, size, total));
        }).WithName("AdminCourses");

        admin.MapGet("/courses/{id}", async Task<IResult> (string id, LmsDbContext db, CancellationToken ct) =>
        {
            var room = await db.IsmsClasses.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct);
            if (room is null) return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Class not found");
            var course = (await AdminQueries.CourseRowsAsync(db, [room], ct))[0];
            var students = (await db.IsmsClassStudents.AsNoTracking().Where(s => s.ClassId == id)
                    .OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct))
                .Select(s => new AdminCourseStudent(s.StudentId, $"{s.LastName}, {s.FirstName} {s.MiddleName}".Trim().Trim(',').Trim(), s.IsActive)).ToList();
            return TypedResults.Ok(new AdminCourseDetail(course, students));
        }).WithName("AdminCourse");

        admin.MapGet("/subjects", async Task<IResult> (string? search, string? status, int? page, int? pageSize, IIsmsDirectory directory, LmsDbContext db, CancellationToken ct) =>
        {
            if (PageError(page, pageSize) is { } bad) return bad;
            if (status is not (null or "" or "active" or "inactive")) return BadRequest("status must be active or inactive.");
            bool? active = status switch { "active" => true, "inactive" => false, _ => null };
            var subjects = await directory.GetSubjectsAsync(new IsmsDirectoryQuery(search, active, page ?? 1, pageSize ?? DefaultPageSize), ct);
            var ids = subjects.Data.Items.Select(s => s.Id).ToList();
            var classes = await db.IsmsClasses.AsNoTracking().Where(c => c.IsActive && ids.Contains(c.SubjectId))
                .GroupBy(c => c.SubjectId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
            var items = subjects.Data.Items.Select(s => new AdminSubject(s.Id, s.Code, s.Name, s.Units, s.Active, classes.GetValueOrDefault(s.Id))).ToList();
            return TypedResults.Ok(new AdminSubjectPage(items, subjects.Data.Page, subjects.Data.PageSize, subjects.Data.Total, subjects.Source, subjects.Note));
        }).WithName("AdminSubjects");

        admin.MapGet("/terms", async (IIsmsDirectory directory, LmsDbContext db, CancellationToken ct) =>
        {
            var terms = await directory.GetTermsAsync(ct);
            var held = await db.IsmsClasses.AsNoTracking().GroupBy(c => new { c.SchoolYearId, c.SemesterId })
                .Select(g => new { g.Key.SchoolYearId, g.Key.SemesterId, Count = g.Count() }).ToListAsync(ct);
            // ISMS sends the status of a school year or semester as "1" for active, when it sends one.
            static bool? IsActive(string? status) => string.IsNullOrWhiteSpace(status) ? null : status.Trim() == "1";
            var years = terms.Data.SchoolYears
                .Select(y => new AdminTermRow(y.Id, y.Name, y.IsCurrent, IsActive(y.Status), held.Where(h => h.SchoolYearId == y.Id).Sum(h => h.Count)))
                .OrderByDescending(y => y.IsCurrent).ThenByDescending(y => y.Name, StringComparer.Ordinal).ToList();
            var semesters = terms.Data.Semesters
                .Select(s => new AdminTermRow(s.Id, s.Name, s.IsCurrent, IsActive(s.Status), held.Where(h => h.SemesterId == s.Id).Sum(h => h.Count)))
                .OrderBy(s => s.Id).ToList();
            return TypedResults.Ok(new AdminTerms(terms.Data.CurrentTermName, years, semesters, terms.Source, terms.Note));
        }).WithName("AdminTerms");

        // ------------------------------------------------------------ audit
        admin.MapGet("/audit", async Task<IResult> (string? category, string? role, string? search, string? from, string? to, int? page, int? pageSize, LmsDbContext db, CancellationToken ct) =>
        {
            if (PageError(page, pageSize) is { } bad) return bad;
            if (!TryDate(from, out var first) || !TryDate(to, out var last)) return BadRequest("from and to must be dates like 2026-12-14.");
            var (number, size) = (page ?? 1, pageSize ?? DefaultPageSize);
            var query = AdminQueries.Audit(db, category, role, search, first, last);
            var total = await query.CountAsync(ct);
            var entries = await query.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Skip((number - 1) * size).Take(size).ToListAsync(ct);
            var categories = await db.AuditLog.AsNoTracking().Select(a => a.Category).Distinct().OrderBy(c => c).ToListAsync(ct);
            return TypedResults.Ok(new AdminAuditPage(await AdminQueries.AuditRowsAsync(db, entries, ct), number, size, total, categories));
        }).WithName("AdminAudit");

        // ------------------------------------------------------------ settings
        admin.MapGet("/settings", async (LmsDbContext db, IServiceProvider services, CancellationToken ct) =>
            TypedResults.Ok(await SettingsAsync(db, services, ct))).WithName("AdminSettings");

        admin.MapPut("/settings", async Task<IResult> (AdminSettingValues body, HttpContext http, LmsDbContext db, IServiceProvider services, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var wanted = new Dictionary<string, string>
            {
                [SettingKeys.SchoolName] = (body.SchoolName ?? "").Trim(),
                [SettingKeys.SupportEmail] = (body.SupportEmail ?? "").Trim(),
                [SettingKeys.SignInNotice] = (body.SignInNotice ?? "").Trim(),
            };
            var errors = new Dictionary<string, string[]>();
            if (wanted[SettingKeys.SchoolName].Length > 120) errors["schoolName"] = ["Use 120 characters or fewer."];
            var email = wanted[SettingKeys.SupportEmail];
            if (email.Length > 200 || (email.Length > 0 && (!email.Contains('@') || email.Any(char.IsWhiteSpace))))
                errors["supportEmail"] = ["Enter an email address like help@school.edu, or leave it empty."];
            if (wanted[SettingKeys.SignInNotice].Length > 500) errors["signInNotice"] = ["Use 500 characters or fewer."];
            if (errors.Count > 0) return TypedResults.ValidationProblem(errors);

            db.Actor = user.Id;
            var rows = await db.SystemSettings.Where(s => wanted.Keys.Contains(s.Key)).ToDictionaryAsync(s => s.Key, ct);
            var changed = new List<string>();
            foreach (var (key, value) in wanted)
            {
                if (rows.TryGetValue(key, out var row))
                {
                    if (row.Value == value) continue;
                    row.Value = value;
                }
                else
                {
                    if (value.Length == 0) continue;
                    db.SystemSettings.Add(new SystemSetting { Key = key, Value = value });
                }
                changed.Add(SettingKeys.Label(key));
            }
            if (changed.Count > 0)
            {
                // The names of the settings that changed, never their values.
                db.AuditLog.Add(new AuditLogEntry
                {
                    ActorId = user.Id, ActorRole = user.Role, Category = AuditCategories.System, Action = "updated", Target = "System configuration",
                    Summary = $"Changed {string.Join(", ", changed)}",
                });
                await db.SaveChangesAsync(ct);
            }
            return TypedResults.Ok(await SettingsAsync(db, services, ct));
        }).WithName("UpdateAdminSettings");

        // ------------------------------------------------------------ reports
        admin.MapGet("/reports", async (LmsDbContext db, CancellationToken ct) =>
        {
            var classes = await db.IsmsClasses.AsNoTracking().CountAsync(c => c.IsActive, ct);
            var audit = await db.AuditLog.AsNoTracking().CountAsync(ct);
            return TypedResults.Ok(new AdminReports(
            [
                new("classes", "Class activity", "Every class of the current term with its instructor, class-list size, content counts and last activity.", classes),
                new("learning", "Learning summary", "Per class: work expected, handed in, hand-in rate, average score and work waiting for a grade.", classes),
                new("accounts", "LMS accounts", "Everyone who has signed in to the LMS, with their role, first and last sign-in.", await db.UserActivity.AsNoTracking().CountAsync(ct)),
                new("audit", "Audit log", $"Who did what and when (the newest {MaxAuditExportRows:N0} rows). Metadata only.", Math.Min(audit, MaxAuditExportRows)),
            ]));
        }).WithName("AdminReports");

        admin.MapGet("/reports/{key}", async Task<IResult> (string key, string? from, string? to, HttpContext http, LmsDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            if (!ReportKeys.Contains(key)) return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Report not found");
            if (!TryDate(from, out var first) || !TryDate(to, out var last)) return BadRequest("from and to must be dates like 2026-12-14.");
            var user = http.CurrentUser();
            var now = time.GetUtcNow().UtcDateTime;
            byte[] csv;
            string name;
            switch (key)
            {
                case "classes":
                {
                    var rooms = await AdminQueries.Courses(db, null, "active").OrderBy(c => c.SubjectCode).ThenBy(c => c.SectionName).ThenBy(c => c.Id).ToListAsync(ct);
                    var rows = await AdminQueries.CourseRowsAsync(db, rooms, ct);
                    name = "Class activity";
                    csv = AdminQueries.Csv(
                        ["Subject code", "Subject", "Section", "Instructor", "Term", "Students", "Modules", "Materials", "Coursework", "Last activity"],
                        rows.Select(r => new object?[] { r.SubjectCode, r.SubjectName, r.Section, r.InstructorName, r.Term, r.Students, r.Modules, r.Materials, r.Coursework, AdminQueries.LocalTime(r.LastActivityAt) }));
                    break;
                }
                case "learning":
                {
                    var analytics = await AdminQueries.AnalyticsAsync(db, now, take: null, ct);
                    name = "Learning summary";
                    csv = AdminQueries.Csv(
                        ["Class", "Section", "Instructor", "Students", "Published coursework", "Work expected", "Handed in", "Hand-in rate (%)", "Average score (%)", "Waiting for a grade"],
                        analytics.ByClass.Select(r => new object?[] { r.Name, r.Section, r.Instructor, r.Students, r.Coursework, r.Expected, r.HandedIn, r.SubmissionRate, r.AverageScore, r.AwaitingGrading }));
                    break;
                }
                case "accounts":
                {
                    var rows = await db.UserActivity.AsNoTracking().OrderBy(a => a.Role).ThenBy(a => a.Name).ThenBy(a => a.Id).ToListAsync(ct);
                    name = "LMS accounts";
                    csv = AdminQueries.Csv(
                        ["Name", "ISMS reference", "Role", "First sign-in", "Last sign-in", "Last seen", "Sign-ins"],
                        rows.Select(a => new object?[] { a.Name, a.UserId, a.Role, AdminQueries.LocalTime(a.FirstSeenAt), AdminQueries.LocalTime(a.LastSignInAt), AdminQueries.LocalTime(a.LastSeenAt), a.SignInCount }));
                    break;
                }
                default:
                {
                    var entries = await AdminQueries.Audit(db, null, null, null, first, last)
                        .OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Take(MaxAuditExportRows).ToListAsync(ct);
                    var rows = await AdminQueries.AuditRowsAsync(db, entries, ct);
                    name = "Audit log";
                    csv = AdminQueries.Csv(
                        ["When", "Who", "ISMS reference", "Role", "Category", "Action", "Record", "Record id", "Summary"],
                        rows.Select(r => new object?[] { AdminQueries.LocalTime(r.At), r.ActorName, r.ActorId, r.ActorRole, r.Category, r.Action, r.Target, r.TargetId, r.Summary }));
                    break;
                }
            }

            db.AuditLog.Add(new AuditLogEntry
            {
                ActorId = user.Id, ActorRole = user.Role, Category = AuditCategories.Reports, Action = "downloaded", Target = "Report", TargetId = key,
                Summary = $"Downloaded the {name} report",
            });
            await db.SaveChangesAsync(ct);

            var stamp = AdminQueries.LocalDate(now).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            return TypedResults.File(csv, "text/csv; charset=utf-8", $"lms-{key}-{stamp}.csv");
        }).WithName("AdminReport");

        return app;
    }

    // ---------------------------------------------------------------- settings

    private static async Task<AdminSettingValues> SettingValuesAsync(LmsDbContext db, CancellationToken ct)
    {
        var rows = await db.SystemSettings.AsNoTracking().ToDictionaryAsync(s => s.Key, s => s.Value, ct);
        return new AdminSettingValues(
            rows.GetValueOrDefault(SettingKeys.SchoolName) ?? "",
            rows.GetValueOrDefault(SettingKeys.SupportEmail) ?? "",
            rows.GetValueOrDefault(SettingKeys.SignInNotice) ?? "");
    }

    private static async Task<AdminSettings> SettingsAsync(LmsDbContext db, IServiceProvider services, CancellationToken ct)
    {
        var values = await SettingValuesAsync(db, ct);
        var latest = await db.SystemSettings.AsNoTracking()
            .Select(s => new { At = s.UpdatedAt ?? s.CreatedAt, By = s.UpdatedBy ?? s.CreatedBy })
            .OrderByDescending(s => s.At).FirstOrDefaultAsync(ct);

        var demo = services.GetService<DemoOptions>() is { Enabled: true };
        var isms = services.GetRequiredService<IOptions<IsmsOptions>>().Value;
        var auth = services.GetRequiredService<IOptions<AuthOptions>>().Value;
        var sync = services.GetRequiredService<IOptions<SyncOptions>>().Value;
        // Set where the LMS API is hosted. No address, key or password is ever listed here.
        AdminServerSetting[] server =
        [
            new("School records", demo ? "Built-in practice school (Demo mode)" : isms.UsesGateway ? "ISMS, through the school's gateway" : "Stand-in ISMS API",
                "Where students, staff, subjects, classes and terms are read from."),
            new("Time zone", LatePenalty.Zone.Id, "Used for due dates, late work and the days on the dashboard."),
            new("Sign out after no activity", $"{Math.Max(1, auth.IdleMinutes)} minutes", "A signed-in person is signed out after this long without a request."),
            new("Longest session", $"{Math.Max(1, auth.MaxHours)} hours", "Everyone signs in again after this long, however active."),
            new("Class sync", demo || !sync.Enabled ? "Off" : $"Every {Math.Max(1, sync.IntervalMinutes)} minutes", "How often classes and class lists are copied from ISMS."),
            new("ISMS data kept for", $"{Math.Max(1, isms.CacheTtlSeconds) / 60.0:0.#} minutes", "How long a read from ISMS is reused before the LMS asks again."),
        ];
        return new AdminSettings(values, server, latest is null ? null : Utc(latest.At), latest?.By);
    }

    private static class SettingKeys
    {
        public const string SchoolName = "school.name";
        public const string SupportEmail = "support.email";
        public const string SignInNotice = "sign-in.notice";

        public static string Label(string key) => key switch
        {
            SchoolName => "school name",
            SupportEmail => "support email",
            _ => "sign-in notice",
        };
    }

    // ---------------------------------------------------------------- helpers

    private static IReadOnlyList<int> TypesOf(int[] configured, int fallback) => configured.Length > 0 ? configured : [fallback];

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private static IResult BadRequest(string detail) =>
        TypedResults.Problem(statusCode: StatusCodes.Status400BadRequest, title: "Check the request", detail: detail);

    private static IResult? PageError(int? page, int? pageSize) =>
        page is < 1 || pageSize is < 1 or > MaxPageSize ? BadRequest($"page starts at 1 and pageSize is 1 to {MaxPageSize}.") : null;

    /// <summary>An absent date is fine; a present one must be yyyy-MM-dd.</summary>
    private static bool TryDate(string? text, out DateOnly? date)
    {
        date = null;
        if (string.IsNullOrWhiteSpace(text)) return true;
        if (!DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed)) return false;
        date = parsed;
        return true;
    }
}
