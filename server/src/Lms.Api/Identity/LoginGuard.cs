using Microsoft.Extensions.Options;

namespace Lms.Api.Identity;

/// <summary>
/// Limits on sign-in that the gateway cannot keep for the LMS. The gateway allows the LMS's key 60
/// sign-ins a minute for everyone together and has no per-account lockout, so the LMS:
/// <list type="bullet">
/// <item>sends at most <see cref="AuthOptions.GatewayLoginsPerMinute"/> a minute, and none for a
/// while after the gateway answers 429;</item>
/// <item>stops trying an email after <see cref="AuthOptions.FailuresPerEmail"/> wrong passwords in
/// <see cref="AuthOptions.FailureWindowMinutes"/>, so one email cannot be guessed at.</item>
/// </list>
/// Per-address limits are a rate-limiter policy (<see cref="AuthEndpoints.LoginPolicy"/>). Kept in
/// memory: a restart forgets them, which only ever lets someone try again sooner.
/// </summary>
public sealed class LoginGuard(IOptions<AuthOptions> options, TimeProvider time)
{
    private const int MaxTrackedEmails = 10_000;

    private readonly object _gate = new();
    private readonly Dictionary<string, (int Count, DateTimeOffset Since)> _failures = new(StringComparer.Ordinal);
    private DateTimeOffset _windowStart = DateTimeOffset.MinValue;
    private int _sentInWindow;
    private DateTimeOffset _heldUntil = DateTimeOffset.MinValue;

    /// <summary>How long this email must wait before another try, or zero.</summary>
    public TimeSpan EmailWait(string email)
    {
        var now = time.GetUtcNow();
        var window = TimeSpan.FromMinutes(Math.Max(1, options.Value.FailureWindowMinutes));
        lock (_gate)
        {
            if (!_failures.TryGetValue(Key(email), out var entry)) return TimeSpan.Zero;
            if (now - entry.Since >= window)
            {
                _failures.Remove(Key(email));
                return TimeSpan.Zero;
            }
            return entry.Count >= Math.Max(1, options.Value.FailuresPerEmail) ? entry.Since + window - now : TimeSpan.Zero;
        }
    }

    public void RecordFailure(string email)
    {
        var now = time.GetUtcNow();
        var window = TimeSpan.FromMinutes(Math.Max(1, options.Value.FailureWindowMinutes));
        lock (_gate)
        {
            if (_failures.Count >= MaxTrackedEmails)
                foreach (var stale in _failures.Where(f => now - f.Value.Since >= window).Select(f => f.Key).ToList())
                    _failures.Remove(stale);
            if (_failures.Count >= MaxTrackedEmails) _failures.Clear();

            _failures[Key(email)] = _failures.TryGetValue(Key(email), out var entry) && now - entry.Since < window
                ? (entry.Count + 1, entry.Since)
                : (1, now);
        }
    }

    public void RecordSuccess(string email)
    {
        lock (_gate) _failures.Remove(Key(email));
    }

    /// <summary>Takes one of this minute's sign-ins to the gateway; false (and how long to wait) when none is left.</summary>
    public bool TryTakeGatewaySlot(out TimeSpan wait)
    {
        var now = time.GetUtcNow();
        lock (_gate)
        {
            if (now < _heldUntil)
            {
                wait = _heldUntil - now;
                return false;
            }
            if (now - _windowStart >= TimeSpan.FromMinutes(1))
            {
                _windowStart = now;
                _sentInWindow = 0;
            }
            if (_sentInWindow >= Math.Max(1, options.Value.GatewayLoginsPerMinute))
            {
                wait = _windowStart + TimeSpan.FromMinutes(1) - now;
                return false;
            }
            _sentInWindow++;
            wait = TimeSpan.Zero;
            return true;
        }
    }

    /// <summary>Sends no sign-ins for this long (after the gateway answered 429).</summary>
    public void HoldGateway(TimeSpan duration)
    {
        var until = time.GetUtcNow() + (duration > TimeSpan.Zero && duration <= TimeSpan.FromMinutes(2) ? duration : TimeSpan.FromSeconds(60));
        lock (_gate) if (until > _heldUntil) _heldUntil = until;
    }

    private static string Key(string email) => email.Trim().ToLowerInvariant();
}
