using Microsoft.Extensions.Caching.Memory;

namespace Lms.Api.Isms;

/// <summary>In-memory cache of ISMS reads (see <see cref="IsmsSnapshotCache"/> for how long a copy is used).</summary>
internal sealed class MemoryIsmsCatalog(
    IIsmsClient client,
    IMemoryCache cache,
    IsmsSnapshotCache snapshots) : IIsmsCatalog
{
    private const string KeyPrefix = "isms:";

    public Task<IsmsSnapshot<IReadOnlyList<IsmsLookup>>> GetSchoolYearsAsync(CancellationToken ct = default) =>
        GetAsync("school-years", client.GetSchoolYearsAsync, ct);

    public Task<IsmsSnapshot<IReadOnlyList<IsmsLookup>>> GetSemestersAsync(CancellationToken ct = default) =>
        GetAsync("semesters", client.GetSemestersAsync, ct);

    public Task<IsmsSnapshot<IReadOnlyList<IsmsSubject>>> GetSubjectsAsync(CancellationToken ct = default) =>
        GetAsync("subjects", client.GetSubjectsAsync, ct);

    public Task<IsmsSnapshot<IReadOnlyList<IsmsInstructor>>> GetInstructorsAsync(CancellationToken ct = default) =>
        GetAsync("instructors", client.GetInstructorsAsync, ct);

    public Task<IsmsSnapshot<IReadOnlyList<IsmsSchedule>>> GetSchedulesAsync(IsmsScheduleQuery query, CancellationToken ct = default) =>
        GetAsync(
            $"schedules?sy={query.SchoolYearId}&sem={query.SemesterId}&ins={query.InstructorId}&subj={query.SubjectId}",
            token => client.GetSchedulesAsync(query, token),
            ct);

    public Task<IsmsSnapshot<IReadOnlyList<IsmsStudent>>> GetScheduleStudentsAsync(string scheduleId, int subjectId, CancellationToken ct = default) =>
        GetAsync(
            // One copy per schedule unless the API keeps a separate list per subject.
            client.RosterIsPerSubject ? $"schedule-students:{scheduleId}:{subjectId}" : $"schedule-students:{scheduleId}",
            token => client.GetScheduleStudentsAsync(scheduleId, subjectId, token),
            ct);

    private Task<IsmsSnapshot<T>> GetAsync<T>(string key, Func<CancellationToken, Task<T>> fetch, CancellationToken ct) =>
        snapshots.GetAsync(cache, KeyPrefix + key, fetch, ct);
}

/// <summary>
/// Fetch locks shared across requests (the catalog itself is scoped). A fixed set of locks is
/// picked by key hash, so caller-chosen keys can never grow memory; two keys sharing a lock
/// only means their fetches run one after the other.
/// </summary>
internal sealed class IsmsFetchLocks
{
    private readonly SemaphoreSlim[] _locks = [.. Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1))];

    public SemaphoreSlim For(string key) => _locks[(uint)string.GetHashCode(key, StringComparison.Ordinal) % (uint)_locks.Length];
}
