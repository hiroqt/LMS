using Lms.Api.Content;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;
using CourseworkRow = Lms.Api.Data.Coursework;

namespace Lms.Api.Submissions;

/// <summary>
/// A class's grade weights and each student's standing, with the prototype's rules: averages use
/// graded work only (latest graded assignment submission, highest graded exam attempt), and the
/// overall appears only once every category with weight above zero has a grade. Phase 3 replaces
/// the two fixed categories with teacher-defined grade components.
/// </summary>
public static class GradebookEndpoints
{
    public static IEndpointRouteBuilder MapGradebookEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/classes/{classId}/gradebook").RequireUser();

        group.MapGet("", async Task<IResult> (string classId, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = user.IsInstructor ? await access.ForGradingAsync(classId, user, ct) : await access.ForReadAsync(classId, user, ct);
            if (denied is not null) return denied;
            var settings = await SettingsAsync(db, classId, ct);
            var students = await db.IsmsClassStudents.AsNoTracking().Where(s => s.ClassId == classId && s.IsActive)
                .Where(s => user.IsInstructor || s.StudentId == user.Id)
                .OrderBy(s => s.LastName).ThenBy(s => s.FirstName).ToListAsync(ct);
            var rows = await RowsAsync(db, classId, settings, students, forStudent: !user.IsInstructor, ct);
            return TypedResults.Ok(new GradebookDto(settings.ActivityWeight, settings.ExamWeight, settings.PassingScore, rows));
        }).WithName("GetGradebook");

        group.MapPut("", async Task<IResult> (string classId, GradebookSettingsInput input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var errors = new Errors();
            if (input.ActivityWeight is not (>= 0 and <= 100)) errors.Add("activityWeight", "Use 0 to 100.");
            if (input.ExamWeight is not (>= 0 and <= 100)) errors.Add("examWeight", "Use 0 to 100.");
            if (input.PassingScore is not (>= 0 and <= 100)) errors.Add("passingScore", "Use 0 to 100.");
            if (!errors.Any && input.ActivityWeight + input.ExamWeight != 100)
                errors.Add("examWeight", $"Activity and exam weights add up to {input.ActivityWeight + input.ExamWeight}%; they must add up to 100%.");
            if (errors.Any) return errors.Result();

            var row = await db.GradebookSettings.SingleOrDefaultAsync(g => g.ClassId == classId, ct);
            if (row is null) { row = new GradebookSetting { ClassId = classId }; db.GradebookSettings.Add(row); }
            row.ActivityWeight = input.ActivityWeight!.Value;
            row.ExamWeight = input.ExamWeight!.Value;
            row.PassingScore = input.PassingScore!.Value;
            await ContentEndpoints.SaveWithAuditAsync(db, user, null, "updated", "Gradebook", () => 0, ct, "grading");
            return TypedResults.Ok(new GradebookDto(row.ActivityWeight, row.ExamWeight, row.PassingScore, []));
        }).WithName("UpdateGradebookSettings");

        return app;
    }

    internal static async Task<GradebookSetting> SettingsAsync(LmsDbContext db, string classId, CancellationToken ct) =>
        await db.GradebookSettings.AsNoTracking().SingleOrDefaultAsync(g => g.ClassId == classId, ct) ?? new GradebookSetting { ClassId = classId };

    /// <summary>The score that counts for one student and one piece of work, in percent of its points.</summary>
    internal sealed record CountedScore(string StudentId, long CourseworkId, string Type, decimal Percent);

    /// <summary>
    /// For each student and piece of work, the score the gradebook counts: after any late penalty,
    /// the latest graded assignment submission or the highest graded exam attempt; excused work is
    /// left out (D-062). The class report (D-078) uses the same scores, so the two always agree.
    /// </summary>
    /// <param name="forStudent">The student's own view: a grade held until it is returned is not counted, so the average can't give it away (D-054).</param>
    internal static Task<List<CountedScore>> CountedScoresAsync(LmsDbContext db, string classId, bool forStudent, CancellationToken ct) =>
        CountedScoresAsync(db, db.Coursework.Where(c => c.ClassId == classId), forStudent, ct);

    /// <summary>The same scores for any set of coursework (the admin's school-wide figures use every class ISMS still offers).</summary>
    internal static async Task<List<CountedScore>> CountedScoresAsync(LmsDbContext db, IQueryable<CourseworkRow> scope, bool forStudent, CancellationToken ct)
    {
        var rows = await (
            from s in db.Submissions
            join c in scope on s.CourseworkId equals c.Id
            join g in db.Grades on s.Id equals g.SubmissionId
            where c.Status != CourseworkStatus.Archived && (s.Status == SubmissionStatus.Graded || s.Status == SubmissionStatus.Returned)
                && (!forStudent || c.Type != CourseworkType.Assignment || c.GradeRelease != GradeRelease.Returned || s.Status == SubmissionStatus.Returned)
            select new { s.StudentId, s.CourseworkId, s.AttemptNumber, s.SubmittedAt, g.Points, g.PenaltyWaived }).ToListAsync(ct);
        var courseworkIds = rows.Select(r => r.CourseworkId).Distinct().ToList();
        var coursework = await db.Coursework.AsNoTracking().Where(c => courseworkIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        var exceptions = (await db.CourseworkExceptions.AsNoTracking().Where(e => courseworkIds.Contains(e.CourseworkId)).ToListAsync(ct))
            .ToDictionary(e => (e.CourseworkId, e.StudentId));
        // The score that counts is the one after any late penalty; excused work is left out altogether (D-062).
        var graded = rows.Select(r =>
        {
            var c = coursework[r.CourseworkId];
            var exception = exceptions.GetValueOrDefault((r.CourseworkId, r.StudentId));
            var penalty = LatePenalty.Percent(c, LatePenalty.DaysLate(StudentDates.For(c, exception).DueAt, r.SubmittedAt), r.PenaltyWaived);
            return new { r.StudentId, r.CourseworkId, c.Type, c.MaxPoints, r.AttemptNumber, Points = LatePenalty.Apply(r.Points, penalty), Excused = exception?.Excused == true };
        }).Where(r => !r.Excused).ToList();

        // Assignments: the latest graded submission. Exams: the highest graded attempt.
        return graded.GroupBy(g => (g.StudentId, g.CourseworkId)).Select(x =>
        {
            var first = x.First();
            var percent = first.Type == CourseworkType.Assignment
                ? Percent(x.OrderByDescending(g => g.AttemptNumber).First().Points, first.MaxPoints)
                : x.Max(g => Percent(g.Points, g.MaxPoints));
            return new CountedScore(first.StudentId, first.CourseworkId, first.Type, percent);
        }).ToList();
    }

    /// <summary>The weighted overall, or null until every category with weight above zero has a grade.</summary>
    internal static decimal? Overall(GradebookSetting settings, CategoryAverage activities, CategoryAverage exams) =>
        (settings.ActivityWeight > 0 && activities.Average is null) || (settings.ExamWeight > 0 && exams.Average is null) || settings.ActivityWeight + settings.ExamWeight == 0
            ? null
            : Math.Round(((activities.Average ?? 0) * settings.ActivityWeight + (exams.Average ?? 0) * settings.ExamWeight) / (settings.ActivityWeight + settings.ExamWeight), 2);

    /// <param name="forStudent">See <see cref="CountedScoresAsync"/>.</param>
    internal static async Task<List<GradebookRow>> RowsAsync(LmsDbContext db, string classId, GradebookSetting settings, List<IsmsClassStudent> students, bool forStudent, CancellationToken ct)
    {
        var scores = await CountedScoresAsync(db, classId, forStudent, ct);
        return students.Select(student =>
        {
            var mine = scores.Where(g => g.StudentId == student.StudentId).ToList();
            var a = Average(mine.Where(g => g.Type == CourseworkType.Assignment).Select(g => g.Percent).ToList());
            var e = Average(mine.Where(g => g.Type == CourseworkType.Exam).Select(g => g.Percent).ToList());
            var overall = Overall(settings, a, e);
            return new GradebookRow(student.StudentId, $"{student.FirstName} {student.LastName}".Trim(), a, e, overall, overall is null ? null : overall >= settings.PassingScore);
        }).ToList();
    }

    private static decimal Percent(decimal points, decimal max) => max <= 0 ? 0 : points / max * 100;

    private static CategoryAverage Average(List<decimal> values) =>
        new(values.Count, values.Count == 0 ? null : Math.Round(values.Average(), 2));
}
