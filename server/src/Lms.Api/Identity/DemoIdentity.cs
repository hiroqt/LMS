namespace Lms.Api.Identity;

/// <summary>
/// DEMO ONLY, NOT AUTHENTICATION. The client says who it is "viewing as" with two headers:
/// <c>X-Demo-User-Id</c> (an ISMS reference id) and <c>X-Demo-Role</c> (<c>instructor</c>,
/// <c>student</c> or <c>admin</c>). Anyone can send any value, so this is turned on only by
/// <c>Lms:DemoIdentity:Enabled</c>, and the server refuses to start with it outside Development,
/// Demo mode and the test host (Program.cs). A signed-in session always wins over these headers.
/// </summary>
public static class DemoIdentity
{
    public const string UserHeader = "X-Demo-User-Id";
    public const string RoleHeader = "X-Demo-Role";
    public const string EnabledSetting = "Lms:DemoIdentity:Enabled";

    /// <summary>The environments where the demo identity may be turned on.</summary>
    public static bool AllowedIn(IHostEnvironment environment) =>
        environment.IsDevelopment() || environment.IsEnvironment("Demo") || environment.IsEnvironment("Testing");

    public static bool IsEnabled(HttpContext http) =>
        http.RequestServices.GetRequiredService<IConfiguration>().GetValue<bool>(EnabledSetting);

    /// <summary>The identity the demo headers name, or null when they are missing or not valid.</summary>
    public static CurrentUser? FromHeaders(HttpRequest request)
    {
        var id = request.Headers[UserHeader].ToString().Trim();
        var role = request.Headers[RoleHeader].ToString().Trim().ToLowerInvariant();
        if (id.Length is 0 or > 64 || role is not (CurrentUser.Instructor or CurrentUser.Student or CurrentUser.Admin)) return null;
        return new CurrentUser(id, role);
    }
}
