namespace Lms.Api.Isms;

/// <summary>One account ISMS has for an email. <c>UserType</c>: 33 student, 22 guardian, 1 super admin, 2 staff.</summary>
public sealed record IsmsAccount(string UserId, string UserName, string FirstName, int UserType);

/// <summary>Why ISMS refused a sign-in. Anything else (a bad LMS key, ISMS down) is an <see cref="IsmsException"/>.</summary>
public enum IsmsLoginFailure
{
    InvalidCredentials,
    AccountInactive,
    InvalidRequest,
}

/// <summary>Either the email's accounts, or why the sign-in was refused.</summary>
public sealed record IsmsLoginResult(IReadOnlyList<IsmsAccount> Accounts, IsmsLoginFailure? Failure)
{
    public static IsmsLoginResult Refused(IsmsLoginFailure failure) => new([], failure);
}

/// <summary>
/// Checks an email and password with ISMS. Registered only for the gateway (Isms:Api = "gateway");
/// without it the server has no sign-in. Only the LMS server calls it, never the browser.
/// </summary>
public interface IIsmsAuthClient
{
    Task<IsmsLoginResult> LoginAsync(string email, string password, CancellationToken ct = default);
}
