using System.Net;
using System.Text.Json;
using Lms.Api.Classes;
using Lms.Api.Data;
using Lms.Api.Sync;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Tests;

/// <summary>The LMS reading from the school's centralized gateway (Isms:Api = "gateway").</summary>
public sealed class GatewayClientTests : IDisposable
{
    private readonly LmsApiFactory _factory = new LmsApiFactory()
        .With("Isms:Api", "gateway")
        // The gateway knows the LMS by its key alone.
        .With("Isms:ClientId", "")
        // No pacing delay between test requests.
        .With("Isms:MaxRequestsPerMinute", "60000");

    public void Dispose() => _factory.Dispose();

    private StubIsmsHandler Isms => _factory.Isms;

    private const string TermPath = "/api/terms/current";
    private const string ClassesPath = "/api/classes";

    private static string RosterPath(string scheduleRefId, int subjectId) => $"/api/classes/{scheduleRefId}/subjects/{subjectId}/roster";

    private static async Task<JsonElement> JsonOf(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    private static object Term(int? semesterId = 2) =>
        new { schoolYearId = 7, syFrom = "2026", syTo = "2027", semesterId, semesterName = semesterId is null ? null : "2nd Semester" };

    private static object Instructor(string refId, string name) => new { refId, name };

    private static object Meeting(string day, string? from, string? to, string? instructorRefId, int? roomId = 12) =>
        new { meetingId = 1, day, timeFrom = from, timeTo = to, roomId, roomName = "Room", modality = 1, modalityName = "Face to Face", instructorRefId, instructorName = "x", links = (string?)null };

    private static object Class(string scheduleRefId, int subjectId, object[] instructors, params object[] meetings) => new
    {
        scheduleRefId,
        schoolYearId = 7,
        semesterId = 2,
        sectionId = 31,
        sectionName = "BSIT 2-A",
        subjectId,
        subjectCode = "IT " + subjectId,
        subjectName = "Subject " + subjectId,
        units = 3.0m,
        instructors,
        meetings,
        someFutureField = true,
    };

    private static HttpResponseMessage ClassPage(int pageSize, params object[] items) =>
        StubIsmsHandler.Json(new { schoolYearId = 7, semesterId = 2, page = 1, pageSize, items });

    private static object Student(string studentRefId) => new
    {
        enrollmentId = "ENR-" + studentRefId,
        studentRefId,
        studentNo = "2026-0001",
        firstName = "Ana",
        middleName = "B",
        lastName = "Cruz",
        suffix = (string?)null,
        email = "ignored@example.test",
        entryType = "regular",
    };

    private static HttpResponseMessage Roster(string scheduleRefId, int subjectId, params object[] items) =>
        StubIsmsHandler.Json(new { scheduleRefId, subjectId, items });

    private Task<SyncResult> SyncAsync() =>
        _factory.WithServiceAsync<IsmsReferenceSync, SyncResult>(sync => sync.SyncAsync(CancellationToken.None));

    [Fact]
    public async Task Classes_are_the_current_terms_gateway_classes_one_per_instructor()
    {
        Isms.Responder = StubIsmsHandler.Routes(new()
        {
            [TermPath] = _ => StubIsmsHandler.Json(Term()),
            [ClassesPath] = _ => ClassPage(200,
                // Two instructors share one subject: one LMS class each, with their own meetings.
                Class("SCH-1", 101, [Instructor("EMP-7", "Maria Santos"), Instructor("EMP-9", "Jose Reyes")],
                    Meeting("Monday", "08:00", "09:30", "EMP-7"),
                    Meeting("Friday", "13:00", "14:30", "EMP-9"),
                    Meeting("TBA", null, null, "EMP-7", roomId: null)),
                // No instructor assigned yet: not a class until it has one.
                Class("SCH-2", 202, [])),
        });

        var response = await _factory.CreateClient().GetAsync("/api/classes?term=current");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await JsonOf(response);
        var term = body.GetProperty("term");
        Assert.Equal(7, term.GetProperty("schoolYearId").GetInt32());
        Assert.Equal("2026-2027", term.GetProperty("schoolYearName").GetString());
        Assert.Equal(2, term.GetProperty("semesterId").GetInt32());

        var items = body.GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(2, items.Count);
        var santos = items.Single(i => i.GetProperty("instructorId").GetString() == "EMP-7");
        Assert.Equal(ClassId.Create("SCH-1", 101, "EMP-7"), santos.GetProperty("id").GetString());
        Assert.Equal("Maria Santos", santos.GetProperty("instructorName").GetString());
        Assert.Equal("IT 101", santos.GetProperty("subjectCode").GetString());
        Assert.Equal("BSIT 2-A", santos.GetProperty("sectionName").GetString());
        var meetings = santos.GetProperty("meetings").EnumerateArray().ToList();
        Assert.Equal(["Monday", "TBA"], meetings.Select(m => m.GetProperty("day").GetString()));
        Assert.Equal("08:00", meetings[0].GetProperty("timeFrom").GetString());
        Assert.Equal("", meetings[1].GetProperty("timeFrom").GetString());
        Assert.Equal(0, meetings[1].GetProperty("roomId").GetInt32());

        var classesRequest = Isms.RequestsTo(ClassesPath).Single();
        Assert.Contains("syId=7", classesRequest.RequestUri!.Query);
        Assert.Contains("semesterId=2", classesRequest.RequestUri!.Query);
        Assert.Equal(LmsApiFactory.ApiKey, classesRequest.Headers.GetValues("X-Api-Key").Single());
        Assert.False(classesRequest.Headers.Contains("X-Client-Id"));
    }

    [Fact]
    public async Task The_class_list_is_followed_until_a_short_page()
    {
        _factory.With("Isms:PageSize", "2");
        Isms.Responder = StubIsmsHandler.Routes(new()
        {
            [ClassesPath] = request => request.RequestUri!.Query.Contains("page=1&")
                ? ClassPage(2, Class("SCH-1", 101, [Instructor("EMP-7", "Maria Santos")]), Class("SCH-1", 102, [Instructor("EMP-7", "Maria Santos")]))
                : ClassPage(2, Class("SCH-2", 103, [Instructor("EMP-7", "Maria Santos")])),
        });

        var body = await JsonOf(await _factory.CreateClient().GetAsync("/api/classes"));

        Assert.Equal(3, body.GetProperty("items").GetArrayLength());
        Assert.Equal(2, Isms.RequestsTo(ClassesPath).Count());
    }

    [Fact]
    public async Task Class_students_come_from_the_roster_of_the_schedule_and_subject()
    {
        Isms.Responder = StubIsmsHandler.Routes(new()
        {
            [ClassesPath] = _ => ClassPage(200, Class("SCH-1", 101, [Instructor("EMP-7", "Maria Santos")])),
            [RosterPath("SCH-1", 101)] = _ => Roster("SCH-1", 101, Student("STU-1"), Student("STU-2")),
        });
        var id = ClassId.Create("SCH-1", 101, "EMP-7");

        var response = await _factory.CreateClient().GetAsync($"/api/classes/{id}/students");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var items = (await JsonOf(response)).GetProperty("items");
        Assert.Equal(2, items.GetArrayLength());
        Assert.Equal("STU-1", items[0].GetProperty("studentId").GetString());
        Assert.Equal("ENR-STU-1", items[0].GetProperty("enrollmentId").GetString());
        Assert.Equal("Cruz", items[0].GetProperty("lastName").GetString());
        Assert.False(items[0].TryGetProperty("email", out _));
        // Any instructor can open this list, so the school ID number is not on it (D-108).
        Assert.False(items[0].TryGetProperty("studentNo", out _));
    }

    [Fact]
    public async Task Sync_keeps_a_class_list_per_subject_and_skips_a_roster_the_gateway_cannot_find()
    {
        Isms.Responder = StubIsmsHandler.Routes(new()
        {
            [TermPath] = _ => StubIsmsHandler.Json(Term()),
            [ClassesPath] = _ => ClassPage(200,
                Class("SCH-1", 101, [Instructor("EMP-7", "Maria Santos")]),
                Class("SCH-1", 102, [Instructor("EMP-9", "Jose Reyes")]),
                Class("SCH-1", 103, [Instructor("EMP-9", "Jose Reyes")])),
            // Same section, different subjects, different students (an irregular student in one).
            [RosterPath("SCH-1", 101)] = _ => Roster("SCH-1", 101, Student("STU-1"), Student("STU-2")),
            [RosterPath("SCH-1", 102)] = _ => Roster("SCH-1", 102, Student("STU-1")),
            // SCH-1 / 103 has no route: the stub answers 404.
        });

        var result = await SyncAsync();

        Assert.Null(result.Error);
        Assert.Equal("2026-2027 · 2nd Semester", result.TermName);
        Assert.Equal(3, result.ActiveClasses);
        Assert.Equal(3, result.Students);
        var first = ClassId.Create("SCH-1", 101, "EMP-7");
        var second = ClassId.Create("SCH-1", 102, "EMP-9");
        var third = ClassId.Create("SCH-1", 103, "EMP-9");
        Assert.Equal(2, await _factory.WithDbAsync(db => db.IsmsClassStudents.CountAsync(s => s.ClassId == first && s.IsActive)));
        Assert.Equal(1, await _factory.WithDbAsync(db => db.IsmsClassStudents.CountAsync(s => s.ClassId == second && s.IsActive)));
        Assert.Equal(0, await _factory.WithDbAsync(db => db.IsmsClassStudents.CountAsync(s => s.ClassId == third)));
        Assert.True((await _factory.WithDbAsync(db => db.IsmsClasses.SingleAsync(c => c.Id == third))).IsActive);
    }

    [Fact]
    public async Task Sync_saves_the_school_id_number_and_never_blanks_a_known_one()
    {
        var number = "2026-0001";
        Isms.Responder = StubIsmsHandler.Routes(new()
        {
            [TermPath] = _ => StubIsmsHandler.Json(Term()),
            [ClassesPath] = _ => ClassPage(200, Class("SCH-1", 101, [Instructor("EMP-7", "Maria Santos")])),
            [RosterPath("SCH-1", 101)] = _ => Roster("SCH-1", 101, new { enrollmentId = "ENR-1", studentRefId = "STU-1", studentNo = number, firstName = "Ana", middleName = "B", lastName = "Cruz" }),
        });
        Task<string?> Saved() => _factory.WithDbAsync(db => db.IsmsClassStudents.Select(s => s.StudentNo).SingleAsync());

        Assert.Null((await SyncAsync()).Error);
        Assert.Equal("2026-0001", await Saved());

        // Past the cache, ISMS answers again: a blank keeps the number, a new one replaces it.
        number = " ";
        _factory.Time.Now += TimeSpan.FromMinutes(10);
        await SyncAsync();
        Assert.Equal("2026-0001", await Saved());
        number = " 2026-0002 ";
        _factory.Time.Now += TimeSpan.FromMinutes(10);
        await SyncAsync();
        Assert.Equal("2026-0002", await Saved());
    }

    [Fact]
    public async Task No_open_semester_still_lists_the_open_school_years_classes()
    {
        Isms.Responder = StubIsmsHandler.Routes(new()
        {
            [TermPath] = _ => StubIsmsHandler.Json(Term(semesterId: null)),
            [ClassesPath] = _ => ClassPage(200, Class("SCH-1", 101, [Instructor("EMP-7", "Maria Santos")])),
        });

        var body = await JsonOf(await _factory.CreateClient().GetAsync("/api/classes?term=current"));

        Assert.Equal(JsonValueKind.Null, body.GetProperty("term").ValueKind);
        Assert.Equal(1, body.GetProperty("items").GetArrayLength());
        // No ids are sent, so the gateway picks the open school year itself.
        Assert.DoesNotContain("syId", Isms.RequestsTo(ClassesPath).Single().RequestUri!.Query);
    }

    [Fact]
    public async Task A_429_stops_further_requests_until_the_limit_window_has_passed()
    {
        Isms.Responder = _ => new HttpResponseMessage(HttpStatusCode.TooManyRequests);
        var client = _factory.CreateClient();

        var first = await client.GetAsync("/api/classes");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, first.StatusCode);
        Assert.Equal("isms_rate_limited", (await JsonOf(first)).GetProperty("code").GetString());
        Assert.Single(Isms.Requests); // 429 is not retried

        var second = await client.GetAsync("/api/subjects");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, second.StatusCode);
        Assert.Equal("isms_rate_limited", (await JsonOf(second)).GetProperty("code").GetString());
        Assert.True(second.Headers.Contains("Retry-After"));
        Assert.Single(Isms.Requests); // held back by the LMS, never sent
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "isms_unauthorized")]
    [InlineData(HttpStatusCode.Forbidden, "isms_forbidden")]
    public async Task A_rejected_key_or_missing_scope_is_a_502_configuration_problem(HttpStatusCode gatewayStatus, string code)
    {
        Isms.Responder = _ => new HttpResponseMessage(gatewayStatus);

        var response = await _factory.CreateClient().GetAsync("/api/classes");

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal(code, (await JsonOf(response)).GetProperty("code").GetString());
        Assert.Single(Isms.Requests); // not retried
    }

    [Fact]
    public async Task Status_probe_reports_a_rejected_key_and_an_accepted_one()
    {
        var client = _factory.CreateClient();

        Isms.Responder = _ => new HttpResponseMessage(HttpStatusCode.Unauthorized);
        var rejected = await JsonOf(await client.GetAsync("/api/isms/status"));
        Assert.True(rejected.GetProperty("reachable").GetBoolean());
        Assert.False(rejected.GetProperty("authorized").GetBoolean());

        Isms.Responder = StubIsmsHandler.Routes(new() { [TermPath] = _ => StubIsmsHandler.Json(Term()) });
        var accepted = await JsonOf(await client.GetAsync("/api/isms/status"));
        Assert.True(accepted.GetProperty("reachable").GetBoolean());
        Assert.True(accepted.GetProperty("authorized").GetBoolean());
        Assert.DoesNotContain(LmsApiFactory.ApiKey, accepted.GetRawText());
    }

    [Fact]
    public void The_gateway_needs_no_client_id_but_the_v1_api_still_does()
    {
        using var v1WithoutClientId = new LmsApiFactory().With("Isms:ClientId", "");
        Assert.ThrowsAny<Exception>(() => v1WithoutClientId.CreateClient());

        // This class's factory has no client id and starts.
        using var client = _factory.CreateClient();
    }
}
