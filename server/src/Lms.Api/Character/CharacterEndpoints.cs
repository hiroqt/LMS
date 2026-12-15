using Lms.Api.Content;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Character;

public sealed record CharacterScoreDto(string StudentId, string GradingPeriod, decimal Score);
public sealed record CharacterScoreInput(string? StudentId, decimal? Score);
public sealed record CharacterInput(IReadOnlyList<CharacterScoreInput>? Entries);

/// <summary>
/// Character scores of a class (D-108): one score from 0 to 100 per student and grading period,
/// given by the class's instructor. Recorded only: they are not counted in grades yet, and
/// students do not see them.
/// </summary>
public static class CharacterEndpoints
{
    public const decimal MaxScore = 100;

    public static IEndpointRouteBuilder MapCharacterEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/classes/{classId}/character").RequireUser();

        group.MapGet("", async Task<IResult> (string classId, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var (_, denied) = await access.ForGradingAsync(classId, http.CurrentUser(), ct);
            if (denied is not null) return denied;
            return TypedResults.Ok(await ListAsync(db, classId, ct));
        }).WithName("ListCharacterScores");

        // Students left out keep their saved score; a null score removes one.
        group.MapPut("/{gradingPeriod}", async Task<IResult> (string classId, string gradingPeriod, CharacterInput input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForGradingAsync(classId, user, ct);
            if (denied is not null) return denied;
            if (!GradingPeriod.All.Contains(gradingPeriod)) return ContentEndpoints.NotFound("Grading period");

            var errors = new Errors();
            var roster = (await db.IsmsClassStudents.AsNoTracking().Where(s => s.ClassId == classId && s.IsActive).Select(s => s.StudentId).ToListAsync(ct))
                .ToHashSet(StringComparer.Ordinal);
            var entries = input.Entries ?? [];
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (var i = 0; i < entries.Count; i++)
            {
                var id = entries[i].StudentId?.Trim();
                if (string.IsNullOrEmpty(id) || !roster.Contains(id)) errors.Add($"entries[{i}].studentId", "Choose a student on this class list.");
                else if (!seen.Add(id)) errors.Add($"entries[{i}].studentId", "This student is listed twice.");
                if (entries[i].Score is { } score && (score is < 0 or > MaxScore || decimal.Round(score, 2) != score))
                    errors.Add($"entries[{i}].score", "Enter a score from 0 to 100, with at most 2 decimals.");
            }
            if (errors.Any) return errors.Result();

            var saved = await db.CharacterScores.Where(s => s.ClassId == classId && s.GradingPeriod == gradingPeriod).ToListAsync(ct);
            foreach (var entry in entries)
            {
                var id = entry.StudentId!.Trim();
                var row = saved.SingleOrDefault(s => s.StudentId == id);
                if (entry.Score is not { } score) { if (row is not null) db.CharacterScores.Remove(row); }
                else if (row is not null) row.Score = score;
                else db.CharacterScores.Add(new CharacterScore { ClassId = classId, StudentId = id, GradingPeriod = gradingPeriod, Score = score });
            }
            if (!db.ChangeTracker.HasChanges()) return TypedResults.Ok(await ListAsync(db, classId, ct));

            // Metadata only: which class and period, never whose score or what it is.
            db.AuditLog.Add(new AuditLogEntry
            {
                ActorId = user.Id, ActorRole = user.Role, Category = "grading", Action = saved.Count == 0 ? "recorded" : "updated",
                Target = "Character", TargetId = classId, Summary = $"Character scores saved for {gradingPeriod}",
            });
            try { await db.SaveChangesAsync(ct); }
            // Two first saves of the same period at once: the unique index refuses the second.
            catch (DbUpdateException)
            {
                return TypedResults.Problem(statusCode: StatusCodes.Status409Conflict, title: "These scores were saved by someone else at the same moment. Reload and try again.");
            }
            return TypedResults.Ok(await ListAsync(db, classId, ct));
        }).WithName("SetCharacterScores");

        return app;
    }

    private static async Task<List<CharacterScoreDto>> ListAsync(LmsDbContext db, string classId, CancellationToken ct) =>
        await db.CharacterScores.AsNoTracking().Where(s => s.ClassId == classId).OrderBy(s => s.Id)
            .Select(s => new CharacterScoreDto(s.StudentId, s.GradingPeriod, s.Score)).ToListAsync(ct);
}
