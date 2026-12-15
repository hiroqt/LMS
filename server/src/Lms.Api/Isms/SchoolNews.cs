using Lms.Api.Submissions;
using Microsoft.Extensions.Caching.Memory;

namespace Lms.Api.Isms;

/// <summary>
/// <see cref="ISchoolNews"/> over the cached ISMS reads. Announcements are kept per branch and
/// audience, and birthdays per branch, so many readers cost ISMS one request. The audience and
/// branch rules are applied here too, so a wrong answer from ISMS cannot show someone a post that
/// is not for them.
/// </summary>
internal sealed class SchoolNews(IServiceProvider services, SchoolNewsCache cache, IsmsSnapshotCache snapshots, TimeProvider time) : ISchoolNews
{
    /// <summary>People rarely change branch, so this is asked less often than the news itself.</summary>
    private static readonly TimeSpan BranchTtl = TimeSpan.FromHours(1);
    /// <summary>No branch yet: asked again soon, so a fix in ISMS shows.</summary>
    private static readonly TimeSpan NoBranchTtl = TimeSpan.FromMinutes(5);

    // Absent with the "v1" stand-in.
    private readonly IIsmsSchoolNewsClient? _client = services.GetService<IIsmsSchoolNewsClient>();

    public async Task<IsmsSnapshot<IReadOnlyList<IsmsAnnouncement>>?> GetAnnouncementsAsync(string personId, IsmsAudience personKind, CancellationToken ct = default)
    {
        if (_client is null) return null;
        var branch = await BranchOfAsync(_client, personId, personKind, ct);
        var posts = await snapshots.GetAsync(cache.News, $"isms:school-announcements:{personKind}:{branch}", token => _client.GetAnnouncementsAsync(personKind, branch, token), ct);
        return posts with { Data = [.. posts.Data.Where(p => IsFor(p, personKind, branch))] };
    }

    public async Task<IsmsSnapshot<IsmsBirthdayWeek>?> GetBirthdaysAsync(string employeeId, CancellationToken ct = default)
    {
        if (_client is null) return null;
        var now = time.GetUtcNow();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, LatePenalty.Zone).DateTime);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        if (await BranchOfAsync(_client, employeeId, IsmsAudience.Personnel, ct) is not { } branch)
            return new IsmsSnapshot<IsmsBirthdayWeek>(new IsmsBirthdayWeek(monday, monday.AddDays(6), []), now);
        // The week is part of the key, so last week's list is never shown as this week's.
        return await snapshots.GetAsync(cache.News, $"isms:birthdays:{branch}:{monday:yyyyMMdd}", token => _client.GetBirthdaysAsync(branch, token), ct);
    }

    private static bool IsFor(IsmsAnnouncement post, IsmsAudience personKind, int? branch) =>
        (post.Audience == IsmsAudience.Everyone || post.Audience == personKind) && (post.BranchId == 0 || post.BranchId == branch);

    private async Task<int?> BranchOfAsync(IIsmsSchoolNewsClient client, string personId, IsmsAudience personKind, CancellationToken ct)
    {
        var found = await snapshots.GetAsync(cache.Branches, $"isms:branch:{personKind}:{personId}",
            async token => await client.GetBranchAsync(personId, personKind, token) is { } id and > 0 ? id : (int?)null, ct,
            id => id is null ? NoBranchTtl : BranchTtl);
        return found.Data;
    }
}

/// <summary>
/// Caches of their own, apart from the shared one. The class lists of a term can fill that one, and
/// a full cache keeps nothing new; thousands of readers' branches would push the class lists out.
/// </summary>
internal sealed class SchoolNewsCache : IDisposable
{
    /// <summary>Announcements per branch and side, and birthdays per branch and week.</summary>
    public MemoryCache News { get; } = new(new MemoryCacheOptions { SizeLimit = 256 });
    /// <summary>Each reader's branch.</summary>
    public MemoryCache Branches { get; } = new(new MemoryCacheOptions { SizeLimit = 10_000 });

    public void Dispose()
    {
        News.Dispose();
        Branches.Dispose();
    }
}
