using System.Net;
using System.Text.Json;
using Lms.Api.Data;
using Lms.Api.Identity;
using Lms.Api.Submissions;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Tests;

/// <summary>A class's report (D-078), on the official grade's weights and passing grade (D-109): every number worked out by hand from a seeded class. Fictional records only.</summary>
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
    /// The assignments count as Output and E1 as the Term exam; there is no quiz and no character score.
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

        Data.Coursework Work(string title, string type, decimal points, DateTime? due, string period, string status = CourseworkStatus.Published) =>
            new()
            {
                ClassId = "class-a", ModuleId = module.Id, Type = type, Title = title, MaxPoints = points, DueAt = due, Status = status, AllowLate = true, LatePenaltyPercentPerDay = 10,
                GradingPeriod = period, GradeComponent = type == CourseworkType.Exam ? GradeComponent.TermExam : GradeComponent.Output,
            };
        var a1 = Work("A1", CourseworkType.Assignment, 20, Now.AddDays(-3), GradingPeriod.Midterm);
        var e1 = Work("E1", CourseworkType.Exam, 10, Now.AddDays(-1), GradingPeriod.Midterm);
        var a2 = Work("A2", CourseworkType.Assignment, 10, Now.AddDays(5), GradingPeriod.Finals);
        var a3 = Work("A3 draft", CourseworkType.Assignment, 10, Now.AddDays(-9), GradingPeriod.Finals, CourseworkStatus.Draft);
        var a4 = Work("A4", CourseworkType.Assignment, 10, null, GradingPeriod.Finals, CourseworkStatus.Closed);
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
        Assert.Equal((75, 0), (report.GetProperty("passingGrade").GetInt32(), report.GetProperty("unplacedWork").GetInt32()));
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
    public async Task Students_at_risk_attendance_and_the_summary_use_the_standing_so_far()
    {
        await SeedAsync();
        var report = await Json(await Instructor.GetAsync("/api/classes/class-a/report"));
        var students = report.GetProperty("students").EnumerateArray().ToDictionary(s => s.GetProperty("studentId").GetString()!);
        Assert.Equal(["S1", "S2", "S3"], students.Keys.ToArray()); // the dropped student is not on the report

        // Abad: term exam 90, output (90 + 100) / 2 = 95, 30 of 30 days. No quiz and no character score yet, so
        // their weights are left out: (90 × 30 + 95 × 40 + 100 × 10) / 80 = 93.75.
        Assert.Equal((93.8m, 0, 100m, 0), (Number(students["S1"], "standing")!.Value, students["S1"].GetProperty("missing").GetInt32(), Number(students["S1"], "attendance")!.Value, students["S1"].GetProperty("reasons").GetArrayLength()));
        Assert.False(students["S1"].TryGetProperty("overall", out _));
        // Bas: no exam grade yet, so output and attendance only: (80 × 40 + 76.67 × 10) / 50 = 79.33. 1 missing; 23 of 30 days is under 80%.
        Assert.Equal((79.3m, 1, 76.7m), (Number(students["S2"], "standing")!.Value, students["S2"].GetProperty("missing").GetInt32(), Number(students["S2"], "attendance")!.Value));
        Assert.Equal(["low_attendance"], students["S2"].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()!).ToArray());
        // Cruz: the "not handed in" 0 is the only score (A2 is excused), 18 of 20 days: (0 × 40 + 90 × 10) / 50 = 18. 3 missing (A1, E1, A4).
        Assert.Equal((18m, 3, 90m), (Number(students["S3"], "standing")!.Value, students["S3"].GetProperty("missing").GetInt32(), Number(students["S3"], "attendance")!.Value));
        Assert.Equal(["below_passing", "missing_work"], students["S3"].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()!).ToArray());

        var months = report.GetProperty("attendance").EnumerateArray().ToList();
        Assert.Equal((10, 86.7m, 3), (months[0].GetProperty("month").GetInt32(), Number(months[0], "rate")!.Value, months[0].GetProperty("recorded").GetInt32()));
        Assert.Equal((11, 95m, 2), (months[1].GetProperty("month").GetInt32(), Number(months[1], "rate")!.Value, months[1].GetProperty("recorded").GetInt32()));

        // The class stands at (93.8 + 79.3 + 18) / 3 = 63.7, and 2 of 3 are at 75 or above.
        // 5 of 9 pieces of work due so far were handed in; 71 of 80 school days present.
        var summary = report.GetProperty("summary");
        Assert.Equal((3, 63.7m, 66.7m, 55.6m, 88.8m, 2), (summary.GetProperty("students").GetInt32(), Number(summary, "average")!.Value, Number(summary, "passRate")!.Value, Number(summary, "completion")!.Value, Number(summary, "attendanceRate")!.Value, summary.GetProperty("atRisk").GetInt32()));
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
    public async Task Passing_is_75_for_every_class_whatever_the_class_once_set()
    {
        await SeedAsync();
        // A quiz: Abad 7 of 10, Bas 5 of 10. The class's own weights and passing score, left from the prototype, say 50.
        await _factory.WithDbAsync(async db =>
        {
            var quiz = new Data.Coursework { ClassId = "class-a", ModuleId = await db.Modules.Select(m => m.Id).SingleAsync(), Type = CourseworkType.Exam, Title = "Q1", MaxPoints = 10, Status = CourseworkStatus.Published, GradingPeriod = GradingPeriod.Midterm, GradeComponent = GradeComponent.Quiz };
            db.Coursework.Add(quiz);
            db.GradebookSettings.Add(new GradebookSetting { ClassId = "class-a", ActivityWeight = 100, ExamWeight = 0, PassingScore = 50 });
            await db.SaveChangesAsync();
            foreach (var (student, points) in new[] { ("S1", 7m), ("S2", 5m) })
            {
                var row = new Submission { CourseworkId = quiz.Id, StudentId = student, AttemptNumber = 1, Status = SubmissionStatus.Graded, StartedAt = Now, SubmittedAt = Now };
                db.Submissions.Add(row);
                await db.SaveChangesAsync();
                db.Grades.Add(new Grade { SubmissionId = row.Id, Points = points, GradedBy = Teacher });
            }
            return await db.SaveChangesAsync();
        });

        var report = await Json(await Instructor.GetAsync("/api/classes/class-a/report"));
        Assert.Equal(75, report.GetProperty("passingGrade").GetInt32());
        // 70% and 50%: neither is at 75.
        Assert.Equal(0m, Number(report.GetProperty("work").EnumerateArray().Single(w => w.GetProperty("title").GetString() == "Q1"), "passRate"));
        var students = report.GetProperty("students").EnumerateArray().ToDictionary(s => s.GetProperty("studentId").GetString()!);
        // Abad: (90 × 30 + 70 × 15 + 95 × 40 + 100 × 10) / 95 = 90.
        Assert.Equal(90m, Number(students["S1"], "standing"));
        // Bas: (50 × 15 + 80 × 40 + 76.67 × 10) / 65 = 72.56, under 75 (the old passing scores of 50 and 60 would let it by).
        Assert.Equal(72.6m, Number(students["S2"], "standing"));
        Assert.Equal(["below_passing", "low_attendance"], students["S2"].GetProperty("reasons").EnumerateArray().Select(r => r.GetString()!).ToArray());
        Assert.Equal(33.3m, Number(report.GetProperty("summary"), "passRate"));
    }

    [Fact]
    public async Task Work_with_no_component_is_left_out_of_the_standing_and_counted_for_the_notice()
    {
        await SeedAsync();
        await _factory.WithDbAsync(async db =>
        {
            (await db.Coursework.SingleAsync(c => c.Title == "A1")).GradeComponent = null;   // no part to weigh it in
            (await db.Coursework.SingleAsync(c => c.Title == "E1")).GradingPeriod = null;    // still the Term exam
            return await db.SaveChangesAsync();
        });

        var report = await Json(await Instructor.GetAsync("/api/classes/class-a/report"));
        Assert.Equal(2, report.GetProperty("unplacedWork").GetInt32());
        var students = report.GetProperty("students").EnumerateArray().ToDictionary(s => s.GetProperty("studentId").GetString()!);
        // Abad: term exam 90, output A4 alone 100: (90 × 30 + 100 × 40 + 100 × 10) / 80 = 96.25.
        Assert.Equal(96.3m, Number(students["S1"], "standing"));
        // Bas's only score was A1, so there is nothing to stand on yet; A1 still has its own row and scores.
        Assert.Null(Number(students["S2"], "standing"));
        Assert.Equal(85m, Number(report.GetProperty("work").EnumerateArray().Single(w => w.GetProperty("title").GetString() == "A1"), "average"));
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
