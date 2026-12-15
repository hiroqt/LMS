using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Tests;

/// <summary>Character scores (D-108): one per student and grading period, for the class's instructor only.</summary>
public sealed class CharacterTests : IDisposable
{
    private readonly LmsApiFactory _factory = new();
    public void Dispose() => _factory.Dispose();

    // Fictional records only.
    private const string Teacher = "EMP-1";
    private const string Lia = "STU-1";
    private const string Max = "STU-2";
    private const string Dropped = "STU-3";
    private const string Base = "/api/classes/class-a/character";

    private async Task SeedAsync() => await _factory.WithDbAsync(async db =>
    {
        db.IsmsClasses.Add(new IsmsClass { Id = "class-a", ScheduleId = "SCH-1", SubjectName = "Database Systems 1", InstructorId = Teacher, InstructorName = "Ana Reyes", IsActive = true });
        db.IsmsClassStudents.AddRange(
            new IsmsClassStudent { ClassId = "class-a", StudentId = Lia, EnrollmentId = "E-1", StudentNo = "2026-0001", FirstName = "Lia", LastName = "Abad", IsActive = true },
            new IsmsClassStudent { ClassId = "class-a", StudentId = Max, EnrollmentId = "E-2", FirstName = "Max", LastName = "Bautista", IsActive = true },
            new IsmsClassStudent { ClassId = "class-a", StudentId = Dropped, EnrollmentId = "E-3", FirstName = "Mia", LastName = "Cruz", IsActive = false });
        return await db.SaveChangesAsync();
    });

    private HttpClient As(string id, string role)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(DemoIdentity.UserHeader, id);
        client.DefaultRequestHeaders.Add(DemoIdentity.RoleHeader, role);
        return client;
    }

    private HttpClient Instructor => As(Teacher, CurrentUser.Instructor);

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    private static object Scores(params (string Id, decimal? Score)[] entries) => new { entries = entries.Select(e => new { studentId = e.Id, score = e.Score }).ToArray() };

    private static (string, string, decimal)[] Read(JsonElement list) =>
        list.EnumerateArray().Select(s => (s.GetProperty("studentId").GetString()!, s.GetProperty("gradingPeriod").GetString()!, s.GetProperty("score").GetDecimal())).ToArray();

    [Fact]
    public async Task Each_student_has_one_score_per_period_that_can_be_changed_or_removed()
    {
        await SeedAsync();
        Assert.Equal(HttpStatusCode.OK, (await Instructor.PutAsJsonAsync($"{Base}/midterm", Scores((Lia, 95), (Max, 88.5m)))).StatusCode);
        await Instructor.PutAsJsonAsync($"{Base}/finals", Scores((Lia, 100)));

        // Lia's Midterm score changes, Max's is removed, and Finals is untouched.
        var changed = await Json(await Instructor.PutAsJsonAsync($"{Base}/midterm", Scores((Lia, 0), (Max, null))));
        Assert.Equal([(Lia, "midterm", 0m), (Lia, "finals", 100m)], Read(changed));
        Assert.Equal(Read(changed), Read(await Json(await Instructor.GetAsync(Base))));

        // Who and which period, never a score or a student.
        var audit = await _factory.WithDbAsync(db => db.AuditLog.OrderBy(a => a.Id).ToListAsync());
        Assert.Equal(["recorded", "recorded", "updated"], audit.Select(a => a.Action).ToArray());
        Assert.Equal((Teacher, "grading", "class-a", "Character scores saved for midterm"), (audit[2].ActorId, audit[2].Category, audit[2].TargetId, audit[2].Summary));
        Assert.Equal(Teacher, await _factory.WithDbAsync(db => db.CharacterScores.Where(s => s.GradingPeriod == "midterm").Select(s => s.UpdatedBy).SingleAsync()));
    }

    [Fact]
    public async Task Scores_are_0_to_100_for_students_on_the_class_list()
    {
        await SeedAsync();
        var bad = await Instructor.PutAsJsonAsync($"{Base}/midterm", Scores((Lia, 100.5m), (Max, -1), (Dropped, 90), (Lia, 90.125m)));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal(["entries[0].score", "entries[1].score", "entries[2].studentId", "entries[3].score", "entries[3].studentId"],
            (await Json(bad)).GetProperty("errors").EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal(HttpStatusCode.NotFound, (await Instructor.PutAsJsonAsync($"{Base}/prelim", Scores((Lia, 90)))).StatusCode);
        Assert.Equal(0, await _factory.WithDbAsync(db => db.CharacterScores.CountAsync()));
    }

    [Fact]
    public async Task Only_the_classs_instructor_reads_or_sets_them()
    {
        await SeedAsync();
        await Instructor.PutAsJsonAsync($"{Base}/midterm", Scores((Lia, 95)));
        foreach (var (client, status) in new[] { (As(Lia, CurrentUser.Student), HttpStatusCode.Forbidden), (As("EMP-2", CurrentUser.Instructor), HttpStatusCode.NotFound) })
        {
            Assert.Equal(status, (await client.GetAsync(Base)).StatusCode);
            Assert.Equal(status, (await client.PutAsJsonAsync($"{Base}/midterm", Scores((Lia, 100)))).StatusCode);
        }

        // The overview carries scores and school ID numbers to the instructor, and neither to a student.
        var ana = await Instructor.GetFromJsonAsync<JsonElement>("/api/me/overview");
        Assert.Equal([(Lia, "midterm", 95m)], Read(ana.GetProperty("characterScores")));
        var numbers = ana.GetProperty("students").EnumerateArray().Select(s => s.GetProperty("studentNo").GetString() ?? "none").ToArray();
        Assert.Equal(["2026-0001", "none"], numbers);
        var lia = await As(Lia, CurrentUser.Student).GetAsync("/api/me/overview");
        Assert.Equal(0, (await Json(lia)).GetProperty("characterScores").GetArrayLength());
        Assert.DoesNotContain("2026-0001", await lia.Content.ReadAsStringAsync());
    }
}
