using System.Net;
using System.Text.Json;
using Lms.Api.Data;
using Lms.Api.Identity;
using Lms.Api.Submissions;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Tests;

/// <summary>A class's report (D-078): every number worked out by hand from a seeded class. Fictional records only.</summary>
public sealed class ReportTests : IDisposable
{
    private readonly LmsApiFactory _factory = new();
    public void Dispose() => _factory.Dispose();

    private const string Teacher = "EMP-1";
    private const string OtherTeacher = "EMP-2";
    private DateTime Now => _factory.Time.Now.UtcDateTime;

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
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
    }

    /// <summary>
    /// Class A, three students (and one dropped):
    /// - A1 (20 points, due 3 days ago, 10% a day late): Abad 18 on time (90%), Bas 20 two days late (80%), Cruz nothing.
    /// - E1 exam (10 points, due yesterday): Abad 6 then 9 (90% counts), Bas waiting for a grade, Cruz nothing.
    /// - A2 (due in 5 days): Abad has a draft, Bas nothing, Cruz excused.
    /// - A4 (closed, no due date): Abad 10/10, Bas nothing, Cruz a "not handed in" 0.
    /// - A draft assignment that doesn't count. Attendance: October 20 days, November 10 days.
    /// </summary>
    private async Task SeedAsync() => await _factory.WithDbAsync(async db =>
    {
        db.IsmsClasses.AddRange(
            new IsmsClass { Id = "class-a", ScheduleId = "SCH-1", SubjectCode = "IT204", SubjectName = "Database Systems", SectionName = "Section A", InstructorId = Teacher, InstructorName = "Ana Reyes", IsActive = true },
            new IsmsClass { Id = "class-b", ScheduleId = "SCH-2", SubjectCode = "IT204", SubjectName = "Database Systems", SectionName = "Section B", InstructorId = Teacher, InstructorName = "Ana Reyes", IsActive = true },
            new IsmsClass { Id = "class-old", ScheduleId = "SCH-3", SubjectName = "Old Subject", InstructorId = Teacher, InstructorName = "Ana Reyes", IsActive = false },
            new IsmsClass { Id = "class-x", ScheduleId = "SCH-4", SubjectName = "Web Development", InstructorId = OtherTeacher, InstructorName = "Ben Cruz", IsActive = true });
        foreach (var (id, first, last, active) in new[] { ("S1", "Lia", "Abad", true), ("S2", "Mia", "Bas", true), ("S3", "Noa", "Cruz", true), ("S4", "Oli", "Diaz", false) })
            db.IsmsClassStudents.Add(new IsmsClassStudent { ClassId = "class-a", StudentId = id, EnrollmentId = $"E-{id}", FirstName = first, LastName = last, IsActive = active });
        db.IsmsClassStudents.Add(new IsmsClassStudent { ClassId = "class-b", StudentId = "S9", EnrollmentId = "E-S9", FirstName = "Pia", LastName = "Eco", IsActive = true });
        var module = new Module { ClassId = "class-a", Title = "Unit 1" };
        db.Modules.Add(module);
        await db.SaveChangesAsync();

        Data.Coursework Work(string title, string type, decimal points, DateTime? due, string status = CourseworkStatus.Published) =>
            new() { ClassId = "class-a", ModuleId = module.Id, Type = type, Title = title, MaxPoints = points, DueAt = due, Status = status, AllowLate = true, LatePenaltyPercentPerDay = 10 };
        var a1 = Work("A1", CourseworkType.Assignment, 20, Now.AddDays(-3));
        var e1 = Work("E1", CourseworkType.Exam, 10, Now.AddDays(-1));
        var a2 = Work("A2", CourseworkType.Assignment, 10, Now.AddDays(5));
        var a3 = Work("A3 draft", CourseworkType.Assignment, 10, Now.AddDays(-9), CourseworkStatus.Draft);
        var a4 = Work("A4", CourseworkType.Assignment, 10, null, CourseworkStatus.Closed);
        db.Coursework.AddRange(a1, e1, a2, a3, a4);
        await db.SaveChangesAsync();

        Submission Handed(Data.Coursework c, string student, DateTime at, string status = SubmissionStatus.Graded, int attempt = 1) =>
            new() { CourseworkId = c.Id, StudentId = student, AttemptNumber = attempt, Status = status, StartedAt = at, SubmittedAt = at };
        var graded = new (Submission Row, decimal Points)[]
        {
            (Handed(a1, "S1", Now.AddDays(-4)), 18),
            (Handed(a1, "S2", Now.AddDays(-1)), 20),
            (Handed(e1, "S1", Now.AddDays(-2)), 6),
            (Handed(e1, "S1", Now.AddDays(-2).AddHours(1), attempt: 2), 9),
            (Handed(a4, "S1", Now.AddDays(-5)), 10),
            (new Submission { CourseworkId = a4.Id, StudentId = "S3", AttemptNumber = 1, Status = SubmissionStatus.Graded }, 0), // not handed in (D-036)
        };
        db.Submissions.AddRange(graded.Select(g => g.Row));
        db.Submissions.Add(Handed(e1, "S2", Now.AddDays(-2), SubmissionStatus.Submitted));
        db.Submissions.Add(new Submission { CourseworkId = a2.Id, StudentId = "S1", AttemptNumber = 1, Status = SubmissionStatus.InProgress, StartedAt = Now });
        db.Submissions.Add(Handed(a1, "S4", Now.AddDays(-4))); // dropped: never counted
        db.CourseworkExceptions.Add(new CourseworkException { CourseworkId = a2.Id, StudentId = "S3", Excused = true });
        await db.SaveChangesAsync();
        db.Grades.AddRange(graded.Select(g => new Grade { SubmissionId = g.Row.Id, Points = g.Points, GradedBy = Teacher }));

        var october = new AttendanceMonth { ClassId = "class-a", Year = 2026, Month = 10, SchoolDays = 20 };
        october.Entries.AddRange([new AttendanceEntry { StudentId = "S1", DaysPresent = 20 }, new AttendanceEntry { StudentId = "S2", DaysPresent = 14 }, new AttendanceEntry { StudentId = "S3", DaysPresent = 18 }]);
        var november = new AttendanceMonth { ClassId = "class-a", Year = 2026, Month = 11, SchoolDays = 10 };
        november.Entries.AddRange([new AttendanceEntry { StudentId = "S1", DaysPresent = 10 }, new AttendanceEntry { StudentId = "S2", DaysPresent = 9 }]);
        db.AttendanceMonths.AddRange(october, november);
        return await db.SaveChangesAsync();
    });

    private static decimal? Number(JsonElement e, string name) => e.GetProperty(name).ValueKind == JsonValueKind.Null ? null : e.GetProperty(name).GetDecimal();

    [Fact]
    public async Task Each_piece_of_work_has_its_scores_spread_and_completion()
    {
        await SeedAsync();
        var report = await Json(await Instructor.GetAsync("/api/classes/class-a/report"));
        Assert.Equal(60, report.GetProperty("passingScore").GetInt32());
        var work = report.GetProperty("work").EnumerateArray().ToList();
        // Due date order, no due date last; drafts are left out.
        Assert.Equal(["A1", "E1", "A2", "A4"], work.Select(w => w.GetProperty("title").GetString()!).ToArray());

        var a1 = work[0]; // 90% and 80% (20 points two days late, less 20%)
        Assert.Equal((2, 85m, 85m, 90m, 80m, 100m), (a1.GetProperty("graded").GetInt32(), Number(a1, "average"), Number(a1, "median"), Number(a1, "highest"), Number(a1, "lowest"), Number(a1, "passRate")));
        Assert.Equal([0, 0, 0, 0, 0, 0, 0, 0, 1, 1], a1.GetProperty("spread").EnumerateArray().Select(x => x.GetInt32()).ToArray());
        Assert.Equal((2, 1, 1, 0, 0, 0), Completion(a1));

        var e1 = work[1]; // the highest attempt counts; Bas waits for a grade
        Assert.Equal((1, 90m), (e1.GetProperty("graded").GetInt32(), Number(e1, "average")));
        Assert.Equal((2, 0, 1, 1, 0, 0), Completion(e1));

        var a2 = work[2]; // not due yet: a draft is not handed in; Cruz is excused
        Assert.Equal((0, (decimal?)null), (a2.GetProperty("graded").GetInt32(), Number(a2, "average")));
        Assert.Equal((0, 0, 0, 0, 1, 2), Completion(a2));

        var a4 = work[3]; // closed: Bas missing; Cruz's "not handed in" 0 counts as a grade and as missing
        Assert.True(a4.GetProperty("closed").GetBoolean());
        Assert.Equal((2, 50m, 100m, 0m, 50m), (a4.GetProperty("graded").GetInt32(), Number(a4, "average"), Number(a4, "highest"), Number(a4, "lowest"), Number(a4, "passRate")));
        Assert.Equal((1, 0, 2, 0, 0, 0), Completion(a4));
    }

    private static (int, int, int, int, int, int) Completion(JsonElement w) =>
        (w.GetProperty("turnedIn").GetInt32(), w.GetProperty("late").GetInt32(), w.GetProperty("missing").GetInt32(), w.GetProperty("toGrade").GetInt32(), w.GetProperty("excused").GetInt32(), w.GetProperty("notDue").GetInt32());

    [Fact]
    public async Task Students_at_risk_attendance_and_the_summary_follow_the_gradebook()
    {
        await SeedAsync();
        var report = await Json(await Instructor.GetAsync("/api/classes/class-a/report"));
        var students = report.GetProperty("students").EnumerateArray().ToDictionary(s => s.GetProperty("studentId").GetString()!);
        Assert.Equal(["S1", "S2", "S3"], students.Keys.ToArray()); // the dropped student is not on the report

        // Abad: activities (90 + 100) / 2 = 95, exams 90 → 0.4 × 95 + 0.6 × 90 = 92, as in the gradebook.
        var gradebook = await Json(await Instructor.GetAsync("/api/classes/class-a/gradebook"));
        var abadRow = gradebook.GetProperty("students").EnumerateArray().Single(r => r.GetProperty("studentId").GetString() == "S1");
        Assert.Equal(Number(abadRow, "overall"), Number(students["S1"], "overall"));
        Assert.Equal((92m, 0, 100m, 0), (Number(students["S1"], "overall")!.Value, students["S1"].GetProperty("missing").GetInt32(), Number(students["S1"], "attendance")!.Value, students["S1"].GetProperty("reasons").GetArrayLength()));
        // Bas: no exam grade yet, so no overall; 1 missing; 23 of 30 days (76.7%) is under 80%.
        Assert.Equal(((decimal?)null, 1, 76.7m), (Number(students["S2"], "overall"), students["S2"].GetProperty("missing").GetInt32(), Number(students["S2"], "attendance")!.Value));
        Assert.Equal(["low_attendance"], students["S2"].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()!).ToArray());
        // Cruz: 3 missing (A1, E1, A4), 18 of 20 days.
        Assert.Equal((3, 90m), (students["S3"].GetProperty("missing").GetInt32(), Number(students["S3"], "attendance")!.Value));
        Assert.Equal(["missing_work"], students["S3"].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()!).ToArray());

        var months = report.GetProperty("attendance").EnumerateArray().ToList();
        Assert.Equal((10, 86.7m, 3), (months[0].GetProperty("month").GetInt32(), Number(months[0], "rate")!.Value, months[0].GetProperty("recorded").GetInt32()));
        Assert.Equal((11, 95m, 2), (months[1].GetProperty("month").GetInt32(), Number(months[1], "rate")!.Value, months[1].GetProperty("recorded").GetInt32()));

        // 5 of 9 pieces of work due so far were handed in; 71 of 80 school days present.
        var summary = report.GetProperty("summary");
        Assert.Equal((3, 92m, 100m, 55.6m, 88.8m, 2), (summary.GetProperty("students").GetInt32(), Number(summary, "average")!.Value, Number(summary, "passRate")!.Value, Number(summary, "completion")!.Value, Number(summary, "attendanceRate")!.Value, summary.GetProperty("atRisk").GetInt32()));
    }

    [Fact]
    public async Task A_month_split_between_midterm_and_finals_is_reported_once()
    {
        await SeedAsync();
        // October's 20 days stay Midterm's; 5 more count toward Finals (D-108).
        await _factory.WithDbAsync(async db =>
        {
            (await db.AttendanceMonths.SingleAsync(m => m.ClassId == "class-a" && m.Month == 10)).GradingPeriod = GradingPeriod.Midterm;
            var finals = new AttendanceMonth { ClassId = "class-a", Year = 2026, Month = 10, SchoolDays = 5, GradingPeriod = GradingPeriod.Finals };
            finals.Entries.AddRange([new AttendanceEntry { StudentId = "S1", DaysPresent = 5 }, new AttendanceEntry { StudentId = "S2", DaysPresent = 1 }]);
            db.AttendanceMonths.Add(finals);
            return await db.SaveChangesAsync();
        });

        var months = (await Json(await Instructor.GetAsync("/api/classes/class-a/report"))).GetProperty("attendance").EnumerateArray().ToList();
        Assert.Equal([10, 11], months.Select(m => m.GetProperty("month").GetInt32()).ToArray());
        // 20 + 14 + 18 of 60 days, and 5 + 1 of 10: 58 of 70. Three students, each counted once.
        Assert.Equal((25, 82.9m, 3), (months[0].GetProperty("schoolDays").GetInt32(), Number(months[0], "rate")!.Value, months[0].GetProperty("recorded").GetInt32()));
    }

    [Fact]
    public async Task A_student_below_the_passing_score_is_at_risk()
    {
        await SeedAsync();
        await _factory.WithDbAsync(db => db.GradebookSettings.AddAsync(new GradebookSetting { ClassId = "class-a", ActivityWeight = 100, ExamWeight = 0, PassingScore = 90 }).AsTask().ContinueWith(_ => db.SaveChangesAsync()).Unwrap());
        var report = await Json(await Instructor.GetAsync("/api/classes/class-a/report"));
        var bas = report.GetProperty("students").EnumerateArray().Single(s => s.GetProperty("studentId").GetString() == "S2");
        Assert.Equal(80m, Number(bas, "overall")); // activities only now
        Assert.Equal(["below_passing", "low_attendance"], bas.GetProperty("reasons").EnumerateArray().Select(r => r.GetString()!).ToArray());
    }

    [Fact]
    public async Task The_instructors_current_classes_side_by_side()
    {
        await SeedAsync();
        var items = (await Json(await Instructor.GetAsync("/api/me/class-reports"))).EnumerateArray().ToList();
        Assert.Equal(["class-a", "class-b"], items.Select(i => i.GetProperty("classId").GetString()!).ToArray()); // not the old class, not another teacher's
        Assert.Equal(("Section B", 1), (items[1].GetProperty("sectionName").GetString(), items[1].GetProperty("summary").GetProperty("students").GetInt32()));
        Assert.Equal(JsonValueKind.Null, items[1].GetProperty("summary").GetProperty("average").ValueKind);
        Assert.Equal(55.6m, Number(items[0].GetProperty("summary"), "completion"));
    }

    [Fact]
    public async Task Only_the_classs_instructor_sees_its_report()
    {
        await SeedAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await As("S1", CurrentUser.Student).GetAsync("/api/classes/class-a/report")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As("S1", CurrentUser.Student).GetAsync("/api/me/class-reports")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await As(OtherTeacher, CurrentUser.Instructor).GetAsync("/api/classes/class-a/report")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Instructor.GetAsync("/api/classes/no-such-class/report")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _factory.CreateClient().GetAsync("/api/classes/class-a/report")).StatusCode);
    }
}
