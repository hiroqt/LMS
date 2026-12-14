using System.Threading.RateLimiting;
using Lms.Api.Files;
using Lms.Api.Isms;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Lms.Api.Identity;

public sealed record LoginInput(string? Email, string? Password);
public sealed record ChooseAccountInput(string? Key);
public sealed record AuthUser(string Id, string Role, string Name);
public sealed record AccountOption(string Key, string Role, string Name, string UserName);

/// <param name="Status"><c>signedIn</c> (see <paramref name="User"/>) or <c>chooseAccount</c> (see <paramref name="Accounts"/>).</param>
public sealed record SignInResponse(string Status, AuthUser? User, IReadOnlyList<AccountOption>? Accounts);

/// <param name="Mode">
/// <c>accounts</c>: sign in with ISMS email and password. <c>demo</c>: no sign-in; the client picks
/// who it is viewing as (Development and Demo mode). <c>none</c>: neither is set up.
/// </param>
public sealed record SessionResponse(string Mode, AuthUser? User);

/// <summary>
/// Sign-in with ISMS accounts (Phase B). The browser sends the email and password to the LMS only;
/// the LMS checks them with the gateway, keeps the session in lmsdb and gives the browser an
/// HttpOnly cookie. Students (userType 33), staff (2) and super admins (1, the admin workspace) can
/// sign in, as Lms:Auth sets; guardians and other account types are turned away.
/// </summary>
public static class AuthEndpoints
{
    public const string LoginPolicy = "sign-in";

    public static IServiceCollection AddLmsAuth(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<AuthOptions>(configuration.GetSection(AuthOptions.SectionName));
        services.AddScoped<SessionStore>();
        services.AddSingleton<LoginGuard>();
        services.AddRateLimiter(limiter => limiter.AddPolicy(LoginPolicy, http =>
        {
            var perMinute = Math.Max(1, http.RequestServices.GetRequiredService<IOptions<AuthOptions>>().Value.LoginsPerMinutePerAddress);
            return RateLimitPartition.GetFixedWindowLimiter($"{LoginPolicy}|{http.Connection.RemoteIpAddress}", _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = perMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true,
            });
        }));
        return services;
    }

    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/api/auth");
        auth.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });

        auth.MapGet("/session", (HttpContext http) =>
            {
                var session = http.FindSession();
                var user = session is { Role: { } role, UserId: { } id } ? new AuthUser(id, role, session.Name ?? "") : null;
                return TypedResults.Ok(new SessionResponse(ModeOf(http), user));
            })
            .WithName("GetSession")
            .WithSummary("Who is signed in, and how this server signs people in.");

        auth.MapPost("/login", async Task<IResult> (LoginInput input, HttpContext http, SessionStore sessions,
                LoginGuard guard, IOptions<AuthOptions> options, ILoggerFactory logs, CancellationToken ct) =>
            {
                if (http.RequestServices.GetService<IIsmsAuthClient>() is not { } isms)
                    return Problem(StatusCodes.Status404NotFound, "sign_in_unavailable", "Sign-in with school accounts is not set up on this server.");

                var email = input.Email?.Trim() ?? "";
                var password = input.Password ?? "";
                var errors = new Dictionary<string, string[]>();
                if (email.Length == 0) errors["email"] = ["Enter your email."];
                else if (email.Length > 256) errors["email"] = ["Use 256 characters or fewer."];
                if (password.Length == 0) errors["password"] = ["Enter your password."];
                else if (password.Length > 256) errors["password"] = ["Use 256 characters or fewer."];
                if (errors.Count > 0) return TypedResults.ValidationProblem(errors);

                if (guard.EmailWait(email) is { } emailWait && emailWait > TimeSpan.Zero)
                    return Problem(StatusCodes.Status429TooManyRequests, "too_many_attempts", "Too many wrong passwords for this email.",
                        $"Wait {Minutes(emailWait)} and try again, or reset your password in ISMS.", emailWait);
                if (!guard.TryTakeGatewaySlot(out var busyWait))
                    return Busy(busyWait);

                // A new sign-in always gets a new session; the old one (if any) ends here.
                if (http.FindSession() is { } previous) await sessions.EndAsync(previous.Id, ct);
                http.ClearSessionCookie();
                await sessions.PruneAsync(ct);

                IsmsLoginResult result;
                try
                {
                    result = await isms.LoginAsync(email, password, ct);
                }
                catch (IsmsException ex) when (ex.Failure == IsmsFailure.RateLimited)
                {
                    var hold = ex.RetryAfter ?? TimeSpan.FromSeconds(60);
                    guard.HoldGateway(hold);
                    return Busy(hold);
                }

                switch (result.Failure)
                {
                    case IsmsLoginFailure.InvalidCredentials:
                        guard.RecordFailure(email);
                        return Problem(StatusCodes.Status401Unauthorized, "invalid_credentials", "Wrong email or password.",
                            "Use the email and password you use for ISMS.");
                    case IsmsLoginFailure.AccountInactive:
                        return Problem(StatusCodes.Status403Forbidden, "account_inactive", "This ISMS account is inactive.",
                            "Ask the registrar's office to reactivate it.");
                    case IsmsLoginFailure.InvalidRequest:
                        return Problem(StatusCodes.Status400BadRequest, "invalid_request", "Check your email and password, then try again.");
                }
                guard.RecordSuccess(email);

                var rules = options.Value;
                var usable = result.Accounts
                    .Select(a => (Account: a, Role: rules.RoleOf(a.UserType)))
                    .Where(a => a.Role is not null)
                    .Select(a => new AccountChoice(a.Account.UserId, a.Role!, DisplayName(a.Account), a.Account.UserName))
                    .DistinctBy(a => (a.UserId, a.Role))
                    .ToList();

                if (usable.Count == 0)
                {
                    var guardian = result.Accounts.Any(a => a.UserType == AuthOptions.GuardianUserType);
                    return Problem(StatusCodes.Status403Forbidden, "no_lms_account",
                        guardian ? "Guardian accounts can't sign in to the LMS yet." : "This account can't sign in to the LMS.",
                        guardian ? "Sign in with the student's own account to see their classes." : "Only student, staff and admin accounts can open the LMS.");
                }

                var log = logs.CreateLogger("Lms.Api.Identity.SignIn");
                if (usable.Count == 1)
                {
                    var only = usable[0];
                    var user = new SignedInUser(only.UserId, only.Role, only.Name);
                    http.SetSessionCookie(await sessions.StartAsync(user, ct));
                    log.LogInformation("Signed in {UserId} as {Role}", user.Id, user.Role);
                    return TypedResults.Ok(new SignInResponse("signedIn", new AuthUser(user.Id, user.Role, user.Name), null));
                }

                http.SetSessionCookie(await sessions.StartChoiceAsync(usable, ct));
                var offered = usable.Select((a, i) => new AccountOption(i.ToString(System.Globalization.CultureInfo.InvariantCulture), a.Role, a.Name, a.UserName)).ToList();
                return TypedResults.Ok(new SignInResponse("chooseAccount", null, offered));
            })
            .RequireRateLimiting(LoginPolicy)
            .WithMetadata(new RateLimitTitle("Too many sign-in attempts. Wait a minute and try again."))
            .WithName("SignIn")
            .WithSummary("Sign in with an ISMS email and password.");

        auth.MapPost("/choose", async Task<IResult> (ChooseAccountInput input, HttpContext http, SessionStore sessions, ILoggerFactory logs, CancellationToken ct) =>
            {
                var pending = http.FindSession();
                if (pending is null || pending.Role is not null)
                    return Problem(StatusCodes.Status401Unauthorized, "choice_expired", "Your sign-in timed out.", "Sign in again to choose an account.");

                var choices = SessionStore.ChoicesOf(pending);
                if (!int.TryParse(input.Key, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var index)
                    || index < 0 || index >= choices.Count)
                    return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["key"] = ["Choose one of the accounts listed."] });

                var chosen = choices[index];
                var user = new SignedInUser(chosen.UserId, chosen.Role, chosen.Name);
                await sessions.EndAsync(pending.Id, ct);
                http.SetSessionCookie(await sessions.StartAsync(user, ct));
                logs.CreateLogger("Lms.Api.Identity.SignIn").LogInformation("Signed in {UserId} as {Role}", user.Id, user.Role);
                return TypedResults.Ok(new SignInResponse("signedIn", new AuthUser(user.Id, user.Role, user.Name), null));
            })
            .RequireRateLimiting(LoginPolicy)
            .WithName("ChooseAccount")
            .WithSummary("Pick one of the accounts an email has, after signing in.");

        auth.MapPost("/logout", async (HttpContext http, SessionStore sessions, CancellationToken ct) =>
            {
                if (http.FindSession() is { } session) await sessions.EndAsync(session.Id, ct);
                http.ClearSessionCookie();
                return TypedResults.NoContent();
            })
            .WithName("SignOut")
            .WithSummary("End this browser's session.");

        return app;
    }

    private static string ModeOf(HttpContext http) =>
        http.RequestServices.GetService<IIsmsAuthClient>() is not null ? "accounts"
        : DemoIdentity.IsEnabled(http) ? "demo"
        : "none";

    private static string DisplayName(IsmsAccount account) =>
        !string.IsNullOrWhiteSpace(account.FirstName) ? account.FirstName
        : !string.IsNullOrWhiteSpace(account.UserName) ? account.UserName
        : account.UserId;

    private static string Minutes(TimeSpan wait)
    {
        var minutes = Math.Max(1, (int)Math.Ceiling(wait.TotalMinutes));
        return minutes == 1 ? "a minute" : $"{minutes} minutes";
    }

    private static IResult Busy(TimeSpan wait) =>
        Problem(StatusCodes.Status503ServiceUnavailable, "sign_in_busy", "Sign-in is busy right now.", $"Wait {Minutes(wait)} and try again.", wait);

    private static IResult Problem(int status, string code, string title, string? detail = null, TimeSpan? retryAfter = null) =>
        new ProblemWithRetry(status, code, title, detail, retryAfter);

    /// <summary>A problem response with a <c>code</c> extension and, when given, a Retry-After header.</summary>
    private sealed class ProblemWithRetry(int status, string code, string title, string? detail, TimeSpan? retryAfter) : IResult
    {
        public Task ExecuteAsync(HttpContext http)
        {
            if (retryAfter is { } wait && wait > TimeSpan.Zero)
                http.Response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(wait.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);
            var problem = new ProblemDetails { Status = status, Title = title, Detail = detail };
            problem.Extensions["code"] = code;
            return TypedResults.Problem(problem).ExecuteAsync(http);
        }
    }
}
