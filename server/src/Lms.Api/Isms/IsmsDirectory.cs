using Lms.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace Lms.Api.Isms;

/// <summary>
/// <see cref="IIsmsDirectory"/>: asks the gateway when it serves the admin routes, and otherwise
/// answers from the classes and class lists the LMS has synced. Head counts and the term lists
/// are cached for Isms:CacheTtlSeconds; directory pages are not (search text must never become
/// a cache key).
/// </summary>
internal sealed class IsmsDirectory(
    IServiceProvider services,
    LmsDbContext db,
    IIsmsCatalog catalog,
    IMemoryCache cache,
    TimeProvider time,
    IOptions<IsmsOptions> options,
    ILogger<IsmsDirectory> logger) : IIsmsDirectory
{
    private const string NoRoutes = "The ISMS gateway does not serve the admin directory routes yet, so this shows only people and subjects on LMS classes of the current term.";
    private const string NoGateway = "This LMS is not connected to the ISMS gateway, so this shows only people and subjects on LMS classes of the current term.";

    // Absent with the "v1" stand-in and in Demo mode.
    private readonly IIsmsDirectoryClient? _client = services.GetService<IIsmsDirectoryClient>();

    public Task<IsmsDirectoryResult<IsmsHeadCounts>> GetHeadCountsAsync(CancellationToken ct = default) =>
        CachedAsync("isms:admin:head-counts", client => client.GetHeadCountsAsync(ct), () => LocalHeadCountsAsync(ct), ct);

    public Task<IsmsDirectoryResult<IsmsTermList>> GetTermsAsync(CancellationToken ct = default) =>
        CachedAsync("isms:admin:terms", client => client.GetTermsAsync(ct), () => LocalTermsAsync(ct), ct);

    public Task<IsmsDirectoryResult<IsmsDirectoryPage<IsmsPerson>>> GetStudentsAsync(IsmsDirectoryQuery query, CancellationToken ct = default) =>
        ReadAsync(client => client.GetStudentsAsync(query, ct), () => LocalStudentsAsync(query, ct));

    public Task<IsmsDirectoryResult<IsmsDirectoryPage<IsmsPerson>>> GetEmployeesAsync(IsmsDirectoryQuery query, CancellationToken ct = default) =>
        ReadAsync(client => client.GetEmployeesAsync(query, ct), () => LocalEmployeesAsync(query, ct));

    public Task<IsmsDirectoryResult<IsmsDirectoryPage<IsmsDirectorySubject>>> GetSubjectsAsync(IsmsDirectoryQuery query, CancellationToken ct = default) =>
        ReadAsync(client => client.GetSubjectsAsync(query, ct), () => LocalSubjectsAsync(query, ct));

    private async Task<IsmsDirectoryResult<T>> CachedAsync<T>(string key, Func<IIsmsDirectoryClient, Task<T?>> remote, Func<Task<T>> local, CancellationToken ct) where T : class
    {
        if (cache.TryGetValue(key, out IsmsDirectoryResult<T>? cached) && cached is not null) return cached;
        var result = await ReadAsync(remote, local);
        // An answer from the LMS copy is kept only briefly, so the gateway is asked again soon.
        var ttl = result.Source == DirectorySource.Isms ? TimeSpan.FromSeconds(Math.Max(1, options.Value.CacheTtlSeconds)) : TimeSpan.FromSeconds(30);
        cache.Set(key, result, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = ttl, Size = 1 });
        return result;
    }

    private async Task<IsmsDirectoryResult<T>> ReadAsync<T>(Func<IIsmsDirectoryClient, Task<T?>> remote, Func<Task<T>> local) where T : class
    {
        var now = time.GetUtcNow();
        if (_client is null) return new IsmsDirectoryResult<T>(await local(), DirectorySource.LmsCopy, now, NoGateway);

        try
        {
            var data = await remote(_client);
            if (data is not null) return new IsmsDirectoryResult<T>(data, DirectorySource.Isms, now);
            return new IsmsDirectoryResult<T>(await local(), DirectorySource.LmsCopy, now, NoRoutes);
        }
        catch (IsmsException ex)
        {
            // The message is written by the LMS and holds no key, URL or ISMS response body.
            logger.LogWarning("ISMS admin directory read failed: {Failure}", ex.Failure);
            return new IsmsDirectoryResult<T>(await local(), DirectorySource.LmsCopy, now,
                $"{ex.Message} This shows only people and subjects on LMS classes of the current term.");
        }
    }

    // ---------------------------------------------------------------- From the LMS copy

    private async Task<IsmsHeadCounts> LocalHeadCountsAsync(CancellationToken ct)
    {
        var classes = await db.IsmsClasses.AsNoTracking().CountAsync(c => c.IsActive, ct);
        var teaching = await db.IsmsClasses.AsNoTracking().Where(c => c.IsActive).Select(c => c.InstructorId).Distinct().CountAsync(ct);
        var students = await ActiveClassStudents().Select(s => s.StudentId).Distinct().CountAsync(ct);
        return new IsmsHeadCounts(students, 0, students, teaching, 0, teaching, teaching, classes);
    }

    private async Task<IsmsTermList> LocalTermsAsync(CancellationToken ct)
    {
        try
        {
            var years = await catalog.GetSchoolYearsAsync(ct);
            var semesters = await catalog.GetSemestersAsync(ct);
            var year = years.Data.FirstOrDefault(y => y.IsCurrent);
            var semester = semesters.Data.FirstOrDefault(s => s.IsCurrent);
            var current = year is null ? null : semester is null ? year.Name : $"{year.Name} · {semester.Name}";
            return new IsmsTermList(current, years.Data, semesters.Data);
        }
        catch (IsmsException)
        {
            return new IsmsTermList(null, [], []);
        }
    }

    private async Task<IsmsDirectoryPage<IsmsPerson>> LocalStudentsAsync(IsmsDirectoryQuery query, CancellationToken ct)
    {
        // The LMS copy holds only students on a current class list, so "inactive" matches no one.
        if (query.Active == false) return Page<IsmsPerson>([], query);
        var rows = await ActiveClassStudents()
            .Select(s => new { s.StudentId, s.FirstName, s.MiddleName, s.LastName })
            .Distinct()
            .ToListAsync(ct);
        var people = rows
            .GroupBy(s => s.StudentId, StringComparer.Ordinal)
            .Select(g => g.First())
            .Select(s => new IsmsPerson(s.StudentId, null, PersonName(s.FirstName, s.MiddleName, s.LastName, s.StudentId), null, true))
            .Where(p => Matches(query.Search, p.Name, p.Id))
            .OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
        return Page(people, query);
    }

    private async Task<IsmsDirectoryPage<IsmsPerson>> LocalEmployeesAsync(IsmsDirectoryQuery query, CancellationToken ct)
    {
        if (query.Active == false) return Page<IsmsPerson>([], query);
        var rows = await db.IsmsClasses.AsNoTracking().Where(c => c.IsActive)
            .Select(c => new { c.InstructorId, c.InstructorName })
            .Distinct()
            .ToListAsync(ct);
        var people = rows
            .GroupBy(c => c.InstructorId, StringComparer.Ordinal)
            .Select(g => g.First())
            .Select(c => new IsmsPerson(c.InstructorId, null, string.IsNullOrWhiteSpace(c.InstructorName) ? c.InstructorId : c.InstructorName, null, true, Faculty: true, Teaching: true))
            .Where(p => Matches(query.Search, p.Name, p.Id))
            .OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
        return Page(people, query);
    }

    private async Task<IsmsDirectoryPage<IsmsDirectorySubject>> LocalSubjectsAsync(IsmsDirectoryQuery query, CancellationToken ct)
    {
        if (query.Active == false) return Page<IsmsDirectorySubject>([], query);
        var rows = await db.IsmsClasses.AsNoTracking().Where(c => c.IsActive)
            .Select(c => new { c.SubjectId, c.SubjectCode, c.SubjectName })
            .Distinct()
            .ToListAsync(ct);
        var subjects = rows
            .GroupBy(c => c.SubjectId)
            .Select(g => g.First())
            .Select(c => new IsmsDirectorySubject(c.SubjectId, c.SubjectCode, c.SubjectName, null, true))
            .Where(s => Matches(query.Search, s.Name, s.Code ?? ""))
            .OrderBy(s => s.Code ?? s.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
        return Page(subjects, query);
    }

    /// <summary>Students on the class list of a class ISMS still offers.</summary>
    private IQueryable<IsmsClassStudent> ActiveClassStudents() =>
        from student in db.IsmsClassStudents.AsNoTracking()
        join item in db.IsmsClasses.AsNoTracking() on student.ClassId equals item.Id
        where student.IsActive && item.IsActive
        select student;

    private static IsmsDirectoryPage<T> Page<T>(IReadOnlyList<T> all, IsmsDirectoryQuery query)
    {
        var page = Math.Max(1, query.Page);
        var size = Math.Clamp(query.PageSize, 1, 500);
        return new IsmsDirectoryPage<T>(all.Skip((page - 1) * size).Take(size).ToList(), page, size, all.Count);
    }

    private static bool Matches(string? search, params string[] values) =>
        string.IsNullOrWhiteSpace(search) || values.Any(value => value.Contains(search.Trim(), StringComparison.OrdinalIgnoreCase));

    private static string PersonName(string first, string middle, string last, string fallback)
    {
        var given = string.Join(" ", new[] { first, middle }.Where(part => !string.IsNullOrWhiteSpace(part)).Select(part => part.Trim()));
        var family = last.Trim();
        if (family.Length > 0 && given.Length > 0) return $"{family}, {given}";
        if (family.Length > 0) return family;
        return given.Length > 0 ? given : fallback;
    }
}
