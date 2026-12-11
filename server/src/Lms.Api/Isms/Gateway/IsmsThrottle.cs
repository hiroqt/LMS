using System.Net;
using Microsoft.Extensions.Options;

namespace Lms.Api.Isms.Gateway;

/// <summary>
/// Keeps the LMS under the gateway's request limit. Requests are spaced evenly at
/// Isms:MaxRequestsPerMinute, and after a 429 nothing is sent until the gateway's limit window
/// has passed. Shared by every request, so the sync and the read endpoints draw on one budget.
/// </summary>
internal sealed class IsmsThrottle(IOptions<IsmsOptions> options, TimeProvider time)
{
    /// <summary>The longest one request waits for its turn before it fails as rate limited.</summary>
    public const int MaxWaitSeconds = 5;

    // Monotonic timestamps (TimeProvider.GetTimestamp), so clock changes cannot stall requests.
    private readonly object _gate = new();
    private long _nextSlot;
    private long _blockedUntil;

    /// <summary>
    /// How long the caller must wait before sending. A wait longer than
    /// <see cref="MaxWaitSeconds"/> is not reserved: the caller should fail instead of waiting.
    /// </summary>
    public TimeSpan Reserve()
    {
        var perMinute = Math.Max(1, options.Value.MaxRequestsPerMinute);
        var interval = time.TimestampFrequency * 60 / perMinute;
        lock (_gate)
        {
            var now = time.GetTimestamp();
            var start = Math.Max(now, Math.Max(_nextSlot, _blockedUntil));
            var wait = time.GetElapsedTime(now, start);
            if (wait <= TimeSpan.FromSeconds(MaxWaitSeconds)) _nextSlot = start + interval;
            return wait;
        }
    }

    /// <summary>Sends nothing for this long (after a 429).</summary>
    public void CoolDown(TimeSpan duration)
    {
        var ticks = (long)(duration.TotalSeconds * time.TimestampFrequency);
        lock (_gate)
        {
            _blockedUntil = Math.Max(_blockedUntil, time.GetTimestamp() + ticks);
        }
    }
}

/// <summary>Makes each gateway request take its turn in <see cref="IsmsThrottle"/>.</summary>
internal sealed class IsmsThrottleHandler(IsmsThrottle throttle, ILogger<IsmsThrottleHandler> logger) : DelegatingHandler
{
    // The gateway counts requests in one-minute windows and sends no Retry-After of its own.
    private static readonly TimeSpan DefaultCoolDown = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan MaxCoolDown = TimeSpan.FromSeconds(120);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var wait = throttle.Reserve();
        if (wait > TimeSpan.FromSeconds(IsmsThrottle.MaxWaitSeconds))
        {
            // Not sent. The catalog serves a cached copy when it has one; the sync tries again on its next run.
            throw new IsmsException(IsmsFailure.RateLimited, "The LMS is holding back its ISMS requests to stay within the rate limit.", 429, wait);
        }
        if (wait > TimeSpan.Zero) await Task.Delay(wait, cancellationToken);

        var response = await base.SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var coolDown = response.Headers.RetryAfter?.Delta ?? DefaultCoolDown;
            if (coolDown <= TimeSpan.Zero) coolDown = DefaultCoolDown;
            if (coolDown > MaxCoolDown) coolDown = MaxCoolDown;
            throttle.CoolDown(coolDown);
            logger.LogWarning("ISMS answered 429; holding requests for {Seconds}s", (int)coolDown.TotalSeconds);
        }
        return response;
    }
}
