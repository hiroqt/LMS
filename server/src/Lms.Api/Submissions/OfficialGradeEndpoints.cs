using Lms.Api.Content;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Submissions;

/// <param name="StudentNo">The school ID number ISMS matches a grade sheet by; null until ISMS sends one.</param>
public sealed record OfficialGradeRow(string StudentId, string? StudentNo, string Name, PeriodGrade Midterm, PeriodGrade Finals, FinalGrade FinalGrade);

/// <param name="UnplacedWork">Published or closed work with no grading period or no component. No grade it could change is given until it has both.</param>
/// <param name="UnplacedAttendance">Attendance records with no grading period.</param>
public sealed record OfficialGradesDto(string ClassId, OfficialGradeRules Rules, int UnplacedWork, int UnplacedAttendance, IReadOnlyList<OfficialGradeRow> Students);

/// <summary>
/// A class's official grades for its own instructor (D-109): Midterm, Finals and the Final Grade
/// of every student on the class list, worked out by <see cref="OfficialGrades"/> each time it is
/// asked for. Nothing is stored, and students cannot read it (D-108).
/// </summary>
public static class OfficialGradeEndpoints
{
    public static IEndpointRouteBuilder MapOfficialGradeEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/classes/{classId}/official-grades").RequireUser()
            .MapGet("", async Task<IResult> (string classId, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
            {
                var (_, denied) = await access.ForGradingAsync(classId, http.CurrentUser(), ct);
                if (denied is not null) return denied;
                var students = await db.IsmsClassStudents.AsNoTracking().Where(s => s.ClassId == classId && s.IsActive)
                    .OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct);
                var inputs = await InputsAsync(db, classId, ct);
                var rows = students.Select(s =>
                {
                    var grades = OfficialGrades.For(s.StudentId, inputs);
                    return new OfficialGradeRow(s.StudentId, s.StudentNo, $"{s.FirstName} {s.LastName}".Trim(), grades.Midterm, grades.Finals, grades.FinalGrade);
                }).ToList();
                return TypedResults.Ok(new OfficialGradesDto(classId, OfficialGrades.Rules,
                    OfficialGrades.UnplacedWorkCount(inputs), OfficialGrades.UnplacedAttendanceCount(inputs), rows));
            }).WithName("GetOfficialGrades");

        return app;
    }

    /// <summary>
    /// Reads what a class's official grades are made of. Work counts once it is published or
    /// closed; scores are the ones the gradebook counts (<see cref="GradebookEndpoints.CountedScoresAsync(LmsDbContext, string, bool, CancellationToken)"/>).
    /// </summary>
    internal static async Task<GradeInputs> InputsAsync(LmsDbContext db, string classId, CancellationToken ct)
    {
        var work = await db.Coursework.AsNoTracking()
            .Where(c => c.ClassId == classId && (c.Status == CourseworkStatus.Published || c.Status == CourseworkStatus.Closed))
            .OrderBy(c => c.Id)
            .Select(c => new { c.Id, c.GradingPeriod, c.GradeComponent }).ToListAsync(ct);
        var ids = work.Select(c => c.Id).ToList();
        var counts = ids.ToHashSet();
        var scores = (await GradebookEndpoints.CountedScoresAsync(db, classId, forStudent: false, ct))
            .Where(s => counts.Contains(s.CourseworkId))
            .ToDictionary(s => (s.StudentId, s.CourseworkId), s => s.Percent);
        var excused = (await db.CourseworkExceptions.AsNoTracking().Where(e => ids.Contains(e.CourseworkId) && e.Excused)
            .Select(e => new { e.StudentId, e.CourseworkId }).ToListAsync(ct))
            .Select(e => (e.StudentId, e.CourseworkId)).ToHashSet();
        var attendance = await db.AttendanceMonths.AsNoTracking().Include(m => m.Entries).Where(m => m.ClassId == classId).ToListAsync(ct);
        var character = await db.CharacterScores.AsNoTracking().Where(s => s.ClassId == classId).ToListAsync(ct);

        return new GradeInputs(
            // A value this version does not know is treated as not chosen, never guessed.
            work.Select(c => new GradedWork(c.Id, Known(c.GradingPeriod, GradingPeriod.All), Known(c.GradeComponent, GradeComponent.All))).ToList(),
            scores,
            excused,
            attendance.Select(m => new AttendanceRecord(Known(m.GradingPeriod, GradingPeriod.All), m.SchoolDays,
                m.Entries.GroupBy(e => e.StudentId).ToDictionary(g => g.Key, g => g.Sum(e => e.DaysPresent), StringComparer.Ordinal))).ToList(),
            character.Where(s => GradingPeriod.All.Contains(s.GradingPeriod)).GroupBy(s => (s.StudentId, s.GradingPeriod)).ToDictionary(g => g.Key, g => g.First().Score));
    }

    private static string? Known(string? value, IReadOnlyList<string> choices) => value is not null && choices.Contains(value) ? value : null;
}
