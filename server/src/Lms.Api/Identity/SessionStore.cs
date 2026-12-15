using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Lms.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Lms.Api.Identity;

/// <summary>Who a session belongs to, as the client sees it.</summary>
public sealed record SignedInUser(string Id, string Role, string Name);

/// <summary>An account ISMS verified for the email, kept server-side while someone picks one.</summary>
public sealed record AccountChoice(string UserId, string Role, string Name, string UserName);

/// <summary>
/// Sessions in lmsdb. A token is 32 random bytes; only its hash is stored, so a copy of the
/// database cannot be used to sign in. A session ends after <see cref="AuthOptions.IdleMinutes"/>
/// without a request, <see cref="AuthOptions.MaxHours"/> after sign-in, or on sign-out.
/// </summary>
public sealed class SessionStore(LmsDbContext db, IOptions<AuthOptions> options, TimeProvider time)
{
    /// <summary>Activity is written at most this often, so reads do not each cost a write.</summary>
    private static readonly TimeSpan TouchEvery = TimeSpan.FromMinutes(1);

    private DateTime Now => time.GetUtcNow().UtcDateTime;

    /// <summary>Starts a signed-in session and returns its token (for the cookie).</summary>
    public async Task<string> StartAsync(SignedInUser user, CancellationToken ct)
    {
        var now = Now;
        var (token, hash) = NewToken();
        db.UserSessions.Add(new UserSession
        {
            TokenHash = hash, UserId = user.Id, Role = user.Role, Name = user.Name,
            CreatedAt = now, LastSeenAt = now, ExpiresAt = now + options.Value.MaxAge,
        });

        // The sign-in itself is kept (sessions are deleted when they end): who last used the LMS,
        // and one metadata-only audit row. Saved with the session, so neither exists without it.
        var activity = await db.UserActivity.SingleOrDefaultAsync(a => a.UserId == user.Id && a.Role == user.Role, ct);
        if (activity is null)
            db.UserActivity.Add(activity = new UserActivity { UserId = user.Id, Role = user.Role, FirstSeenAt = now });
        activity.Name = user.Name;
        activity.LastSeenAt = now;
        activity.LastSignInAt = now;
        activity.SignInCount++;
        db.AuditLog.Add(new AuditLogEntry
        {
            ActorId = user.Id, ActorRole = user.Role, Category = "auth", Action = "signed in", Target = "Session", Summary = "Signed in",
        });

        await db.SaveChangesAsync(ct);
        return token;
    }

    /// <summary>Starts a short session that only allows picking one of <paramref name="accounts"/>.</summary>
    public async Task<string> StartChoiceAsync(IReadOnlyList<AccountChoice> accounts, CancellationToken ct)
    {
        var now = Now;
        var (token, hash) = NewToken();
        db.UserSessions.Add(new UserSession
        {
            TokenHash = hash, PendingAccountsJson = JsonSerializer.Serialize(accounts, JsonSerializerOptions.Web),
            CreatedAt = now, LastSeenAt = now, ExpiresAt = now + options.Value.ChooseWindow,
        });
        await db.SaveChangesAsync(ct);
        return token;
    }

    /// <summary>The live session of a token (signed in, or picking an account), or null.</summary>
    public async Task<UserSession?> FindAsync(string token, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 100) return null;
        var hash = Hash(token);
        var session = await db.UserSessions.AsNoTracking().SingleOrDefaultAsync(s => s.TokenHash == hash, ct);
        if (session is null) return null;
        var now = Now;
        if (now >= session.ExpiresAt) return null;
        if (session.Role is not null && now - session.LastSeenAt >= options.Value.Idle) return null;
        if (session.Role is null && session.PendingAccountsJson is null) return null;
        return session;
    }

    /// <summary>Counts a request as activity.</summary>
    public async Task TouchAsync(UserSession session, CancellationToken ct)
    {
        var now = Now;
        if (now - session.LastSeenAt < TouchEvery) return;
        await db.UserSessions.Where(s => s.Id == session.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.LastSeenAt, now), ct);
        if (session is { UserId: { } userId, Role: { } role })
            await db.UserActivity.Where(a => a.UserId == userId && a.Role == role).ExecuteUpdateAsync(a => a.SetProperty(x => x.LastSeenAt, now), ct);
    }

    public async Task EndAsync(long sessionId, CancellationToken ct) =>
        await db.UserSessions.Where(s => s.Id == sessionId).ExecuteDeleteAsync(ct);

    /// <summary>Deletes sessions that can no longer be used.</summary>
    public async Task PruneAsync(CancellationToken ct)
    {
        var now = Now;
        var idleSince = now - options.Value.Idle;
        await db.UserSessions.Where(s => s.ExpiresAt <= now || (s.Role != null && s.LastSeenAt <= idleSince)).ExecuteDeleteAsync(ct);
    }

    public static IReadOnlyList<AccountChoice> ChoicesOf(UserSession session) =>
        session.PendingAccountsJson is { } json
            ? JsonSerializer.Deserialize<List<AccountChoice>>(json, JsonSerializerOptions.Web) ?? []
            : [];

    public static string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static (string Token, string Hash) NewToken()
    {
        var token = Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        return (token, Hash(token));
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
