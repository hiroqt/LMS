using Lms.Api.Data;
using Microsoft.Extensions.Options;

namespace Lms.Api.Identity;

/// <summary>
/// Works out who is asking, once per request, before rate limits and endpoints run:
/// <list type="number">
/// <item>The session cookie (<see cref="AuthOptions.CookieName"/>), when it names a live session.</item>
/// <item>Otherwise, where <c>Lms:DemoIdentity:Enabled</c> is on, the demo headers.</item>
/// </list>
/// A change sent with the cookie must come from an allowed origin (Cors:AllowedOrigins or the
/// API's own), and so must every sign-in call, so another site cannot act for a signed-in person
/// or sign them in as someone else.
/// </summary>
public static class UserIdentity
{
    private const string UserKey = "lms.current-user";
    private const string SessionKey = "lms.session";

    public static IApplicationBuilder UseLmsIdentity(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        var hasCookie = http.Request.Cookies.TryGetValue(AuthOptions.CookieName, out var token) && !string.IsNullOrEmpty(token);
        var changes = !(HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method) || HttpMethods.IsOptions(http.Request.Method));
        if (changes && (hasCookie || http.Request.Path.StartsWithSegments("/api/auth")) && !OriginAllowed(http))
        {
            await TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "This request did not come from the LMS.",
                detail: "Changes and sign-in are accepted only from the LMS's own pages.").ExecuteAsync(http);
            return;
        }

        if (hasCookie)
        {
            var store = http.RequestServices.GetRequiredService<SessionStore>();
            if (await store.FindAsync(token!, http.RequestAborted) is { } session)
            {
                http.Items[SessionKey] = session;
                if (session is { Role: { } role, UserId: { } id })
                {
                    http.Items[UserKey] = new CurrentUser(id, role);
                    await store.TouchAsync(session, http.RequestAborted);
                }
            }
        }

        if (!http.Items.ContainsKey(UserKey) && DemoIdentity.IsEnabled(http) && DemoIdentity.FromHeaders(http.Request) is { } demo)
            http.Items[UserKey] = demo;

        await next(http);
    });

    /// <summary>
    /// Requires a signed-in student or instructor (or, where it is on, a demo identity) on every
    /// endpoint in the group; 401 without one. An admin gets 403: the class endpoints tell students
    /// from instructors only, and the admin workspace has its own under /api/admin.
    /// </summary>
    public static RouteGroupBuilder RequireUser(this RouteGroupBuilder group)
    {
        group.AddEndpointFilter(async (context, next) =>
        {
            var user = context.HttpContext.FindUser();
            if (user is null) return Unauthorized(context.HttpContext);
            if (user.IsAdmin)
                return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Admins use the admin workspace.",
                    detail: "Class pages are for students and instructors.");
            return await next(context);
        });
        return group;
    }

    /// <summary>Requires a signed-in admin on every endpoint in the group: 401 without a user, 403 for any other role.</summary>
    public static RouteGroupBuilder RequireAdmin(this RouteGroupBuilder group)
    {
        group.AddEndpointFilter(async (context, next) =>
        {
            var user = context.HttpContext.FindUser();
            if (user is null) return Unauthorized(context.HttpContext);
            if (!user.IsAdmin)
                return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only admins can open the admin workspace.");
            return await next(context);
        });
        return group;
    }

    /// <summary>
    /// ISMS lists (classes, class lists, subjects, instructors): open where the demo identity is on
    /// (Development tooling such as /isms-link), otherwise for signed-in instructors only.
    /// </summary>
    public static TBuilder RequireInstructorUnlessDemo<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder
    {
        builder.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            if (DemoIdentity.IsEnabled(http)) return await next(context);
            var user = http.FindUser();
            if (user is null) return Unauthorized(http);
            if (!user.IsInstructor)
                return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only instructors can read ISMS lists.");
            return await next(context);
        });
        return builder;
    }

    /// <summary>The identity of this request. Use only behind <see cref="RequireUser"/>.</summary>
    public static CurrentUser CurrentUser(this HttpContext http) =>
        http.FindUser() ?? throw new InvalidOperationException("RequireUser() is missing on this endpoint group.");

    /// <summary>The identity of this request, or null when there is none.</summary>
    public static CurrentUser? FindUser(this HttpContext http) => http.Items[UserKey] as CurrentUser;

    /// <summary>The live session of the cookie (signed in, or picking an account), or null.</summary>
    public static UserSession? FindSession(this HttpContext http) => http.Items[SessionKey] as UserSession;

    public static void SetSessionCookie(this HttpContext http, string token) =>
        http.Response.Cookies.Append(AuthOptions.CookieName, token, CookieOptionsFor(http));

    public static void ClearSessionCookie(this HttpContext http) =>
        http.Response.Cookies.Delete(AuthOptions.CookieName, CookieOptionsFor(http));

    /// <summary>HttpOnly, SameSite=Lax, Secure outside Development; no expiry, so it ends with the browser.</summary>
    private static CookieOptions CookieOptionsFor(HttpContext http)
    {
        var options = http.RequestServices.GetRequiredService<IOptions<AuthOptions>>().Value;
        var secure = options.SecureCookie ?? !http.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment();
        return new CookieOptions { HttpOnly = true, Secure = secure, SameSite = SameSiteMode.Lax, Path = "/", IsEssential = true };
    }

    private static bool OriginAllowed(HttpContext http)
    {
        var origin = http.Request.Headers.Origin.ToString().Trim().TrimEnd('/');
        if (origin.Length == 0) return false;
        var own = $"{http.Request.Scheme}://{http.Request.Host}";
        if (string.Equals(origin, own, StringComparison.OrdinalIgnoreCase)) return true;
        var allowed = http.RequestServices.GetRequiredService<IConfiguration>().GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        return allowed.Any(o => !string.IsNullOrWhiteSpace(o) && o.Trim() != "*" && string.Equals(o.Trim().TrimEnd('/'), origin, StringComparison.OrdinalIgnoreCase));
    }

    private static IResult Unauthorized(HttpContext http) =>
        TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Sign in to continue.",
            detail: DemoIdentity.IsEnabled(http)
                ? $"Sign in, or send {DemoIdentity.UserHeader} (an ISMS id) and {DemoIdentity.RoleHeader} (instructor, student or admin)."
                : "Your sign-in has ended or you have not signed in.");
}
