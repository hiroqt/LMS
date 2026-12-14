using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Lms.Api.Data;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Tests;

/// <summary>The admin workspace (/api/admin): who may open it, and that every figure is counted from real rows.</summary>
public sealed class AdminTests : IDisposable
{
    private readonly LmsApiFactory _factory = new();
    public void Dispose() => _factory.Dispose();

    // Fictional records only.
    private const string Admin = "ADM-1";
    private const string Teacher = "EMP-1";
    private const string Lia = "STU-1";
    private const string Max = "STU-2";

    private static readonly string[] Reads =
    [
        "/api/admin/summary", "/api/admin/activity", "/api/admin/analytics", "/api/admin/integrations",
        "/api/admin/users?kind=students", "/api/admin/users?kind=staff", "/api/admin/users?kind=signed-in", "/api/admin/roles",
        "/api/admin/courses", "/api/admin/courses/class-a", "/api/admin/subjects", "/api/admin/terms",
        "/api/admin/audit", "/api/admin/settings", "/api/admin/reports", "/api/admin/reports/classes",
    ];

    private static HttpClient As(LmsApiFactory factory, string id, string role)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(DemoIdentity.UserHeader, id);
        client.DefaultRequestHeaders.Add(DemoIdentity.RoleHeader, role);
        return client;
    }

    private HttpClient AsAdmin() => As(_factory, Admin, CurrentUser.Admin);
    private HttpClient AsTeacher() => As(_factory, Teacher, CurrentUser.Instructor);
    private HttpClient AsStudent(string id = Lia) => As(_factory, id, CurrentUser.Student);

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    private Task<JsonElement> Get(string path) => AsAdmin().GetFromJsonAsync<JsonElement>(path);

    /// <summary>Two classes; class-a has two students on its list and one who dropped.</summary>
    private static async Task<long> SeedAsync(LmsApiFactory factory) => await factory.WithDbAsync(async db =>
    {
        db.IsmsClasses.AddRange(
            new IsmsClass { Id = "class-a", ScheduleId = "SCH-1", SubjectId = 101, SubjectCode = "IT 201", SubjectName = "Data Structures", SectionName = "BSIT 2-A", InstructorId = Teacher, InstructorName = "Ana Reyes", SchoolYearId = 7, SemesterId = 2, TermName = "2026-2027 · 2nd Semester", IsActive = true },
            new IsmsClass { Id = "class-b", ScheduleId = "SCH-2", SubjectId = 102, SubjectCode = "IT 305", SubjectName = "Web Systems", SectionName = "BSIT 3-A", InstructorId = "EMP-2", InstructorName = "Ben Cruz", SchoolYearId = 7, SemesterId = 2, IsActive = true },
            new IsmsClass { Id = "class-old", ScheduleId = "SCH-0", SubjectId = 101, SubjectCode = "IT 201", SubjectName = "Data Structures", InstructorId = Teacher, InstructorName = "Ana Reyes", SchoolYearId = 6, SemesterId = 1, IsActive = false });
        db.IsmsClassStudents.AddRange(
            new IsmsClassStudent { ClassId = "class-a", StudentId = Lia, EnrollmentId = "E-1", FirstName = "Lia", LastName = "Abad", IsActive = true },
            new IsmsClassStudent { ClassId = "class-a", StudentId = Max, EnrollmentId = "E-2", FirstName = "Max", LastName = "Bas", IsActive = true },
            new IsmsClassStudent { ClassId = "class-a", StudentId = "STU-3", EnrollmentId = "E-3", FirstName = "Noel", LastName = "Cao", IsActive = false },
            new IsmsClassStudent { ClassId = "class-b", StudentId = Lia, EnrollmentId = "E-4", FirstName = "Lia", LastName = "Abad", IsActive = true });
        var module = new Module { ClassId = "class-a", Title = "Unit 1" };
        db.Modules.Add(module);
        await db.SaveChangesAsync();
        return module.Id;
    });

    private Task<long> SeedAsync() => SeedAsync(_factory);

    // ------------------------------------------------------------ access

    [Fact]
    public async Task Every_admin_route_is_401_without_a_user_and_403_for_students_and_instructors()
    {
        await SeedAsync();
        foreach (var path in Reads)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await _factory.CreateClient().GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await AsTeacher().GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await AsStudent().GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await AsAdmin().GetAsync(path)).StatusCode);
        }
        var body = new { schoolName = "x", supportEmail = "", signInNotice = "" };
        Assert.Equal(HttpStatusCode.Unauthorized, (await _factory.CreateClient().PutAsJsonAsync("/api/admin/settings", body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await AsTeacher().PutAsJsonAsync("/api/admin/settings", body)).StatusCode);
    }

    [Fact]
    public async Task An_admin_cannot_open_class_pages_or_post_as_an_instructor()
    {
        var module = await SeedAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await AsAdmin().GetAsync("/api/me/overview")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await AsAdmin().GetAsync("/api/classes/class-a/materials")).StatusCode);
        var post = await AsAdmin().PostAsJsonAsync("/api/classes/class-a/materials", new { moduleId = module, title = "Notes", kind = "Reading" });
        Assert.Equal(HttpStatusCode.Forbidden, post.StatusCode);
        Assert.Equal(0, await _factory.WithDbAsync(db => db.Materials.CountAsync()));
    }

    // ------------------------------------------------------------ totals

    [Fact]
    public async Task Without_the_gateway_totals_are_counted_from_the_synced_classes_and_say_so()
    {
        await SeedAsync();

        var summary = await Get("/api/admin/summary");

        Assert.Equal("lms", summary.GetProperty("source").GetString());
        Assert.False(string.IsNullOrWhiteSpace(summary.GetProperty("note").GetString()));
        var totals = summary.GetProperty("totals");
        // Lia is on two class lists and counts once; the student who dropped and the old class do not count.
        Assert.Equal(2, totals.GetProperty("students").GetInt32());
        Assert.Equal(2, totals.GetProperty("faculty").GetInt32());
        Assert.Equal(2, totals.GetProperty("activeCourses").GetInt32());
        Assert.Equal(2, totals.GetProperty("lmsClasses").GetInt32());
        Assert.Equal("2026-2027 · 2nd Semester", summary.GetProperty("term").GetString());
        Assert.Equal(0, summary.GetProperty("activeUsers").GetProperty("everSignedIn").GetInt32());
    }

    private static LmsApiFactory GatewayFactory() => new LmsApiFactory()
        .With("Isms:Api", "gateway")
        .With("Isms:ClientId", "")
        .With("Isms:MaxRequestsPerMinute", "60000");

    [Fact]
    public async Task With_the_gateway_totals_and_directories_come_from_ISMS()
    {
        using var factory = GatewayFactory();
        await SeedAsync(factory);
        await factory.WithDbAsync(async db =>
        {
            db.UserActivity.Add(new UserActivity { UserId = "S-REF-1", Role = CurrentUser.Student, Name = "Lia", FirstSeenAt = factory.Time.Now.UtcDateTime, LastSeenAt = factory.Time.Now.UtcDateTime, LastSignInAt = factory.Time.Now.UtcDateTime, SignInCount = 3 });
            return await db.SaveChangesAsync();
        });
        factory.Isms.Responder = StubIsmsHandler.Routes(new()
        {
            ["/api/summary"] = _ => StubIsmsHandler.Json(new
            {
                schoolYearId = 7, semesterId = 2,
                students = new { active = 1840, inactive = 212, enrolledThisTerm = 1795 },
                employees = new { active = 140, inactive = 9, faculty = 96, teachingThisTerm = 88 },
                classes = new { active = 412 },
            }),
            ["/api/terms"] = _ => StubIsmsHandler.Json(new
            {
                current = new { schoolYearId = 7, syFrom = "2026", syTo = "2027", semesterId = 2, semesterName = "2nd Semester" },
                schoolYears = new[] { new { id = 7, syFrom = "2026", syTo = "2027", isCurrent = true, status = 1 }, new { id = 6, syFrom = "2025", syTo = "2026", isCurrent = false, status = 0 } },
                semesters = new[] { new { id = 1, name = "1st Semester", isCurrent = false, status = 1 }, new { id = 2, name = "2nd Semester", isCurrent = true, status = 1 } },
            }),
            ["/api/students"] = _ => StubIsmsHandler.Json(new
            {
                page = 2, pageSize = 1, total = 1840,
                items = new[] { new { refId = "S-REF-1", studentNo = "2026-0001", lrn = "1", firstName = "Lia", middleName = "M", lastName = "Abad", suffix = (string?)null, email = "lia@example.test", branchId = 1, status = 1 } },
            }),
            ["/api/employees"] = _ => StubIsmsHandler.Json(new
            {
                page = 1, pageSize = 20, total = 1,
                items = new[] { new { refId = "E-REF-1", empNo = "E-7", firstName = "Ana", middleName = (string?)null, lastName = "Reyes", suffix = (string?)null, email = "ana@example.test", position = "Instructor I", departmentName = "CCS", status = 1, faculty = true, teachingThisTerm = true } },
            }),
            ["/api/subjects"] = _ => StubIsmsHandler.Json(new
            {
                page = 1, pageSize = 20, total = 1,
                items = new[] { new { id = 101, code = "IT 201", name = "Data Structures", units = 3.0m, status = 1 } },
            }),
        });
        var admin = As(factory, Admin, CurrentUser.Admin);

        var summary = await admin.GetFromJsonAsync<JsonElement>("/api/admin/summary");
        Assert.Equal("isms", summary.GetProperty("source").GetString());
        Assert.Equal(1840, summary.GetProperty("totals").GetProperty("students").GetInt32());
        Assert.Equal(96, summary.GetProperty("totals").GetProperty("faculty").GetInt32());
        Assert.Equal(412, summary.GetProperty("totals").GetProperty("activeCourses").GetInt32());
        Assert.Equal(2, summary.GetProperty("totals").GetProperty("lmsClasses").GetInt32());
        Assert.Equal("2026-2027 · 2nd Semester", summary.GetProperty("term").GetString());
        Assert.Equal(1, summary.GetProperty("activeUsers").GetProperty("month").GetInt32());

        var students = await admin.GetFromJsonAsync<JsonElement>("/api/admin/users?kind=students&search=aba%20d&status=active&page=2&pageSize=1");
        Assert.Equal(1840, students.GetProperty("total").GetInt32());
        var lia = students.GetProperty("items")[0];
        Assert.Equal("Abad, Lia M", lia.GetProperty("name").GetString());
        Assert.Equal("2026-0001", lia.GetProperty("number").GetString());
        // Her LMS sign-ins are matched by the ISMS reference id.
        Assert.Equal(3, lia.GetProperty("signIns").GetInt32());
        // Search text travels as one escaped value, with the paging and status the admin chose.
        var sent = Assert.Single(factory.Isms.RequestsTo("/api/students")).RequestUri!.Query;
        Assert.Equal("?page=2&pageSize=1&status=active&search=aba%20d", sent);

        var staff = await admin.GetFromJsonAsync<JsonElement>("/api/admin/users?kind=staff");
        Assert.Equal("CCS", staff.GetProperty("items")[0].GetProperty("department").GetString());
        Assert.True(staff.GetProperty("items")[0].GetProperty("faculty").GetBoolean());

        var subjects = await admin.GetFromJsonAsync<JsonElement>("/api/admin/subjects");
        Assert.Equal(1, subjects.GetProperty("items")[0].GetProperty("lmsClasses").GetInt32());

        var terms = await admin.GetFromJsonAsync<JsonElement>("/api/admin/terms");
        Assert.Equal("isms", terms.GetProperty("source").GetString());
        var year = terms.GetProperty("schoolYears")[0];
        Assert.Equal(("2026-2027", true, 2), (year.GetProperty("name").GetString(), year.GetProperty("isCurrent").GetBoolean(), year.GetProperty("lmsClasses").GetInt32()));
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    public async Task When_the_gateway_cannot_answer_the_admin_sees_the_LMS_copy_with_the_reason(HttpStatusCode status)
    {
        using var factory = GatewayFactory().With("Isms:MaxRetries", "0");
        await SeedAsync(factory);
        factory.Isms.Responder = _ => new HttpResponseMessage(status);
        var admin = As(factory, Admin, CurrentUser.Admin);

        var summary = await admin.GetFromJsonAsync<JsonElement>("/api/admin/summary");
        Assert.Equal("lms", summary.GetProperty("source").GetString());
        Assert.Equal(2, summary.GetProperty("totals").GetProperty("students").GetInt32());
        Assert.False(string.IsNullOrWhiteSpace(summary.GetProperty("note").GetString()));

        var students = await admin.GetFromJsonAsync<JsonElement>("/api/admin/users?kind=students&search=abad");
        Assert.Equal("lms", students.GetProperty("source").GetString());
        Assert.Equal("Abad, Lia", Assert.Single(students.GetProperty("items").EnumerateArray()).GetProperty("name").GetString());
    }

    // ------------------------------------------------------------ activity and learning

    private async Task<long> PublishAsync(long module, string title, string? dueAt = null) =>
        (await Json(await AsTeacher().PostAsJsonAsync("/api/classes/class-a/coursework", new { type = "assignment", moduleId = module, title, maxPoints = 10, status = "published", dueAt })))
        .GetProperty("id").GetInt64();

    private async Task<long> HandInAsync(string student, long coursework) =>
        (await Json(await AsStudent(student).PostAsJsonAsync($"/api/classes/class-a/coursework/{coursework}/submissions", new { text = "My answer" })))
        .GetProperty("id").GetInt64();

    [Fact]
    public async Task Activity_counts_each_day_from_real_rows_and_has_no_filler()
    {
        var module = await SeedAsync();
        var empty = await Get("/api/admin/activity");
        Assert.Equal(7, empty.GetProperty("series").GetArrayLength());
        Assert.All(empty.GetProperty("series").EnumerateArray(), day => Assert.Equal(0, day.GetProperty("materials").GetInt32() + day.GetProperty("submissions").GetInt32() + day.GetProperty("changes").GetInt32()));
        Assert.Equal(0, empty.GetProperty("classes").GetArrayLength());

        // Two days ago: one material. Today: an assignment and Lia's work.
        _factory.Time.Now = _factory.Time.Now.AddDays(-2);
        await AsTeacher().PostAsJsonAsync("/api/classes/class-a/materials", new { moduleId = module, title = "Week 1", kind = "Reading" });
        _factory.Time.Now = _factory.Time.Now.AddDays(2);
        var work = await PublishAsync(module, "ERD");
        await HandInAsync(Lia, work);

        var activity = await Get("/api/admin/activity?days=7");
        var series = activity.GetProperty("series").EnumerateArray().ToList();
        Assert.Equal("2026-11-16", series[^1].GetProperty("date").GetString());
        Assert.Equal(1, series[^3].GetProperty("materials").GetInt32());
        Assert.Equal(0, series[^1].GetProperty("materials").GetInt32());
        Assert.Equal(1, series[^1].GetProperty("coursework").GetInt32());
        Assert.Equal(1, series[^1].GetProperty("submissions").GetInt32());
        Assert.Equal(1, series[^1].GetProperty("studentsSubmitting").GetInt32());
        Assert.True(series[^1].GetProperty("changes").GetInt32() >= 1);
        var busiest = Assert.Single(activity.GetProperty("classes").EnumerateArray());
        Assert.Equal(("IT 201 Data Structures", 2, 1), (busiest.GetProperty("name").GetString(), busiest.GetProperty("newContent").GetInt32(), busiest.GetProperty("submissions").GetInt32()));
        // Recent activity names the instructor from the class, never an invented actor.
        Assert.Contains(activity.GetProperty("recent").EnumerateArray(), row => row.GetProperty("actorName").GetString() == "Ana Reyes");

        // A clock set back three days: what was recorded "later than now" is in no day of the period,
        // so it is in neither the day counts nor the class counts (the two always agree).
        _factory.Time.Now = _factory.Time.Now.AddDays(-3);
        var earlier = await Get("/api/admin/activity?days=7");
        Assert.All(earlier.GetProperty("series").EnumerateArray(), day => Assert.Equal(0, day.GetProperty("materials").GetInt32() + day.GetProperty("coursework").GetInt32() + day.GetProperty("submissions").GetInt32()));
        Assert.Equal(0, earlier.GetProperty("classes").GetArrayLength());

        Assert.Equal(HttpStatusCode.BadRequest, (await AsAdmin().GetAsync("/api/admin/activity?days=365")).StatusCode);
    }

    [Fact]
    public async Task Learning_figures_follow_the_gradebook_rules()
    {
        var module = await SeedAsync();
        var none = await Get("/api/admin/analytics");
        Assert.Equal(JsonValueKind.Null, none.GetProperty("submissionRate").ValueKind);
        Assert.Equal(JsonValueKind.Null, none.GetProperty("averageScore").ValueKind);

        var due = _factory.Time.Now.AddDays(1).UtcDateTime.ToString("o");
        var erd = await PublishAsync(module, "ERD", due);
        await PublishAsync(module, "Normal forms");
        await AsTeacher().PostAsJsonAsync("/api/classes/class-a/coursework", new { type = "assignment", moduleId = module, title = "Still a draft", maxPoints = 10 });
        var liaWork = await HandInAsync(Lia, erd);
        await HandInAsync(Max, erd);
        var graded = await AsTeacher().PutAsJsonAsync($"/api/classes/class-a/coursework/{erd}/submissions/{liaWork}/grade", new { points = 8 });
        Assert.True(graded.IsSuccessStatusCode, await graded.Content.ReadAsStringAsync());

        var analytics = await Get("/api/admin/analytics");
        Assert.Equal(2, analytics.GetProperty("classes").GetInt32());
        Assert.Equal(1, analytics.GetProperty("classesWithCoursework").GetInt32());
        // Two published pieces times the two students on the list; the draft and the dropped student are out.
        Assert.Equal(2, analytics.GetProperty("publishedCoursework").GetInt32());
        Assert.Equal(4, analytics.GetProperty("expected").GetInt32());
        Assert.Equal(2, analytics.GetProperty("handedIn").GetInt32());
        Assert.Equal(50m, analytics.GetProperty("submissionRate").GetDecimal());
        Assert.Equal(100m, analytics.GetProperty("onTimeRate").GetDecimal());
        Assert.Equal(80m, analytics.GetProperty("averageScore").GetDecimal());
        Assert.Equal(1, analytics.GetProperty("graded").GetInt32());
        Assert.Equal(1, analytics.GetProperty("awaitingGrading").GetInt32());
        var row = Assert.Single(analytics.GetProperty("byClass").EnumerateArray());
        Assert.Equal(("class-a", 2, 2, 50m), (row.GetProperty("classId").GetString(), row.GetProperty("students").GetInt32(), row.GetProperty("coursework").GetInt32(), row.GetProperty("submissionRate").GetDecimal()));
    }

    // ------------------------------------------------------------ courses, roles, integrations

    [Fact]
    public async Task Courses_are_the_synced_classes_with_what_the_LMS_holds()
    {
        var module = await SeedAsync();
        await AsTeacher().PostAsJsonAsync("/api/classes/class-a/materials", new { moduleId = module, title = "Week 1", kind = "Reading" });

        var active = await Get("/api/admin/courses?status=active");
        Assert.Equal(2, active.GetProperty("total").GetInt32());
        var first = active.GetProperty("items")[0];
        Assert.Equal(("class-a", 2, 1, 1), (first.GetProperty("id").GetString(), first.GetProperty("students").GetInt32(), first.GetProperty("modules").GetInt32(), first.GetProperty("materials").GetInt32()));
        Assert.Equal(3, (await Get("/api/admin/courses")).GetProperty("total").GetInt32());
        Assert.Equal("class-b", Assert.Single((await Get("/api/admin/courses?search=cruz")).GetProperty("items").EnumerateArray()).GetProperty("id").GetString());

        var detail = await Get("/api/admin/courses/class-a");
        Assert.Equal(["Abad, Lia", "Bas, Max", "Cao, Noel"], detail.GetProperty("students").EnumerateArray().Select(s => s.GetProperty("name").GetString()!).ToArray());
        Assert.False(detail.GetProperty("students")[2].GetProperty("active").GetBoolean());
        // A % or _ the admin types is matched as typed, not as a wildcard.
        Assert.Equal(0, (await Get("/api/admin/courses?search=%25")).GetProperty("total").GetInt32());
        Assert.Equal(HttpStatusCode.NotFound, (await AsAdmin().GetAsync("/api/admin/courses/nope")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await AsAdmin().GetAsync("/api/admin/courses?pageSize=1000")).StatusCode);
    }

    [Fact]
    public async Task Roles_list_the_ISMS_account_types_the_server_really_uses()
    {
        var roles = (await Get("/api/admin/roles")).GetProperty("items").EnumerateArray().ToDictionary(r => r.GetProperty("key").GetString()!);
        Assert.Equal([1], roles["admin"].GetProperty("ismsAccountTypes").EnumerateArray().Select(t => t.GetInt32()).ToArray());
        Assert.Equal([2], roles["instructor"].GetProperty("ismsAccountTypes").EnumerateArray().Select(t => t.GetInt32()).ToArray());
        Assert.Equal([33], roles["student"].GetProperty("ismsAccountTypes").EnumerateArray().Select(t => t.GetInt32()).ToArray());
    }

    [Fact]
    public async Task Integration_status_reports_what_is_true_right_now()
    {
        _factory.Isms.Responder = _ => new HttpResponseMessage(HttpStatusCode.Unauthorized);
        var items = (await Get("/api/admin/integrations")).GetProperty("items").EnumerateArray().ToDictionary(i => i.GetProperty("key").GetString()!, i => i.GetProperty("status").GetString());
        Assert.Equal("down", items["isms"]);
        Assert.Equal("ok", items["database"]);
        Assert.Equal("off", items["sync"]);
        Assert.Equal("off", items["sign-in"]);
        Assert.Equal("ok", items["meetings"]);

        _factory.Isms.Responder = _ => StubIsmsHandler.Page();
        items = (await Get("/api/admin/integrations")).GetProperty("items").EnumerateArray().ToDictionary(i => i.GetProperty("key").GetString()!, i => i.GetProperty("status").GetString());
        Assert.Equal("ok", items["isms"]);
    }

    // ------------------------------------------------------------ settings, audit, reports

    [Fact]
    public async Task Settings_are_saved_audited_by_name_only_and_shown_on_the_sign_in_page()
    {
        var before = await _factory.CreateClient().GetFromJsonAsync<JsonElement>("/api/lms/info");
        Assert.Equal("", before.GetProperty("schoolName").GetString());

        var bad = await AsAdmin().PutAsJsonAsync("/api/admin/settings", new { schoolName = new string('x', 121), supportEmail = "not an email", signInNotice = "" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.True((await Json(bad)).GetProperty("errors").TryGetProperty("supportEmail", out _));

        var saved = await AsAdmin().PutAsJsonAsync("/api/admin/settings", new { schoolName = " Riverside College ", supportEmail = "help@example.test", signInNotice = "Enrollment week: sign in with your school email." });
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal("Riverside College", (await Json(saved)).GetProperty("values").GetProperty("schoolName").GetString());
        Assert.Equal(Admin, (await Json(saved)).GetProperty("updatedBy").GetString());

        var info = await _factory.CreateClient().GetFromJsonAsync<JsonElement>("/api/lms/info");
        Assert.Equal("Riverside College", info.GetProperty("schoolName").GetString());
        Assert.Equal("Enrollment week: sign in with your school email.", info.GetProperty("signInNotice").GetString());

        // Saving the same values again writes nothing.
        await AsAdmin().PutAsJsonAsync("/api/admin/settings", new { schoolName = "Riverside College", supportEmail = "help@example.test", signInNotice = "Enrollment week: sign in with your school email." });
        var audit = await Get("/api/admin/audit?category=system");
        var row = Assert.Single(audit.GetProperty("items").EnumerateArray());
        Assert.Equal("Changed school name, support email, sign-in notice", row.GetProperty("summary").GetString());
        Assert.DoesNotContain("Riverside", row.GetRawText());
        Assert.Equal("admin", row.GetProperty("actorRole").GetString());
    }

    [Fact]
    public async Task The_audit_log_filters_by_category_role_text_and_date()
    {
        var module = await SeedAsync();
        _factory.Time.Now = _factory.Time.Now.AddDays(-3);
        await AsTeacher().PostAsJsonAsync("/api/classes/class-a/materials", new { moduleId = module, title = "Week 1", kind = "Reading" });
        _factory.Time.Now = _factory.Time.Now.AddDays(3);
        await AsAdmin().PutAsJsonAsync("/api/admin/settings", new { schoolName = "Riverside College", supportEmail = "", signInNotice = "" });

        var all = await Get("/api/admin/audit");
        Assert.Equal(2, all.GetProperty("total").GetInt32());
        Assert.Equal("system", all.GetProperty("items")[0].GetProperty("category").GetString());
        Assert.Equal(["content", "system"], all.GetProperty("categories").EnumerateArray().Select(c => c.GetString()!).ToArray());

        Assert.Equal(1, (await Get("/api/admin/audit?category=content")).GetProperty("total").GetInt32());
        Assert.Equal(1, (await Get("/api/admin/audit?role=instructor")).GetProperty("total").GetInt32());
        Assert.Equal(1, (await Get("/api/admin/audit?search=school%20name")).GetProperty("total").GetInt32());
        Assert.Equal(1, (await Get("/api/admin/audit?from=2026-11-16")).GetProperty("total").GetInt32());
        Assert.Equal(1, (await Get("/api/admin/audit?to=2026-11-15")).GetProperty("total").GetInt32());
        Assert.Equal(HttpStatusCode.BadRequest, (await AsAdmin().GetAsync("/api/admin/audit?from=yesterday")).StatusCode);
    }

    [Fact]
    public async Task Reports_download_as_csv_that_a_spreadsheet_will_not_run_and_the_download_is_audited()
    {
        await SeedAsync();
        await _factory.WithDbAsync(async db =>
        {
            db.IsmsClasses.Add(new IsmsClass { Id = "class-x", ScheduleId = "SCH-9", SubjectId = 109, SubjectCode = "=HYPERLINK(\"x\")", SubjectName = "Risky, \"quoted\"", InstructorId = "EMP-9", InstructorName = "Cy Dee", IsActive = true });
            return await db.SaveChangesAsync();
        });

        var response = await AsAdmin().GetAsync("/api/admin/reports/classes");
        Assert.Equal("text/csv", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("lms-classes-2026-11-16.csv", response.Content.Headers.ContentDisposition?.FileNameStar ?? response.Content.Headers.ContentDisposition?.FileName);
        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(Encoding.UTF8.GetPreamble(), bytes[..3]);
        var lines = Encoding.UTF8.GetString(bytes[3..]).Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal("Subject code,Subject,Section,Instructor,Term,Students,Modules,Materials,Coursework,Last activity", lines[0]);
        Assert.Equal(4, lines.Length);
        Assert.Contains(lines, line => line.StartsWith("\"'=HYPERLINK(\"\"x\"\")\",\"Risky, \"\"quoted\"\"\",", StringComparison.Ordinal));
        Assert.Contains(lines, line => line.StartsWith("IT 201,Data Structures,BSIT 2-A,Ana Reyes,2026-2027 · 2nd Semester,2,1,0,0,", StringComparison.Ordinal));

        foreach (var key in new[] { "learning", "accounts", "audit" })
            Assert.Equal(HttpStatusCode.OK, (await AsAdmin().GetAsync($"/api/admin/reports/{key}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await AsAdmin().GetAsync("/api/admin/reports/grades")).StatusCode);

        var downloads = await Get("/api/admin/audit?category=reports");
        Assert.Equal(4, downloads.GetProperty("total").GetInt32());
        Assert.Equal(4, (await Get("/api/admin/reports")).GetProperty("items").GetArrayLength());
    }
}
