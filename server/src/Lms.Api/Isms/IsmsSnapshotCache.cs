using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace Lms.Api.Isms;

/// <summary>
/// The LMS's one way to keep a copy of an ISMS read. A copy is fresh for its time to live. After
/// that the next request refetches; if ISMS is unreachable or rate limiting, the expired copy is
/// served for up to Isms:MaxStaleSeconds more (stale-serve). 401/403 are never masked by stale
/// data, so a credentials problem shows up immediately.
/// </summary>
internal sealed class IsmsSnapshotCache(IsmsFetchLocks locks, TimeProvider time, IOptions<IsmsOptions> options, ILogger<IsmsSnapshotCache> logger)
{
    /// <param name="cache">Where copies are kept; each counts as 1 against its SizeLimit, which bounds memory.</param>
    /// <param name="timeToLive">How long a copy is fresh; Isms:CacheTtlSeconds when not given.</param>
    public async Task<IsmsSnapshot<T>> GetAsync<T>(IMemoryCache cache, string key, Func<CancellationToken, Task<T>> fetch, CancellationToken ct, Func<T, TimeSpan>? timeToLive = null)
    {
        var standard = TimeSpan.FromSeconds(options.Value.CacheTtlSeconds);
        var maxStale = TimeSpan.FromSeconds(options.Value.MaxStaleSeconds);
        TimeSpan TtlOf(T data) => timeToLive?.Invoke(data) ?? standard;

        if (TryGetFresh<T>(cache, key, TtlOf, out var fresh)) return fresh;

        // One fetch per key at a time, so a burst of requests on a cold cache hits ISMS once.
        var gate = locks.For(key);
        await gate.WaitAsync(ct);
        try
        {
            if (TryGetFresh(cache, key, TtlOf, out fresh)) return fresh;
            cache.TryGetValue(key, out IsmsSnapshot<T>? previous);

            try
            {
                var data = await fetch(ct);
                var snapshot = new IsmsSnapshot<T>(data, time.GetUtcNow());
                // Kept past the TTL so it can be served stale; evicted once it is too old for that.
                cache.Set(key, snapshot, new MemoryCacheEntryOptions
                {
                    AbsoluteExpirationRelativeToNow = TtlOf(data) + maxStale + TimeSpan.FromSeconds(1),
                    Size = 1,
                });
                return snapshot;
            }
            catch (IsmsException ex) when (ex.AllowsStaleServe && previous is not null && time.GetUtcNow() - previous.SyncedAt <= TtlOf(previous.Data) + maxStale)
            {
                logger.LogWarning("Serving stale ISMS data synced at {SyncedAt}: {Failure}", previous.SyncedAt, ex.Failure);
                return previous with { IsStale = true };
            }
        }
        finally
        {
            gate.Release();
        }
    }

    private bool TryGetFresh<T>(IMemoryCache cache, string key, Func<T, TimeSpan> ttlOf, out IsmsSnapshot<T> snapshot)
    {
        if (cache.TryGetValue(key, out IsmsSnapshot<T>? cached) && cached is not null && time.GetUtcNow() - cached.SyncedAt < ttlOf(cached.Data))
        {
            snapshot = cached;
            return true;
        }
        snapshot = null!;
        return false;
    }
}
