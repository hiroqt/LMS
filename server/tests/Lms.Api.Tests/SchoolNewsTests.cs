using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lms.Api.Identity;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;

namespace Lms.Api.Tests;

/// <summary>
/// School announcements and employee birthdays read from ISMS (D-107): who sees which post, that
/// birthdays never reach a student, and what happens when ISMS is down.
/// </summary>
public sealed class SchoolNewsTests : IDisposable
{
    private const string AnnouncementsPath = "/api/announcements";
    private const string BirthdaysPath = "/api/birthdays";
    private const string MyAnnouncements = "/api/me/school-announcements";
    private const string MyBirthdays = "/api/me/birthdays";

    // Fictional records only.
    private const string Teacher = "EMP-1";
    private const string Lia = "STU-1";

    private readonly LmsApiFactory _factory = new LmsApiFactory()
        .With("Isms:Api", "gateway")
        .With("Isms:ClientId", "")
        .With("Isms:MaxRequestsPerMinute", "60000");

    public void Dispose() => _factory.Dispose();

    private StubIsmsHandler Isms => _factory.Isms;

    private HttpClient As(string id, string role)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(DemoIdentity.UserHeader, id);
        client.DefaultRequestHeaders.Add(DemoIdentity.RoleHeader, role);
        return client;
    }

    private HttpClient AsTeacher(string id = Teacher) => As(id, CurrentUser.Instructor);
    private HttpClient AsStudent(string id = Lia) => As(id, CurrentUser.Student);

    private static object Post(string refId, int audience, int branchId, bool hasAttachments = false) => new
    {
        refId, subject = $"Post {refId}", details = "Line one\nLine two", audience, branchId, postedAt = "2026-11-16T09:30:00+08:00", postedBy = "Grace Mendoza", hasAttachments,
    };

    /// <summary>Every kind of post, whatever was asked: the LMS must not rely on ISMS's filter alone.</summary>
    private static readonly object[] Everything =
    [
        Post("all-all", 1, 0), Post("all-b1", 1, 1), Post("all-b2", 1, 2),
        Post("staff-all", 2, 0), Post("staff-b1", 2, 1), Post("staff-b2", 2, 2),
        Post("stud-all", 3, 0), Post("stud-b1", 3, 1), Post("stud-b2", 3, 2),
    ];

    private static object Birthday(string first, string date) =>
        new { firstName = first, middleName = "Q", lastName = "Aquino", suffix = (string?)null, position = "Librarian", departmentName = "Library", date };

    /// <param name="branch">The branch ISMS gives every person; null for none.</param>
    private void IsmsAnswers(int? branch = 1, HttpStatusCode? down = null) => Isms.Responder = request =>
    {
        if (down is { } status) return new HttpResponseMessage(status);
        var path = request.RequestUri!.AbsolutePath;
        if (path.StartsWith("/api/students/") || path.StartsWith("/api/employees/")) return StubIsmsHandler.Json(new { refId = "x", firstName = "X", branchId = branch, status = 1 });
        if (path == AnnouncementsPath) return StubIsmsHandler.Json(new { items = Everything });
        if (path == BirthdaysPath) return StubIsmsHandler.Json(new { weekStart = "2026-11-16", weekEnd = "2026-11-22", items = new[] { Birthday("Teresa", "2026-11-18") } });
        return new HttpResponseMessage(HttpStatusCode.NotFound);
    };

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
    }

    private static async Task<string[]> Ids(HttpClient client) =>
        [.. (await Json(await client.GetAsync(MyAnnouncements))).GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetString()!)];

    // ------------------------------------------------------------ who sees which post

    [Fact]
    public async Task A_student_gets_posts_for_everyone_and_for_students_of_every_branch_or_their_own()
    {
        IsmsAnswers(branch: 1);
        Assert.Equal(["all-all", "all-b1", "stud-all", "stud-b1"], await Ids(AsStudent()));
        Assert.Equal("?audience=students&branchId=1", Assert.Single(Isms.RequestsTo(AnnouncementsPath)).RequestUri!.Query);
        Assert.Single(Isms.RequestsTo($"/api/students/{Lia}"));
    }

    [Fact]
    public async Task An_instructor_gets_posts_for_everyone_and_for_personnel_of_every_branch_or_their_own()
    {
        IsmsAnswers(branch: 2);
        Assert.Equal(["all-all", "all-b2", "staff-all", "staff-b2"], await Ids(AsTeacher()));
        Assert.Equal("?audience=personnel&branchId=2", Assert.Single(Isms.RequestsTo(AnnouncementsPath)).RequestUri!.Query);
        Assert.Single(Isms.RequestsTo($"/api/employees/{Teacher}"));
    }

    [Fact]
    public async Task Someone_with_no_branch_in_ISMS_gets_only_posts_for_every_branch()
    {
        IsmsAnswers(branch: null);
        Assert.Equal(["all-all", "stud-all"], await Ids(AsStudent()));
        Assert.Equal("?audience=students", Assert.Single(Isms.RequestsTo(AnnouncementsPath)).RequestUri!.Query);
    }

    [Fact]
    public async Task The_audience_and_branch_cannot_be_chosen_in_the_request()
    {
        IsmsAnswers(branch: 1);
        var answer = await Json(await AsStudent().GetAsync(MyAnnouncements + "?audience=personnel&branchId=2&role=instructor"));
        Assert.Equal(["all-all", "all-b1", "stud-all", "stud-b1"], answer.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetString()!).ToArray());
    }

    [Fact]
    public async Task A_post_keeps_its_text_author_time_and_attachment_flag()
    {
        IsmsAnswers();
        Isms.Responder = Override(AnnouncementsPath, new { items = new[] { Post("p", 2, 1, hasAttachments: true) } });
        var post = (await Json(await AsTeacher().GetAsync(MyAnnouncements))).GetProperty("items")[0];
        Assert.Equal("Post p", post.GetProperty("title").GetString());
        Assert.Equal("Line one\nLine two", post.GetProperty("message").GetString());
        Assert.Equal("personnel", post.GetProperty("audience").GetString());
        Assert.Equal("Grace Mendoza", post.GetProperty("postedByName").GetString());
        Assert.Equal(new DateTimeOffset(2026, 11, 16, 1, 30, 0, TimeSpan.Zero), post.GetProperty("postedAt").GetDateTimeOffset());
        Assert.True(post.GetProperty("hasAttachments").GetBoolean());
    }

    [Fact]
    public async Task A_post_with_no_audience_or_branch_is_left_out()
    {
        IsmsAnswers();
        Isms.Responder = Override(AnnouncementsPath, new { items = new object[] { Post("ok", 1, 0), Post("odd", 9, 0), new { refId = "none", subject = "No audience", branchId = 0 }, new { refId = "nobranch", subject = "No branch", audience = 1 } } });
        Assert.Equal(["ok"], await Ids(AsStudent()));
    }

    private Func<HttpRequestMessage, HttpResponseMessage> Override(string path, object body)
    {
        var rest = Isms.Responder;
        return request => request.RequestUri!.AbsolutePath == path ? StubIsmsHandler.Json(body) : rest(request);
    }

    // ------------------------------------------------------------ birthdays

    [Fact]
    public async Task An_instructor_gets_this_weeks_birthdays_of_their_branch()
    {
        IsmsAnswers(branch: 3);
        var week = await Json(await AsTeacher().GetAsync(MyBirthdays));
        Assert.Equal("2026-11-16", week.GetProperty("weekStart").GetString());
        Assert.Equal("2026-11-22", week.GetProperty("weekEnd").GetString());
        var person = Assert.Single(week.GetProperty("items").EnumerateArray());
        Assert.Equal("Teresa Aquino", person.GetProperty("name").GetString());
        Assert.Equal("2026-11-18", person.GetProperty("date").GetString());
        Assert.Equal("?branchId=3", Assert.Single(Isms.RequestsTo(BirthdaysPath)).RequestUri!.Query);
    }

    [Fact]
    public async Task A_student_is_refused_birthdays_and_ISMS_is_not_asked()
    {
        IsmsAnswers();
        var response = await AsStudent().GetAsync(MyBirthdays);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.DoesNotContain("Aquino", await response.Content.ReadAsStringAsync());
        Assert.Empty(Isms.Requests);
        // Nor do they come with the announcements.
        Assert.DoesNotContain("irthday", await (await AsStudent().GetAsync(MyAnnouncements)).Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task An_instructor_with_no_branch_gets_an_empty_week_and_no_other_branchs_birthdays()
    {
        IsmsAnswers(branch: null);
        var week = await Json(await AsTeacher().GetAsync(MyBirthdays));
        Assert.Empty(week.GetProperty("items").EnumerateArray());
        Assert.Equal("2026-11-16", week.GetProperty("weekStart").GetString());
        Assert.Empty(Isms.RequestsTo(BirthdaysPath));
    }

    [Fact]
    public async Task Last_weeks_birthdays_are_never_shown_as_this_weeks_when_ISMS_is_down()
    {
        IsmsAnswers();
        // Sunday 22 November, 23:30 in Manila; an hour later it is Monday there.
        _factory.Time.Now = new DateTimeOffset(2026, 11, 22, 15, 30, 0, TimeSpan.Zero);
        Assert.Single((await Json(await AsTeacher().GetAsync(MyBirthdays))).GetProperty("items").EnumerateArray());
        IsmsAnswers(down: HttpStatusCode.ServiceUnavailable);
        _factory.Time.Now = _factory.Time.Now.AddMinutes(20);
        Assert.True((await Json(await AsTeacher().GetAsync(MyBirthdays))).GetProperty("isStale").GetBoolean());
        _factory.Time.Now = _factory.Time.Now.AddMinutes(20);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await AsTeacher().GetAsync(MyBirthdays)).StatusCode);
    }

    // ------------------------------------------------------------ access

    [Theory]
    [InlineData(MyAnnouncements)]
    [InlineData(MyBirthdays)]
    public async Task Nobody_is_401_and_an_admin_is_403(string path)
    {
        IsmsAnswers();
        Assert.Equal(HttpStatusCode.Unauthorized, (await _factory.CreateClient().GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As("ADM-1", CurrentUser.Admin).GetAsync(path)).StatusCode);
        Assert.Empty(Isms.Requests);
    }

    // ------------------------------------------------------------ caching and failures

    [Fact]
    public async Task Readers_of_one_branch_share_one_read_and_the_two_sides_never_share()
    {
        IsmsAnswers();
        await Ids(AsStudent("STU-1"));
        await Ids(AsStudent("STU-1"));
        await Ids(AsStudent("STU-2"));
        Assert.Single(Isms.RequestsTo(AnnouncementsPath));
        Assert.Single(Isms.RequestsTo("/api/students/STU-1"));

        Assert.Equal(["all-all", "all-b1", "staff-all", "staff-b1"], await Ids(AsTeacher()));
        Assert.Equal(2, Isms.RequestsTo(AnnouncementsPath).Count());

        // Five minutes later the posts are read again; the branch is not.
        _factory.Time.Now = _factory.Time.Now.AddMinutes(6);
        await Ids(AsStudent("STU-1"));
        Assert.Equal(3, Isms.RequestsTo(AnnouncementsPath).Count());
        Assert.Single(Isms.RequestsTo("/api/students/STU-1"));
    }

    [Fact]
    public async Task A_full_shared_cache_does_not_cost_a_read_for_every_reader()
    {
        IsmsAnswers();
        var shared = _factory.Services.GetRequiredService<IMemoryCache>();
        // As a term's class lists do.
        for (var i = 0; i < 512; i++) shared.Set($"roster:{i}", i, new MemoryCacheEntryOptions { Size = 1 });
        await Ids(AsStudent("STU-1"));
        await Ids(AsStudent("STU-2"));
        await Ids(AsStudent("STU-1"));
        Assert.Single(Isms.RequestsTo(AnnouncementsPath));
        Assert.Single(Isms.RequestsTo("/api/students/STU-1"));
    }

    [Fact]
    public async Task With_ISMS_down_the_last_copy_is_used_and_marked_or_the_request_fails()
    {
        IsmsAnswers(down: HttpStatusCode.ServiceUnavailable);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await AsStudent().GetAsync(MyAnnouncements)).StatusCode);

        IsmsAnswers();
        Assert.False((await Json(await AsStudent().GetAsync(MyAnnouncements))).GetProperty("isStale").GetBoolean());
        IsmsAnswers(down: HttpStatusCode.ServiceUnavailable);
        _factory.Time.Now = _factory.Time.Now.AddMinutes(6);
        var copy = await Json(await AsStudent().GetAsync(MyAnnouncements));
        Assert.True(copy.GetProperty("isStale").GetBoolean());
        Assert.Equal(4, copy.GetProperty("items").GetArrayLength());
    }

    [Fact]
    public async Task A_gateway_without_the_routes_is_an_error_not_an_empty_list()
    {
        Isms.Responder = request => request.RequestUri!.AbsolutePath.StartsWith("/api/employees/") ? StubIsmsHandler.Json(new { refId = Teacher, branchId = 1 }) : new HttpResponseMessage(HttpStatusCode.NotFound);
        Assert.Equal(HttpStatusCode.BadGateway, (await AsTeacher().GetAsync(MyAnnouncements)).StatusCode);
        Assert.Equal(HttpStatusCode.BadGateway, (await AsTeacher().GetAsync(MyBirthdays)).StatusCode);
    }

    [Fact]
    public async Task Without_the_gateway_the_answer_says_there_is_no_source()
    {
        using var factory = new LmsApiFactory();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(DemoIdentity.UserHeader, Teacher);
        client.DefaultRequestHeaders.Add(DemoIdentity.RoleHeader, CurrentUser.Instructor);
        foreach (var path in new[] { MyAnnouncements, MyBirthdays })
        {
            var answer = await client.GetFromJsonAsync<JsonElement>(path);
            Assert.False(answer.GetProperty("available").GetBoolean());
            Assert.Equal(0, answer.GetProperty("items").GetArrayLength());
        }
    }
}
