using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Tests;

/// <summary>
/// GET /api/classes/{classId}/official-grades (D-109): a seeded class with every number worked
/// out by hand, and who may read it. Fictional records only.
/// </summary>
public sealed class OfficialGradeApiTests : IDisposable
{
    private readonly LmsApiFactory _factory = new();
    public void Dispose() => _factory.Dispose();

    private const string Teacher = "EMP-1";
    private const string OtherTeacher = "EMP-2";
    private const string Lia = "STU-1";
    private const string Max = "STU-2";
    private const string Dropped = "STU-3";
    private const string Url = "/api/classes/class-a/official-grades";
    private DateTime Now => _factory.Time.Now.UtcDateTime;
    private long _finalExam;

    private HttpClient As(string id, string role)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(DemoIdentity.UserHeader, id);
        client.DefaultRequestHeaders.Add(DemoIdentity.RoleHeader, role);
        return client;
    }

    private HttpClient Instructor => As(Teacher, CurrentUser.Instructor);

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {text}");
        return JsonDocument.Parse(text).RootElement;
    }

    /// <summary>
    /// Class A. Lia is the plan's worked example; Max shows the rules around it.
    /// Midterm:
    /// - Midterm exam (50 points): Lia 30 then 40, the highest counts (80%). Max 45 (90%).
    /// - Quiz 1 (10): Lia 9 (90%), Max 8 (80%). Quiz 2 (20): Lia 18 (90%), Max excused.
    /// - Project (20, due 3 days ago, 10% a day late): Lia 17 on time (85%). Max 20 two days late (80%).
    /// - Attendance: September 15 days (Lia 14, Max 15) and October's first 5 (Lia 5, Max 3). Character: Lia 100, Max 80.
    /// Finals:
    /// - Final exam (100): Lia 70. Max nothing. Quiz 3 (10): Lia 8 (80%), Max 10.
    /// - Portfolio (50, closed): Lia 39 (78%). Max a "not handed in" 0.
    /// - Attendance: October's other 10 days (Lia 9, Max 10) and November 10 (Lia 9, Max 10). Character: Lia 100, Max none.
    /// A draft and an archived piece of work that count for nothing, and a dropped student.
    /// </summary>
    private async Task SeedAsync() => _finalExam = await _factory.WithDbAsync(async db =>
    {
        db.IsmsClasses.Add(new IsmsClass { Id = "class-a", ScheduleId = "SCH-1", SubjectName = "Database Systems 1", InstructorId = Teacher, InstructorName = "Ana Reyes", IsActive = true });
        db.IsmsClassStudents.AddRange(
            new IsmsClassStudent { ClassId = "class-a", StudentId = Max, EnrollmentId = "E-2", FirstName = "Max", LastName = "Bautista", IsActive = true },
            new IsmsClassStudent { ClassId = "class-a", StudentId = Lia, EnrollmentId = "E-1", StudentNo = "2026-0001", FirstName = "Lia", LastName = "Abad", IsActive = true },
            new IsmsClassStudent { ClassId = "class-a", StudentId = Dropped, EnrollmentId = "E-3", FirstName = "Mia", LastName = "Cruz", IsActive = false });
        var module = new Module { ClassId = "class-a", Title = "Unit 1" };
        db.Modules.Add(module);
        await db.SaveChangesAsync();

        Data.Coursework Work(string title, string type, decimal points, string? period, string? component, string status = CourseworkStatus.Published) =>
            new() { ClassId = "class-a", ModuleId = module.Id, Type = type, Title = title, MaxPoints = points, GradingPeriod = period, GradeComponent = component, Status = status };
        var midtermExam = Work("Midterm exam", CourseworkType.Exam, 50, GradingPeriod.Midterm, GradeComponent.TermExam);
        var quiz1 = Work("Quiz 1", CourseworkType.Exam, 10, GradingPeriod.Midterm, GradeComponent.Quiz);
        var quiz2 = Work("Quiz 2", CourseworkType.Exam, 20, GradingPeriod.Midterm, GradeComponent.Quiz);
        var project = Work("Project", CourseworkType.Assignment, 20, GradingPeriod.Midterm, GradeComponent.Output);
        (project.DueAt, project.AllowLate, project.LatePenaltyPercentPerDay) = (Now.AddDays(-3), true, 10);
        var finalExam = Work("Final exam", CourseworkType.Exam, 100, GradingPeriod.Finals, GradeComponent.TermExam);
        var quiz3 = Work("Quiz 3", CourseworkType.Exam, 10, GradingPeriod.Finals, GradeComponent.Quiz);
        var portfolio = Work("Portfolio", CourseworkType.Assignment, 50, GradingPeriod.Finals, GradeComponent.Output, CourseworkStatus.Closed);
        var draft = Work("Draft essay", CourseworkType.Assignment, 10, GradingPeriod.Midterm, GradeComponent.Output, CourseworkStatus.Draft);
        var archived = Work("Old quiz", CourseworkType.Exam, 10, null, null, CourseworkStatus.Archived);
        db.Coursework.AddRange(midtermExam, quiz1, quiz2, project, finalExam, quiz3, portfolio, draft, archived);
        await db.SaveChangesAsync();

        Submission Handed(Data.Coursework c, string student, DateTime? at = null, int attempt = 1) =>
            new() { CourseworkId = c.Id, StudentId = student, AttemptNumber = attempt, Status = SubmissionStatus.Graded, StartedAt = at ?? Now.AddDays(-10), SubmittedAt = at ?? Now.AddDays(-10) };
        var graded = new (Submission Row, decimal Points)[]
        {
            (Handed(midtermExam, Lia), 30), (Handed(midtermExam, Lia, attempt: 2), 40), (Handed(midtermExam, Max), 45),
            (Handed(quiz1, Lia), 9), (Handed(quiz1, Max), 8),
            (Handed(quiz2, Lia), 18),
            (Handed(project, Lia, Now.AddDays(-4)), 17), (Handed(project, Max, Now.AddDays(-1)), 20),
            (Handed(finalExam, Lia), 70),
            (Handed(quiz3, Lia), 8), (Handed(quiz3, Max), 10),
            (Handed(portfolio, Lia), 39),
            (new Submission { CourseworkId = portfolio.Id, StudentId = Max, AttemptNumber = 1, Status = SubmissionStatus.Graded }, 0), // not handed in (D-036)
            (Handed(midtermExam, Dropped), 50),
            (Handed(archived, Lia), 1),
        };
        db.Submissions.AddRange(graded.Select(g => g.Row));
        db.CourseworkExceptions.Add(new CourseworkException { CourseworkId = quiz2.Id, StudentId = Max, Excused = true });
        await db.SaveChangesAsync();
        db.Grades.AddRange(graded.Select(g => new Grade { SubmissionId = g.Row.Id, Points = g.Points, GradedBy = Teacher }));

        AttendanceMonth Month(int month, string period, int days, int lia, int max)
        {
            var record = new AttendanceMonth { ClassId = "class-a", Year = 2026, Month = month, GradingPeriod = period, SchoolDays = days };
            record.Entries.AddRange([new AttendanceEntry { StudentId = Lia, DaysPresent = lia }, new AttendanceEntry { StudentId = Max, DaysPresent = max }]);
            return record;
        }
        db.AttendanceMonths.AddRange(
            Month(9, GradingPeriod.Midterm, 15, 14, 15), Month(10, GradingPeriod.Midterm, 5, 5, 3),
            Month(10, GradingPeriod.Finals, 10, 9, 10), Month(11, GradingPeriod.Finals, 10, 9, 10));
        db.CharacterScores.AddRange(
            new CharacterScore { ClassId = "class-a", StudentId = Lia, GradingPeriod = GradingPeriod.Midterm, Score = 100 },
            new CharacterScore { ClassId = "class-a", StudentId = Lia, GradingPeriod = GradingPeriod.Finals, Score = 100 },
            new CharacterScore { ClassId = "class-a", StudentId = Max, GradingPeriod = GradingPeriod.Midterm, Score = 80 });
        await db.SaveChangesAsync();
        return finalExam.Id;
    });

    private static decimal? Number(JsonElement e, string name) => e.GetProperty(name).ValueKind == JsonValueKind.Null ? null : e.GetProperty(name).GetDecimal();
    private static string? Text(JsonElement e, string name) => e.GetProperty(name).GetString();

    /// <summary>Term exam, Quizzes, Output, Attendance and Character, as sent.</summary>
    private static (decimal?, decimal?, decimal?, decimal?, decimal?) Parts(JsonElement period) =>
        (Number(period.GetProperty("termExam"), "percent"), Number(period.GetProperty("quizzes"), "percent"), Number(period.GetProperty("output"), "percent"),
            Number(period.GetProperty("attendance"), "percent"), Number(period, "character"));

    private static (decimal?, string?, string?) Result(JsonElement grade) => (Number(grade, "grade"), Text(grade, "equivalent"), Text(grade, "remarks"));

    private static string[] Reasons(JsonElement period) => period.GetProperty("reasons").EnumerateArray()
        .Select(r => $"{Text(r, "code")}:{Text(r, "part")}:{Number(r, "count")}").ToArray();

    private static JsonElement Student(JsonElement grades, string id) =>
        grades.GetProperty("students").EnumerateArray().Single(s => Text(s, "studentId") == id);

    [Fact]
    public async Task A_class_gets_each_students_parts_grades_and_final_grade()
    {
        await SeedAsync();
        var grades = await Json(await Instructor.GetAsync(Url));

        // By family name; the dropped student is not listed.
        Assert.Equal([Lia, Max], grades.GetProperty("students").EnumerateArray().Select(s => Text(s, "studentId")!).ToArray());
        Assert.Equal((0, 0), (grades.GetProperty("unplacedWork").GetInt32(), grades.GetProperty("unplacedAttendance").GetInt32()));

        // Lia is the worked example: 86, 78 and 82.
        var lia = Student(grades, Lia);
        Assert.Equal(("Lia Abad", "2026-0001"), (Text(lia, "name"), Text(lia, "studentNo")));
        Assert.Equal((80m, 90m, 85m, 95m, 100m), Parts(lia.GetProperty("midterm")));
        Assert.Equal((86m, "2.00", "PASSED"), Result(lia.GetProperty("midterm")));
        Assert.Equal((70m, 80m, 78m, 90m, 100m), Parts(lia.GetProperty("finals")));
        Assert.Equal((78m, "2.75", "PASSED"), Result(lia.GetProperty("finals")));
        Assert.Equal((82m, "2.25", "PASSED"), Result(lia.GetProperty("finalGrade")));
        Assert.Empty(Reasons(lia.GetProperty("midterm")));
        // October is split: 14 + 5 of 20 days count for Midterm, 9 + 9 of 20 for Finals.
        var attendance = lia.GetProperty("midterm").GetProperty("attendance");
        Assert.Equal((19, 20), (attendance.GetProperty("daysPresent").GetInt32(), attendance.GetProperty("schoolDays").GetInt32()));

        // Max, Midterm: excused from Quiz 2, so Quiz 1 alone is the part; the project lost 20% for 2 days late.
        var max = Student(grades, Max);
        Assert.Equal((90m, 80m, 80m, 90m, 80m), Parts(max.GetProperty("midterm")));
        var quizzes = max.GetProperty("midterm").GetProperty("quizzes");
        Assert.Equal((1, 0, 1), (quizzes.GetProperty("counted").GetInt32(), quizzes.GetProperty("missing").GetInt32(), quizzes.GetProperty("excused").GetInt32()));
        // 27 + 12 + 32 + 9 + 4 = 84.
        Assert.Equal((84m, "2.25", "PASSED"), Result(max.GetProperty("midterm")));

        // Max, Finals: no final exam score and no character score, so no grade and no Final Grade. The "not handed in" 0 is a score.
        Assert.Equal((null, 100m, 0m, 100m, null), Parts(max.GetProperty("finals")));
        Assert.Equal((null, null, null), Result(max.GetProperty("finals")));
        Assert.Equal(["missing_scores:term_exam:1", "no_character::"], Reasons(max.GetProperty("finals")));
        Assert.Equal((null, null, null), Result(max.GetProperty("finalGrade")));
        Assert.Null(Text(max, "studentNo"));
    }

    [Fact]
    public async Task The_grade_appears_when_the_last_missing_input_is_entered()
    {
        await SeedAsync();
        // The character score alone is not enough: the final exam still has no score.
        await Json(await Instructor.PutAsJsonAsync("/api/classes/class-a/character/finals", new { entries = new[] { new { studentId = Max, score = 90 } } }));
        var waiting = Student(await Json(await Instructor.GetAsync(Url)), Max);
        Assert.Equal(["missing_scores:term_exam:1"], Reasons(waiting.GetProperty("finals")));
        Assert.Equal((null, null, null), Result(waiting.GetProperty("finals")));

        // The instructor decides what the work never handed in is worth.
        await Json(await Instructor.PutAsJsonAsync($"/api/classes/class-a/coursework/{_finalExam}/students/{Max}/grade", new { points = 60 }));
        var max = Student(await Json(await Instructor.GetAsync(Url)), Max);
        Assert.Equal((60m, 100m, 0m, 100m, 90m), Parts(max.GetProperty("finals")));
        // 18 + 15 + 0 + 10 + 4.5 = 47.5, so 48. Final Grade: (84 + 48) / 2 = 66.
        Assert.Equal((48m, "5.00", "FAILED"), Result(max.GetProperty("finals")));
        Assert.Equal((66m, "5.00", "FAILED"), Result(max.GetProperty("finalGrade")));
        Assert.Empty(Reasons(max.GetProperty("finals")));
    }

    [Fact]
    public async Task Work_and_attendance_with_no_period_hold_the_grades_back()
    {
        await SeedAsync();
        await _factory.WithDbAsync(async db =>
        {
            var module = await db.Modules.Select(m => m.Id).SingleAsync();
            db.Coursework.Add(new Data.Coursework { ClassId = "class-a", ModuleId = module, Type = CourseworkType.Exam, Title = "Seatwork", MaxPoints = 10, GradeComponent = GradeComponent.Quiz, Status = CourseworkStatus.Published });
            db.Coursework.Add(new Data.Coursework { ClassId = "class-a", ModuleId = module, Type = CourseworkType.Exam, Title = "Recitation", MaxPoints = 10, GradingPeriod = GradingPeriod.Finals, Status = CourseworkStatus.Published });
            db.AttendanceMonths.Add(new AttendanceMonth { ClassId = "class-a", Year = 2026, Month = 8, SchoolDays = 10 });
            return await db.SaveChangesAsync();
        });

        var grades = await Json(await Instructor.GetAsync(Url));
        Assert.Equal((2, 1), (grades.GetProperty("unplacedWork").GetInt32(), grades.GetProperty("unplacedAttendance").GetInt32()));
        var lia = Student(grades, Lia);
        // Seatwork has no period, so it could be either's; Recitation is Finals' but has no part.
        Assert.Equal(["unplaced_work::1", "unplaced_attendance::1"], Reasons(lia.GetProperty("midterm")));
        Assert.Equal(["unplaced_work::2", "unplaced_attendance::1"], Reasons(lia.GetProperty("finals")));
        Assert.Equal((null, null, null), Result(lia.GetProperty("midterm")));
        Assert.Equal((null, null, null), Result(lia.GetProperty("finalGrade")));
        // What can be placed is still shown.
        Assert.Equal((80m, 90m, 85m, 95m, 100m), Parts(lia.GetProperty("midterm")));
    }

    [Fact]
    public async Task The_rules_come_with_the_grades_and_nothing_is_stored()
    {
        await SeedAsync();
        var grades = await Json(await Instructor.GetAsync(Url));
        var rules = grades.GetProperty("rules");
        var weights = rules.GetProperty("weights");
        Assert.Equal((30, 15, 40, 10, 5), (weights.GetProperty("termExam").GetInt32(), weights.GetProperty("quizzes").GetInt32(), weights.GetProperty("output").GetInt32(), weights.GetProperty("attendance").GetInt32(), weights.GetProperty("character").GetInt32()));
        Assert.Equal((75, 70), (rules.GetProperty("passingGrade").GetInt32(), rules.GetProperty("conditionalGrade").GetInt32()));
        var table = rules.GetProperty("equivalents").EnumerateArray().Select(e => $"{e.GetProperty("from").GetInt32()}-{e.GetProperty("to").GetInt32()} {Text(e, "equivalent")} {Text(e, "remarks")}").ToArray();
        Assert.Equal(11, table.Length);
        Assert.Equal(("98-100 1.00 PASSED", "75-75 3.00 PASSED", "70-74 4.00 CONDITIONAL", "0-69 5.00 FAILED"), (table[0], table[8], table[9], table[10]));

        // The class's own weights and passing score, left from the prototype, change nothing.
        await _factory.WithDbAsync(async db =>
        {
            db.GradebookSettings.Add(new GradebookSetting { ClassId = "class-a", ActivityWeight = 100, ExamWeight = 0, PassingScore = 90 });
            return await db.SaveChangesAsync();
        });
        var again = await Instructor.GetStringAsync(Url);
        Assert.Equal(grades.GetRawText(), again);
        Assert.Equal(0, await _factory.WithDbAsync(db => db.AuditLog.CountAsync()));
    }

    [Fact]
    public async Task Only_the_classs_instructor_reads_them()
    {
        await SeedAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await As(Lia, CurrentUser.Student).GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await As(OtherTeacher, CurrentUser.Instructor).GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await As("STU-9", CurrentUser.Student).GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Instructor.GetAsync("/api/classes/no-such-class/official-grades")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _factory.CreateClient().GetAsync(Url)).StatusCode);

        // A student's own gradebook and overview still say nothing about the official grade (D-108).
        foreach (var url in new[] { "/api/classes/class-a/gradebook", "/api/me/overview" })
        {
            var body = await As(Lia, CurrentUser.Student).GetStringAsync(url);
            Assert.DoesNotContain("equivalent", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("PASSED", body);
        }

        // The instructor still reads them after ISMS stops offering the class.
        await _factory.WithDbAsync(async db =>
        {
            (await db.IsmsClasses.SingleAsync()).IsActive = false;
            return await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.OK, (await Instructor.GetAsync(Url)).StatusCode);
    }
}
