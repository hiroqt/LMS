using Lms.Api.Content;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Submissions;

/// <param name="Average">The class's average standing so far (see <see cref="OfficialGrades.StandingSoFar"/>), in percent; null until a student has one.</param>
/// <param name="PassRate">The percent of students with a standing so far who are at or above the passing grade.</param>
/// <param name="Completion">The percent of work due so far that was handed in (excused work left out).</param>
/// <param name="AttendanceRate">Days present over school days, across every recorded month.</param>
public sealed record ReportSummary(int Students, decimal? Average, decimal? PassRate, decimal? Completion, decimal? AttendanceRate, int AtRisk);

/// <summary>One quiz, exam or assignment. Scores are percents of its points, as the gradebook counts them.</summary>
/// <param name="PassRate">The percent of graded students at or above the passing grade.</param>
/// <param name="Spread">How many graded students scored 0–9%, 10–19%, … 90–100%: ten counts.</param>
/// <param name="NotDue">No work yet, and not due yet.</param>
public sealed record WorkReport(long Id, string Type, string Title, decimal MaxPoints, DateTime? DueAt, bool Closed,
    int Graded, decimal? Average, decimal? Median, decimal? Highest, decimal? Lowest, decimal? PassRate, IReadOnlyList<int> Spread,
    int TurnedIn, int Late, int Missing, int ToGrade, int Excused, int NotDue);

/// <param name="Reasons">Why the student is at risk: <c>below_passing</c>, <c>missing_work</c>, <c>low_attendance</c>. Empty when not.</param>
/// <param name="Standing">The student's standing so far, in percent: not a grade. Null until a quiz, an exam or an output has a score.</param>
public sealed record StudentReport(string StudentId, string Name, decimal? Standing, int Missing, decimal? Attendance, IReadOnlyList<string> Reasons);

public sealed record MonthReport(int Year, int Month, int SchoolDays, decimal? Rate, int Recorded);

/// <param name="PassingGrade">The school's passing grade (D-109), the same for every class.</param>
/// <param name="UnplacedWork">Published or closed work with no grading period or no component. Work with no component is left out of the standing so far.</param>
public sealed record ClassReport(string ClassId, int PassingGrade, int UnplacedWork, ReportSummary Summary, IReadOnlyList<WorkReport> Work, IReadOnlyList<StudentReport> Students, IReadOnlyList<MonthReport> Attendance);

public sealed record ClassReportSummary(string ClassId, string? SubjectCode, string SubjectName, string? SectionName, int PassingGrade, ReportSummary Summary);

/// <summary>
/// A class's report for its instructor (D-078): scores per piece of work, completion, students at
/// risk, and attendance, worked out on the server from the scores the gradebook counts and the
/// official grade's weights and passing grade (D-109), so the two agree.
/// Nothing is stored. Also each of the instructor's classes side by side, to compare sections.
/// </summary>
public static class ReportEndpoints
{
    /// <summary>At risk: 2 or more missing works (D-078). The third reason is a standing so far below the passing grade (D-109).</summary>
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
                    items.Add(new ClassReportSummary(room.Id, room.SubjectCode, room.SubjectName, room.SectionName, report.PassingGrade, report.Summary));
                }
                return TypedResults.Ok(items);
            }).WithName("ListMyClassReports");

        return app;
    }

    private static IResult OnlyInstructors() =>
        TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only the class's instructor can see its report.");

    internal static async Task<ClassReport> BuildAsync(LmsDbContext db, string classId, DateTime now, CancellationToken ct)
    {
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
        // The scores, attendance and character the official grade is made of; the standing so far uses its weights.
        var inputs = await OfficialGradeEndpoints.InputsAsync(db, classId, ct);
        var scores = inputs.Scores;
        const int passing = OfficialGrades.PassingGrade;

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
                    if (!scores.ContainsKey((student.StudentId, c.Id))) toGrade++;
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

            var percents = students.Select(s => scores.TryGetValue((s.StudentId, c.Id), out var p) ? p : (decimal?)null).OfType<decimal>().Order().ToList();
            var spread = new int[10];
            foreach (var p in percents) spread[Math.Clamp((int)(p / 10), 0, 9)]++;
            workReports.Add(new WorkReport(c.Id, c.Type, c.Title, c.MaxPoints, c.DueAt, c.Status == CourseworkStatus.Closed,
                percents.Count, Round(percents.Count == 0 ? null : percents.Average()), Round(Median(percents)),
                Round(percents.Count == 0 ? null : percents[^1]), Round(percents.Count == 0 ? null : percents[0]),
                Round(percents.Count == 0 ? null : 100m * percents.Count(p => p >= passing) / percents.Count), spread,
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

        var studentReports = students.Select(student =>
        {
            var id = student.StudentId;
            var standing = OfficialGrades.StandingSoFar(id, inputs);
            var reasons = new List<string>();
            if (standing is { } soFar && soFar < passing) reasons.Add(BelowPassing);
            if (missingByStudent[id] >= MissingForRisk) reasons.Add(MissingWork);
            if (attendance[id] is { } rate && rate < AttendanceForRisk) reasons.Add(LowAttendance);
            return new StudentReport(id, $"{student.FirstName} {student.LastName}".Trim(), standing, missingByStudent[id], Round(attendance[id]), reasons);
        }).ToList();

        var overalls = studentReports.Select(r => r.Standing).OfType<decimal>().ToList();
        var rates = attendance.Values.OfType<decimal>().ToList();
        var present = months.Where(m => m.SchoolDays > 0).SelectMany(m => m.Entries.Where(e => roster.Contains(e.StudentId)).Select(e => (Present: Math.Min(e.DaysPresent, m.SchoolDays), m.SchoolDays))).ToList();
        var summary = new ReportSummary(
            students.Count,
            Round(overalls.Count == 0 ? null : overalls.Average()),
            Round(overalls.Count == 0 ? null : 100m * overalls.Count(o => o >= passing) / overalls.Count),
            Round(dueSoFar == 0 ? null : 100m * handedInDue / dueSoFar),
            Round(present.Sum(p => p.SchoolDays) == 0 ? null : 100m * present.Sum(p => p.Present) / present.Sum(p => p.SchoolDays)),
            studentReports.Count(s => s.Reasons.Count > 0));
        return new ClassReport(classId, passing, OfficialGrades.UnplacedWorkCount(inputs), summary, workReports, studentReports, monthReports);
    }

    private static decimal? Median(List<decimal> sorted) => sorted.Count == 0 ? null
        : sorted.Count % 2 == 1 ? sorted[sorted.Count / 2] : (sorted[sorted.Count / 2 - 1] + sorted[sorted.Count / 2]) / 2;

    private static decimal? Round(decimal? value) => value is { } v ? Math.Round(v, 1) : null;
}
