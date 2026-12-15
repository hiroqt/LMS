using Lms.Api.Content;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Submissions;

/// <param name="Average">The class's average overall grade, in percent; null until a student has one.</param>
/// <param name="PassRate">The percent of students with an overall grade who are at or above the passing score.</param>
/// <param name="Completion">The percent of work due so far that was handed in (excused work left out).</param>
/// <param name="AttendanceRate">Days present over school days, across every recorded month.</param>
public sealed record ReportSummary(int Students, decimal? Average, decimal? PassRate, decimal? Completion, decimal? AttendanceRate, int AtRisk);

/// <summary>One quiz, exam or assignment. Scores are percents of its points, as the gradebook counts them.</summary>
/// <param name="Spread">How many graded students scored 0–9%, 10–19%, … 90–100%: ten counts.</param>
/// <param name="NotDue">No work yet, and not due yet.</param>
public sealed record WorkReport(long Id, string Type, string Title, decimal MaxPoints, DateTime? DueAt, bool Closed,
    int Graded, decimal? Average, decimal? Median, decimal? Highest, decimal? Lowest, decimal? PassRate, IReadOnlyList<int> Spread,
    int TurnedIn, int Late, int Missing, int ToGrade, int Excused, int NotDue);

/// <param name="Reasons">Why the student is at risk: <c>below_passing</c>, <c>missing_work</c>, <c>low_attendance</c>. Empty when not.</param>
public sealed record StudentReport(string StudentId, string Name, decimal? Overall, int Missing, decimal? Attendance, IReadOnlyList<string> Reasons);

public sealed record MonthReport(int Year, int Month, int SchoolDays, decimal? Rate, int Recorded);

public sealed record ClassReport(string ClassId, int PassingScore, ReportSummary Summary, IReadOnlyList<WorkReport> Work, IReadOnlyList<StudentReport> Students, IReadOnlyList<MonthReport> Attendance);

public sealed record ClassReportSummary(string ClassId, string? SubjectCode, string SubjectName, string? SectionName, int PassingScore, ReportSummary Summary);

/// <summary>
/// A class's report for its instructor (D-078): scores per piece of work, completion, students at
/// risk, and attendance, worked out on the server from the gradebook's own rules, so the two agree.
/// Nothing is stored. Also each of the instructor's classes side by side, to compare sections.
/// </summary>
public static class ReportEndpoints
{
    /// <summary>At risk: 2 or more missing works (D-078).</summary>
    public const int MissingForRisk = 2;
    /// <summary>At risk: attendance under 80% (D-078).</summary>
    public const decimal AttendanceForRisk = 80;

    public const string BelowPassing = "below_passing";
    public const string MissingWork = "missing_work";
    public const string LowAttendance = "low_attendance";

    public static IEndpointRouteBuilder MapReportEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/classes/{classId}/report").RequireUser()
            .MapGet("", async Task<IResult> (string classId, HttpContext http, ClassAccess access, LmsDbContext db, TimeProvider time, CancellationToken ct) =>
            {
                var user = http.CurrentUser();
                if (!user.IsInstructor) return OnlyInstructors();
                var (room, denied) = await access.ForGradingAsync(classId, user, ct);
                if (denied is not null) return denied;
                return TypedResults.Ok(await BuildAsync(db, room!.Id, time.GetUtcNow().UtcDateTime, ct));
            }).WithName("GetClassReport");

        app.MapGroup("/api/me/class-reports").RequireUser()
            .MapGet("", async Task<IResult> (HttpContext http, LmsDbContext db, TimeProvider time, CancellationToken ct) =>
            {
                var user = http.CurrentUser();
                if (!user.IsInstructor) return OnlyInstructors();
                var rooms = await db.IsmsClasses.AsNoTracking().Where(c => c.InstructorId == user.Id && c.IsActive)
                    .OrderBy(c => c.SubjectName).ThenBy(c => c.SectionName).ToListAsync(ct);
                var now = time.GetUtcNow().UtcDateTime;
                var items = new List<ClassReportSummary>();
                foreach (var room in rooms)
                {
                    var report = await BuildAsync(db, room.Id, now, ct);
                    items.Add(new ClassReportSummary(room.Id, room.SubjectCode, room.SubjectName, room.SectionName, report.PassingScore, report.Summary));
                }
                return TypedResults.Ok(items);
            }).WithName("ListMyClassReports");

        return app;
    }

    private static IResult OnlyInstructors() =>
        TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only the class's instructor can see its report.");

    internal static async Task<ClassReport> BuildAsync(LmsDbContext db, string classId, DateTime now, CancellationToken ct)
    {
        var settings = await GradebookEndpoints.SettingsAsync(db, classId, ct);
        var students = await db.IsmsClassStudents.AsNoTracking().Where(s => s.ClassId == classId && s.IsActive)
            .OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct);
        var roster = students.Select(s => s.StudentId).ToHashSet(StringComparer.Ordinal);
        var work = await db.Coursework.AsNoTracking()
            .Where(c => c.ClassId == classId && (c.Status == CourseworkStatus.Published || c.Status == CourseworkStatus.Closed))
            .ToListAsync(ct);
        work = work.OrderBy(c => c.DueAt ?? DateTime.MaxValue).ThenBy(c => c.Id).ToList();
        var ids = work.Select(c => c.Id).ToList();
        var submissions = (await db.Submissions.AsNoTracking().Where(s => ids.Contains(s.CourseworkId)).ToListAsync(ct))
            .Where(s => roster.Contains(s.StudentId)).ToLookup(s => (s.CourseworkId, s.StudentId));
        var exceptions = (await db.CourseworkExceptions.AsNoTracking().Where(e => ids.Contains(e.CourseworkId)).ToListAsync(ct))
            .ToDictionary(e => (e.CourseworkId, e.StudentId));
        var scores = (await GradebookEndpoints.CountedScoresAsync(db, classId, forStudent: false, ct))
            .Where(s => roster.Contains(s.StudentId)).ToDictionary(s => (s.CourseworkId, s.StudentId), s => s.Percent);
        var rows = await GradebookEndpoints.RowsAsync(db, classId, settings, students, forStudent: false, ct);

        var missingByStudent = students.ToDictionary(s => s.StudentId, _ => 0, StringComparer.Ordinal);
        int dueSoFar = 0, handedInDue = 0;
        var workReports = new List<WorkReport>();
        foreach (var c in work)
        {
            int turnedIn = 0, late = 0, missing = 0, toGrade = 0, excused = 0, notDue = 0;
            foreach (var student in students)
            {
                var exception = exceptions.GetValueOrDefault((c.Id, student.StudentId));
                if (exception?.Excused == true) { excused++; continue; }
                var due = StudentDates.For(c, exception).DueAt;
                var pastDue = c.Status == CourseworkStatus.Closed || (due is { } d && now > d);
                var mine = submissions[(c.Id, student.StudentId)].ToList();
                var handedIn = mine.Where(s => GradingRules.IsHandedIn(s) && !GradingRules.IsNotHandedIn(s)).ToList();
                if (handedIn.Count > 0)
                {
                    turnedIn++;
                    if (due is { } dueAt && handedIn.Min(s => s.SubmittedAt) > dueAt) late++;
                    if (!scores.ContainsKey((c.Id, student.StudentId))) toGrade++;
                    if (pastDue) { dueSoFar++; handedInDue++; }
                }
                // Nothing handed in: missing once it is due, or once the instructor recorded a "not handed in" grade (D-036).
                else if (pastDue || mine.Any(GradingRules.IsNotHandedIn))
                {
                    missing++;
                    missingByStudent[student.StudentId]++;
                    dueSoFar++;
                }
                else notDue++;
            }

            var percents = students.Select(s => scores.TryGetValue((c.Id, s.StudentId), out var p) ? p : (decimal?)null).OfType<decimal>().Order().ToList();
            var spread = new int[10];
            foreach (var p in percents) spread[Math.Clamp((int)(p / 10), 0, 9)]++;
            workReports.Add(new WorkReport(c.Id, c.Type, c.Title, c.MaxPoints, c.DueAt, c.Status == CourseworkStatus.Closed,
                percents.Count, Round(percents.Count == 0 ? null : percents.Average()), Round(Median(percents)),
                Round(percents.Count == 0 ? null : percents[^1]), Round(percents.Count == 0 ? null : percents[0]),
                Round(percents.Count == 0 ? null : 100m * percents.Count(p => p >= settings.PassingScore) / percents.Count), spread,
                turnedIn, late, missing, toGrade, excused, notDue));
        }

        // Attendance: days present over school days, per month and per student, across recorded months.
        var months = await db.AttendanceMonths.AsNoTracking().Include(m => m.Entries).Where(m => m.ClassId == classId)
            .OrderBy(m => m.Year).ThenBy(m => m.Month).ToListAsync(ct);
        // A month split between Midterm and Finals has two records (D-108); the report shows the whole month once.
        var monthReports = months.GroupBy(m => (m.Year, m.Month)).Select(group =>
        {
            var entries = group.Where(m => m.SchoolDays > 0)
                .SelectMany(m => m.Entries.Where(e => roster.Contains(e.StudentId)).Select(e => (e.StudentId, Present: Math.Min(e.DaysPresent, m.SchoolDays), m.SchoolDays))).ToList();
            decimal? rate = entries.Count == 0 ? null : 100m * entries.Sum(e => e.Present) / entries.Sum(e => e.SchoolDays);
            return new MonthReport(group.Key.Year, group.Key.Month, group.Sum(m => m.SchoolDays), Round(rate), entries.Select(e => e.StudentId).Distinct().Count());
        }).ToList();
        var attendance = students.ToDictionary(s => s.StudentId, s =>
        {
            var recorded = months.Where(m => m.SchoolDays > 0).SelectMany(m => m.Entries.Where(e => e.StudentId == s.StudentId).Select(e => (Present: Math.Min(e.DaysPresent, m.SchoolDays), m.SchoolDays))).ToList();
            var days = recorded.Sum(r => r.SchoolDays);
            return days == 0 ? (decimal?)null : 100m * recorded.Sum(r => r.Present) / days;
        }, StringComparer.Ordinal);

        var studentReports = rows.Select(row =>
        {
            var reasons = new List<string>();
            if (row.Overall is { } overall && overall < settings.PassingScore) reasons.Add(BelowPassing);
            if (missingByStudent[row.StudentId] >= MissingForRisk) reasons.Add(MissingWork);
            if (attendance[row.StudentId] is { } rate && rate < AttendanceForRisk) reasons.Add(LowAttendance);
            return new StudentReport(row.StudentId, row.Name, row.Overall, missingByStudent[row.StudentId], Round(attendance[row.StudentId]), reasons);
        }).ToList();

        var overalls = rows.Select(r => r.Overall).OfType<decimal>().ToList();
        var rates = attendance.Values.OfType<decimal>().ToList();
        var present = months.Where(m => m.SchoolDays > 0).SelectMany(m => m.Entries.Where(e => roster.Contains(e.StudentId)).Select(e => (Present: Math.Min(e.DaysPresent, m.SchoolDays), m.SchoolDays))).ToList();
        var summary = new ReportSummary(
            students.Count,
            Round(overalls.Count == 0 ? null : overalls.Average()),
            Round(overalls.Count == 0 ? null : 100m * overalls.Count(o => o >= settings.PassingScore) / overalls.Count),
            Round(dueSoFar == 0 ? null : 100m * handedInDue / dueSoFar),
            Round(present.Sum(p => p.SchoolDays) == 0 ? null : 100m * present.Sum(p => p.Present) / present.Sum(p => p.SchoolDays)),
            studentReports.Count(s => s.Reasons.Count > 0));
        return new ClassReport(classId, settings.PassingScore, summary, workReports, studentReports, monthReports);
    }

    private static decimal? Median(List<decimal> sorted) => sorted.Count == 0 ? null
        : sorted.Count % 2 == 1 ? sorted[sorted.Count / 2] : (sorted[sorted.Count / 2 - 1] + sorted[sorted.Count / 2]) / 2;

    private static decimal? Round(decimal? value) => value is { } v ? Math.Round(v, 1) : null;
}
