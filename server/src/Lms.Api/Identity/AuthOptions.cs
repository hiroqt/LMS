namespace Lms.Api.Identity;

/// <summary>
/// Sign-in with ISMS accounts through the school's gateway (configuration section "Lms:Auth").
/// Only used when <c>Isms:Api</c> is "gateway"; otherwise there is no sign-in.
/// </summary>
public sealed class AuthOptions
{
    public const string SectionName = "Lms:Auth";
    public const string CookieName = "lms_session";

    /// <summary>ISMS userType values that sign in as students. Default: 33.</summary>
    public int[] StudentUserTypes { get; set; } = [];

    /// <summary>ISMS userType values that sign in as instructors. Default: 2 (staff).</summary>
    public int[] InstructorUserTypes { get; set; } = [];

    /// <summary>ISMS userType values that sign in as LMS admins. Default: 1 (super admin).</summary>
    public int[] AdminUserTypes { get; set; } = [];

    /// <summary>A session ends after this long without a request.</summary>
    public int IdleMinutes { get; set; } = 30;

    /// <summary>A session ends this long after sign-in, however active.</summary>
    public int MaxHours { get; set; } = 12;

    /// <summary>How long someone has to pick an account when their email has several.</summary>
    public int ChooseMinutes { get; set; } = 5;

    /// <summary>Secure cookie flag. Unset: on everywhere except Development (plain http://localhost).</summary>
    public bool? SecureCookie { get; set; }

    /// <summary>Sign-in attempts per minute from one address.</summary>
    public int LoginsPerMinutePerAddress { get; set; } = 10;

    /// <summary>
    /// Sign-ins the LMS sends to the gateway per minute, for everyone together. Keep it under the
    /// gateway's own limit for this client (60 per minute).
    /// </summary>
    public int GatewayLoginsPerMinute { get; set; } = 50;

    /// <summary>Wrong passwords for one email before that email must wait.</summary>
    public int FailuresPerEmail { get; set; } = 5;

    /// <summary>How long those wrong passwords count, and how long the email waits.</summary>
    public int FailureWindowMinutes { get; set; } = 15;

    /// <summary>The ISMS userType of guardians, who cannot sign in to the LMS (yet).</summary>
    public const int GuardianUserType = 22;

    /// <summary>The LMS role of an ISMS userType, or null when it cannot sign in.</summary>
    public string? RoleOf(int userType)
    {
        var students = StudentUserTypes.Length > 0 ? StudentUserTypes : [33];
        var instructors = InstructorUserTypes.Length > 0 ? InstructorUserTypes : [2];
        var admins = AdminUserTypes.Length > 0 ? AdminUserTypes : [1];
        if (students.Contains(userType)) return CurrentUser.Student;
        if (instructors.Contains(userType)) return CurrentUser.Instructor;
        if (admins.Contains(userType)) return CurrentUser.Admin;
        return null;
    }

    public TimeSpan Idle => TimeSpan.FromMinutes(Math.Max(1, IdleMinutes));
    public TimeSpan MaxAge => TimeSpan.FromHours(Math.Max(1, MaxHours));
    public TimeSpan ChooseWindow => TimeSpan.FromMinutes(Math.Max(1, ChooseMinutes));
}
