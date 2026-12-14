using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Lms.Api.Identity;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Lms.Api.Tests;

/// <summary>
/// Sign-in with ISMS accounts through the gateway (Phase B): the LMS checks the email and password
/// with the gateway's POST /api/auth/login and keeps a session behind an HttpOnly cookie.
/// The demo identity is off here, as on a real server.
/// </summary>
public sealed class AuthTests : IDisposable
{
    private const string LoginPath = "/api/auth/login";
    private const string Origin = LmsApiFactory.AllowedOrigin;
    private const string Email = "ana@tmcc.edu.ph";

    private readonly LmsApiFactory _factory = new LmsApiFactory()
        .With("Isms:Api", "gateway")
        .With("Isms:ClientId", "")
        .With("Isms:MaxRequestsPerMinute", "60000")
        .With(DemoIdentity.EnabledSetting, "false");

    public void Dispose() => _factory.Dispose();

    private StubIsmsHandler Isms => _factory.Isms;

    // ------------------------------------------------------------ helpers

    private HttpClient Client() => _factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false, AllowAutoRedirect = false });

    private static object Accounts(params (string Id, int Type, string FirstName)[] accounts) => new
    {
        email = Email,
        accounts = accounts.Select(a => new { userId = a.Id, userName = a.Id.ToLowerInvariant(), firstName = a.FirstName, userType = a.Type }),
    };

    /// <summary>The gateway's error body: a problem whose title is a sentence (Isms.Api AuthController).</summary>
    private static object GatewayProblem(string title, int status) => new { type = "https://tools.ietf.org/html/rfc9110", title, status };

    private void GatewayLogin(Func<HttpResponseMessage> answer) =>
        Isms.Responder = req => req.RequestUri!.AbsolutePath == LoginPath ? answer() : new HttpResponseMessage(HttpStatusCode.NotFound);

    private void GatewayLogin(object body, HttpStatusCode status = HttpStatusCode.OK) => GatewayLogin(() => StubIsmsHandler.Json(body, status));

    private static Task<HttpResponseMessage> Login(HttpClient client, string email = Email, string password = "correct horse", string? origin = Origin, string? cookie = null) =>
        Send(client, HttpMethod.Post, LoginPath, new { email, password }, cookie, origin);

    private static Task<HttpResponseMessage> Send(HttpClient client, HttpMethod method, string path, object? body = null, string? cookie = null, string? origin = Origin)
    {
        var request = new HttpRequestMessage(method, path);
        if (body is not null) request.Content = JsonContent.Create(body);
        if (origin is not null) request.Headers.Add("Origin", origin);
        if (cookie is not null) request.Headers.Add("Cookie", cookie);
        return client.SendAsync(request);
    }

    private static Task<HttpResponseMessage> Get(HttpClient client, string path, string? cookie = null) => Send(client, HttpMethod.Get, path, cookie: cookie, origin: null);

    /// <summary>The session cookie a response sets, as a Cookie header value.</summary>
    private static string CookieOf(HttpResponseMessage response)
    {
        var value = SetCookieOf(response) ?? throw new InvalidOperationException("No session cookie was set.");
        return value.Split(';')[0];
    }

    private static string? SetCookieOf(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var values)
            ? values.LastOrDefault(v => v.StartsWith($"{AuthOptions.CookieName}=", StringComparison.Ordinal) && !v.StartsWith($"{AuthOptions.CookieName}=;", StringComparison.Ordinal))
            : null;

    private static async Task<JsonElement> JsonOf(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    private static async Task<string?> CodeOf(HttpResponseMessage response) =>
        (await JsonOf(response)).TryGetProperty("code", out var code) ? code.GetString() : null;

    private async Task<string> SignInAsStudent(HttpClient client)
    {
        GatewayLogin(Accounts(("STU-1", 33, "Ana")));
        var response = await Login(client);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return CookieOf(response);
    }

    // ------------------------------------------------------------ signing in

    [Fact]
    public async Task A_student_signs_in_and_the_cookie_is_httponly_lax_and_secure()
    {
        using var client = Client();
        GatewayLogin(Accounts(("STU-1", 33, "Ana")));

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await JsonOf(response);
        Assert.Equal("signedIn", body.GetProperty("status").GetString());
        Assert.Equal("STU-1", body.GetProperty("user").GetProperty("id").GetString());
        Assert.Equal("student", body.GetProperty("user").GetProperty("role").GetString());
        Assert.Equal("Ana", body.GetProperty("user").GetProperty("name").GetString());

        var setCookie = SetCookieOf(response)!.ToLowerInvariant();
        Assert.Contains("httponly", setCookie);
        Assert.Contains("samesite=lax", setCookie);
        Assert.Contains("secure", setCookie);
        Assert.Contains("path=/", setCookie);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());

        // The password went to the gateway (with the LMS's key), and only there.
        var sent = Assert.Single(Isms.RequestsTo(LoginPath));
        Assert.Equal(HttpMethod.Post, sent.Method);
        Assert.Equal(LmsApiFactory.ApiKey, sent.Headers.GetValues("X-Api-Key").Single());
    }

    [Fact]
    public async Task The_cookie_opens_the_workspace_and_the_session_says_who_is_signed_in()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);

        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/me/overview", cookie)).StatusCode);
        var session = await JsonOf(await Get(client, "/api/auth/session", cookie));
        Assert.Equal("accounts", session.GetProperty("mode").GetString());
        Assert.Equal("STU-1", session.GetProperty("user").GetProperty("id").GetString());

        // No cookie: nobody.
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/me/overview")).StatusCode);
        var anonymous = await JsonOf(await Get(client, "/api/auth/session"));
        Assert.Equal(JsonValueKind.Null, anonymous.GetProperty("user").ValueKind);
    }

    [Fact]
    public async Task Staff_sign_in_as_instructors()
    {
        using var client = Client();
        GatewayLogin(Accounts(("EMP-7", 2, "Ben")));

        var body = await JsonOf(await Login(client));

        Assert.Equal("instructor", body.GetProperty("user").GetProperty("role").GetString());
        Assert.Equal("EMP-7", body.GetProperty("user").GetProperty("id").GetString());
    }

    [Fact]
    public async Task Only_the_token_hash_is_stored()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);
        var token = cookie[(AuthOptions.CookieName.Length + 1)..];

        var stored = await _factory.WithDbAsync(db => Task.FromResult(db.UserSessions.Single()));

        Assert.NotEqual(token, stored.TokenHash);
        Assert.Equal(SessionStore.Hash(token), stored.TokenHash);
    }

    // ------------------------------------------------------------ refused sign-ins

    [Fact]
    public async Task A_wrong_password_is_a_401_and_sets_no_session()
    {
        using var client = Client();
        GatewayLogin(GatewayProblem("Invalid email or password.", 401), HttpStatusCode.Unauthorized);

        var response = await Login(client, password: "wrong");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("invalid_credentials", await CodeOf(response));
        Assert.Null(SetCookieOf(response));
    }

    [Fact]
    public async Task Five_wrong_passwords_make_the_email_wait_without_asking_the_gateway_again()
    {
        using var client = Client();
        GatewayLogin(GatewayProblem("Invalid email or password.", 401), HttpStatusCode.Unauthorized);
        for (var i = 0; i < 5; i++) await Login(client, password: "wrong");

        var response = await Login(client, password: "maybe this one");

        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.Equal("too_many_attempts", await CodeOf(response));
        Assert.NotNull(response.Headers.RetryAfter);
        Assert.Equal(5, Isms.RequestsTo(LoginPath).Count());

        // After the window, the email may try again.
        _factory.Time.Now += TimeSpan.FromMinutes(16);
        GatewayLogin(Accounts(("STU-1", 33, "Ana")));
        Assert.Equal(HttpStatusCode.OK, (await Login(client)).StatusCode);
    }

    [Fact]
    public async Task An_inactive_account_is_a_403()
    {
        using var client = Client();
        GatewayLogin(GatewayProblem("The account is inactive.", 403), HttpStatusCode.Forbidden);

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("account_inactive", await CodeOf(response));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "isms_unauthorized")]
    [InlineData(HttpStatusCode.Forbidden, "isms_forbidden")]
    public async Task A_rejected_LMS_key_or_missing_scope_is_never_the_persons_fault(HttpStatusCode gatewayStatus, string code)
    {
        using var client = Client();
        // What the gateway sends when it rejects the key itself: no login title.
        GatewayLogin(() => new HttpResponseMessage(gatewayStatus));

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal(code, await CodeOf(response));
    }

    [Fact]
    public async Task A_guardian_is_turned_away_with_a_clear_reason()
    {
        using var client = Client();
        GatewayLogin(Accounts(("GRD-1", 22, "Carla")));

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("no_lms_account", await CodeOf(response));
        Assert.Contains("Guardian", (await JsonOf(response)).GetProperty("title").GetString());
        Assert.Null(SetCookieOf(response));
    }

    [Fact]
    public async Task An_account_type_the_LMS_has_no_role_for_cannot_sign_in()
    {
        using var client = Client();
        GatewayLogin(Accounts(("REG-1", 7, "Rita")));

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("no_lms_account", await CodeOf(response));
    }

    [Fact]
    public async Task A_super_admin_signs_in_as_an_admin_and_opens_only_the_admin_workspace()
    {
        using var client = Client();
        GatewayLogin(Accounts(("ADM-1", 1, "Root")));

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("admin", (await JsonOf(response)).GetProperty("user").GetProperty("role").GetString());
        var cookie = CookieOf(response);
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/admin/roles", cookie)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Get(client, "/api/me/overview", cookie)).StatusCode);
    }

    [Fact]
    public async Task A_sign_in_is_remembered_after_the_session_ends()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);
        await Send(client, HttpMethod.Post, "/api/auth/logout", cookie: cookie);

        var (activity, audit) = await _factory.WithDbAsync(async db => (
            await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.SingleAsync(db.UserActivity),
            await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.SingleAsync(db.AuditLog)));
        Assert.Equal(("STU-1", "student", "Ana", 1), (activity.UserId, activity.Role, activity.Name, activity.SignInCount));
        Assert.Equal(("auth", "signed in", "STU-1"), (audit.Category, audit.Action, audit.ActorId));
    }

    [Fact]
    public async Task Missing_fields_are_a_validation_problem_and_the_gateway_is_not_asked()
    {
        using var client = Client();

        var response = await Login(client, email: " ", password: "");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await JsonOf(response)).GetProperty("errors");
        Assert.True(errors.TryGetProperty("email", out _));
        Assert.True(errors.TryGetProperty("password", out _));
        Assert.Empty(Isms.Requests);
    }

    [Fact]
    public async Task A_gateway_outage_is_a_503_and_the_sign_in_is_not_retried()
    {
        using var client = Client();
        GatewayLogin(() => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));

        var response = await Login(client);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Single(Isms.RequestsTo(LoginPath));
    }

    [Fact]
    public async Task A_gateway_429_holds_sign_ins_but_not_the_rest_of_ISMS()
    {
        using var client = Client();
        GatewayLogin(() => new HttpResponseMessage(HttpStatusCode.TooManyRequests));

        var first = await Login(client);
        var second = await Login(client);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, first.StatusCode);
        Assert.Equal("sign_in_busy", await CodeOf(first));
        Assert.Equal("sign_in_busy", await CodeOf(second));
        Assert.Single(Isms.RequestsTo(LoginPath));

        // The sync and the status check still reach the gateway.
        await Get(client, "/api/isms/status");
        Assert.Single(Isms.RequestsTo("/api/terms/current"));
    }

    // ------------------------------------------------------------ several accounts on one email

    [Fact]
    public async Task An_email_with_several_accounts_picks_one_and_only_from_the_verified_list()
    {
        using var client = Client();
        GatewayLogin(Accounts(("STU-1", 33, "Ana"), ("EMP-7", 2, "Ana"), ("GRD-1", 22, "Ana")));

        var login = await Login(client);
        var body = await JsonOf(login);
        Assert.Equal("chooseAccount", body.GetProperty("status").GetString());
        var accounts = body.GetProperty("accounts").EnumerateArray().ToList();
        Assert.Equal(["student", "instructor"], accounts.Select(a => a.GetProperty("role").GetString()));
        // The browser gets keys, not ISMS ids, so it cannot name an account ISMS did not verify.
        Assert.DoesNotContain("STU-1", body.ToString());
        var pending = CookieOf(login);

        // Picking is all a pending session can do.
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/me/overview", pending)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(client, HttpMethod.Post, "/api/auth/choose", new { key = "7" }, pending)).StatusCode);

        var chosen = await Send(client, HttpMethod.Post, "/api/auth/choose", new { key = accounts[1].GetProperty("key").GetString() }, pending);

        Assert.Equal(HttpStatusCode.OK, chosen.StatusCode);
        Assert.Equal("EMP-7", (await JsonOf(chosen)).GetProperty("user").GetProperty("id").GetString());
        var cookie = CookieOf(chosen);
        Assert.NotEqual(pending, cookie);
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/me/overview", cookie)).StatusCode);
        // The pending cookie is used up.
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(client, HttpMethod.Post, "/api/auth/choose", new { key = "0" }, pending)).StatusCode);
    }

    [Fact]
    public async Task The_choice_times_out_after_five_minutes()
    {
        using var client = Client();
        GatewayLogin(Accounts(("STU-1", 33, "Ana"), ("EMP-7", 2, "Ana")));
        var pending = CookieOf(await Login(client));

        _factory.Time.Now += TimeSpan.FromMinutes(6);
        var response = await Send(client, HttpMethod.Post, "/api/auth/choose", new { key = "0" }, pending);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("choice_expired", await CodeOf(response));
    }

    // ------------------------------------------------------------ session life

    [Fact]
    public async Task Signing_out_ends_the_session_on_the_server()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);

        var logout = await Send(client, HttpMethod.Post, "/api/auth/logout", cookie: cookie);

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Contains(logout.Headers.GetValues("Set-Cookie"), v => v.StartsWith($"{AuthOptions.CookieName}=;", StringComparison.Ordinal));
        // A copy of the old cookie is worthless.
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/me/overview", cookie)).StatusCode);
    }

    [Fact]
    public async Task A_session_ends_after_30_minutes_without_a_request()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);

        _factory.Time.Now += TimeSpan.FromMinutes(29);
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/me/overview", cookie)).StatusCode);
        _factory.Time.Now += TimeSpan.FromMinutes(29);
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/me/overview", cookie)).StatusCode);
        _factory.Time.Now += TimeSpan.FromMinutes(31);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/me/overview", cookie)).StatusCode);
    }

    [Fact]
    public async Task A_session_ends_12_hours_after_sign_in_however_active()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);

        for (var hour = 0; hour < 23; hour++)
        {
            _factory.Time.Now += TimeSpan.FromMinutes(30) - TimeSpan.FromSeconds(1);
            await Get(client, "/api/me/overview", cookie);
        }
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/me/overview", cookie)).StatusCode);

        _factory.Time.Now += TimeSpan.FromMinutes(30);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/me/overview", cookie)).StatusCode);
    }

    [Fact]
    public async Task Signing_in_again_ends_the_previous_session()
    {
        using var client = Client();
        var first = await SignInAsStudent(client);

        var second = await Login(client, cookie: first);

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.NotEqual(first, CookieOf(second));
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/me/overview", first)).StatusCode);
    }

    // ------------------------------------------------------------ requests from other sites

    [Fact]
    public async Task Sign_in_needs_an_allowed_origin()
    {
        using var client = Client();
        GatewayLogin(Accounts(("STU-1", 33, "Ana")));

        Assert.Equal(HttpStatusCode.Forbidden, (await Login(client, origin: null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Login(client, origin: "https://evil.example")).StatusCode);
        Assert.Empty(Isms.Requests);
    }

    [Fact]
    public async Task A_change_sent_with_the_cookie_needs_an_allowed_origin()
    {
        using var client = Client();
        var cookie = await SignInAsStudent(client);

        var response = await Send(client, HttpMethod.Post, "/api/auth/logout", cookie: cookie, origin: "https://evil.example");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/me/overview", cookie)).StatusCode);
    }

    [Fact]
    public async Task The_browser_may_send_the_cookie_cross_origin_from_the_allowed_client()
    {
        using var client = Client();
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/auth/login");
        request.Headers.Add("Origin", Origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type");

        var response = await client.SendAsync(request);

        Assert.Equal("true", response.Headers.GetValues("Access-Control-Allow-Credentials").Single());
        Assert.Equal(Origin, response.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    // ------------------------------------------------------------ demo identity and ISMS lists

    [Fact]
    public async Task Demo_headers_are_ignored_when_the_demo_identity_is_off()
    {
        using var client = Client();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/me/overview");
        request.Headers.Add(DemoIdentity.UserHeader, "EMP-7");
        request.Headers.Add(DemoIdentity.RoleHeader, CurrentUser.Instructor);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(request)).StatusCode);
    }

    [Fact]
    public async Task ISMS_lists_need_a_signed_in_instructor()
    {
        using var client = Client();
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/subjects")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(client, "/api/classes")).StatusCode);

        var student = await SignInAsStudent(client);
        Assert.Equal(HttpStatusCode.Forbidden, (await Get(client, "/api/instructors", student)).StatusCode);

        GatewayLogin(Accounts(("EMP-7", 2, "Ben")));
        var instructor = CookieOf(await Login(client, email: "ben@tmcc.edu.ph"));
        Isms.Responder = req => req.RequestUri!.AbsolutePath == "/api/classes"
            ? StubIsmsHandler.Json(new { schoolYearId = 1, page = 1, pageSize = 200, items = Array.Empty<object>() })
            : new HttpResponseMessage(HttpStatusCode.NotFound);
        Assert.Equal(HttpStatusCode.OK, (await Get(client, "/api/subjects", instructor)).StatusCode);
    }
}

/// <summary>Where sign-in exists, and where the demo identity may be on.</summary>
public sealed class AuthModeTests
{
    [Fact]
    public async Task Without_the_gateway_there_is_no_sign_in_and_the_session_says_demo()
    {
        using var factory = new LmsApiFactory();
        using var client = factory.CreateClient();

        var session = JsonDocument.Parse(await client.GetStringAsync("/api/auth/session")).RootElement;
        Assert.Equal("demo", session.GetProperty("mode").GetString());

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login") { Content = JsonContent.Create(new { email = "a@b.c", password = "x" }) };
        request.Headers.Add("Origin", LmsApiFactory.AllowedOrigin);
        Assert.Equal(HttpStatusCode.NotFound, (await client.SendAsync(request)).StatusCode);
    }

    [Fact]
    public async Task Neither_sign_in_nor_demo_identity_is_mode_none()
    {
        using var factory = new LmsApiFactory().With(DemoIdentity.EnabledSetting, "false");
        using var client = factory.CreateClient();

        var session = JsonDocument.Parse(await client.GetStringAsync("/api/auth/session")).RootElement;
        Assert.Equal("none", session.GetProperty("mode").GetString());
    }

    [Fact]
    public void The_server_refuses_to_start_with_the_demo_identity_outside_development()
    {
        using var factory = new LmsApiFactory().InEnvironment("Production");

        var error = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());
        Assert.Contains(DemoIdentity.EnabledSetting, error.Message);
    }
}
