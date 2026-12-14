using System.Globalization;
using System.Text;

namespace Lms.Api.Isms.Gateway;

/// <summary>
/// <see cref="IIsmsDirectoryClient"/> for the school's centralized gateway: its head counts
/// (<c>api/summary</c>), term lists (<c>api/terms</c>) and directories (<c>api/students</c>,
/// <c>api/employees</c>, <c>api/subjects</c>). Search text is sent as one escaped query value;
/// the gateway and the ISMS handler pass it to MySQL only as a parameter.
/// </summary>
internal sealed class GatewayDirectoryClient(HttpClient http, ILogger<GatewayDirectoryClient> logger) : IIsmsDirectoryClient
{
    // The ISMS handler accepts at most this many rows a page.
    private const int MaxPageSize = 500;

    public async Task<IsmsHeadCounts?> GetHeadCountsAsync(CancellationToken ct = default)
    {
        var summary = await GatewayHttp.GetAsync<GatewaySummary>(http, logger, "api/summary", "api/summary", ct);
        if (summary is null) return null;
        return new IsmsHeadCounts(
            summary.Students?.Active ?? 0,
            summary.Students?.Inactive ?? 0,
            summary.Students?.EnrolledThisTerm ?? 0,
            summary.Employees?.Active ?? 0,
            summary.Employees?.Inactive ?? 0,
            summary.Employees?.Faculty ?? 0,
            summary.Employees?.TeachingThisTerm ?? 0,
            summary.Classes?.Active ?? 0);
    }

    public async Task<IsmsTermList?> GetTermsAsync(CancellationToken ct = default)
    {
        var terms = await GatewayHttp.GetAsync<GatewayTermList>(http, logger, "api/terms", "api/terms", ct);
        if (terms is null) return null;

        var years = (terms.SchoolYears ?? [])
            .Select(y => new IsmsLookup(y.Id, YearName(y.SyFrom, y.SyTo, y.Id), y.Status?.ToString(CultureInfo.InvariantCulture), y.IsCurrent))
            .ToList();
        var semesters = (terms.Semesters ?? [])
            .Select(s => new IsmsLookup(s.Id, s.Name ?? s.Id.ToString(CultureInfo.InvariantCulture), s.Status?.ToString(CultureInfo.InvariantCulture), s.IsCurrent))
            .ToList();
        var current = terms.Current is { } term
            ? string.Join(" · ", new[] { YearName(term.SyFrom, term.SyTo, term.SchoolYearId), term.SemesterName }.Where(part => !string.IsNullOrWhiteSpace(part)))
            : null;
        return new IsmsTermList(current, years, semesters);
    }

    public async Task<IsmsDirectoryPage<IsmsPerson>?> GetStudentsAsync(IsmsDirectoryQuery query, CancellationToken ct = default)
    {
        var page = await GatewayHttp.GetAsync<GatewayPage<GatewayStudent>>(http, logger, "api/students" + QueryString(query), "api/students", ct);
        if (page is null) return null;
        var people = (page.Items ?? [])
            .Where(s => !string.IsNullOrWhiteSpace(s.RefId))
            .Select(s => new IsmsPerson(s.RefId!, s.StudentNo, FullName(s.FirstName, s.MiddleName, s.LastName, s.Suffix, s.RefId!), s.Email, s.Status == 1))
            .ToList();
        return new IsmsDirectoryPage<IsmsPerson>(people, page.Page, page.PageSize, page.Total);
    }

    public async Task<IsmsDirectoryPage<IsmsPerson>?> GetEmployeesAsync(IsmsDirectoryQuery query, CancellationToken ct = default)
    {
        var uri = "api/employees" + QueryString(query) + (query.FacultyOnly ? "&faculty=true" : "");
        var page = await GatewayHttp.GetAsync<GatewayPage<GatewayEmployee>>(http, logger, uri, "api/employees", ct);
        if (page is null) return null;
        var people = (page.Items ?? [])
            .Where(e => !string.IsNullOrWhiteSpace(e.RefId))
            .Select(e => new IsmsPerson(
                e.RefId!, e.EmpNo, FullName(e.FirstName, e.MiddleName, e.LastName, e.Suffix, e.RefId!), e.Email, e.Status == 1,
                e.Position, e.DepartmentName, e.Faculty, e.TeachingThisTerm))
            .ToList();
        return new IsmsDirectoryPage<IsmsPerson>(people, page.Page, page.PageSize, page.Total);
    }

    public async Task<IsmsDirectoryPage<IsmsDirectorySubject>?> GetSubjectsAsync(IsmsDirectoryQuery query, CancellationToken ct = default)
    {
        var page = await GatewayHttp.GetAsync<GatewayPage<GatewaySubject>>(http, logger, "api/subjects" + QueryString(query), "api/subjects", ct);
        if (page is null) return null;
        var subjects = (page.Items ?? [])
            .Select(s => new IsmsDirectorySubject(s.Id, s.Code, s.Name ?? s.Code ?? "", s.Units, s.Status == 1))
            .ToList();
        return new IsmsDirectoryPage<IsmsDirectorySubject>(subjects, page.Page, page.PageSize, page.Total);
    }

    private static string QueryString(IsmsDirectoryQuery query)
    {
        var text = new StringBuilder("?page=").Append(Math.Max(1, query.Page).ToString(CultureInfo.InvariantCulture))
            .Append("&pageSize=").Append(Math.Clamp(query.PageSize, 1, MaxPageSize).ToString(CultureInfo.InvariantCulture));
        if (query.Active is { } active) text.Append("&status=").Append(active ? "active" : "inactive");
        // The handler takes up to 100 characters of search text.
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var search = query.Search.Trim();
            text.Append("&search=").Append(Uri.EscapeDataString(search.Length > 100 ? search[..100] : search));
        }
        return text.ToString();
    }

    private static string YearName(string? from, string? to, int id) =>
        !string.IsNullOrWhiteSpace(from) && !string.IsNullOrWhiteSpace(to) ? $"{from}-{to}"
        : !string.IsNullOrWhiteSpace(from) ? from
        : id.ToString(CultureInfo.InvariantCulture);

    /// <summary>"Last, First Middle Suffix", the order school lists use; the id when ISMS has no name.</summary>
    private static string FullName(string? first, string? middle, string? last, string? suffix, string fallback)
    {
        var given = string.Join(" ", new[] { first, middle, suffix }.Where(part => !string.IsNullOrWhiteSpace(part)).Select(part => part!.Trim()));
        var family = last?.Trim() ?? "";
        if (family.Length > 0 && given.Length > 0) return $"{family}, {given}";
        if (family.Length > 0) return family;
        return given.Length > 0 ? given : fallback;
    }
}
