namespace Lms.Api.Isms;

// What the admin workspace reads about the whole school: head counts, the term lists and the
// directories of people and subjects. ISMS owns all of it; the LMS only reads.

/// <summary>Head counts. The term counts are zero when ISMS has no open school year.</summary>
/// <param name="Faculty">Active employees with subjects handled, as ISMS's own home page counts them.</param>
/// <param name="TeachingThisTerm">Employees on a class schedule of the term.</param>
public sealed record IsmsHeadCounts(
    int StudentsActive,
    int StudentsInactive,
    int StudentsEnrolledThisTerm,
    int EmployeesActive,
    int EmployeesInactive,
    int Faculty,
    int TeachingThisTerm,
    int ActiveClasses);

public sealed record IsmsTermList(string? CurrentTermName, IReadOnlyList<IsmsLookup> SchoolYears, IReadOnlyList<IsmsLookup> Semesters);

/// <summary>A student or an employee.</summary>
/// <param name="Id">The ISMS reference id, the same id LMS classes and sign-ins use.</param>
/// <param name="Number">The student number or employee number.</param>
public sealed record IsmsPerson(
    string Id,
    string? Number,
    string Name,
    string? Email,
    bool Active,
    string? Position = null,
    string? Department = null,
    bool Faculty = false,
    bool Teaching = false);

public sealed record IsmsDirectorySubject(int Id, string? Code, string Name, decimal? Units, bool Active);

public sealed record IsmsDirectoryPage<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);

/// <param name="Active">Null for everyone.</param>
/// <param name="FacultyOnly">Employees only: keep those with subjects handled.</param>
public sealed record IsmsDirectoryQuery(string? Search, bool? Active, int Page, int PageSize, bool FacultyOnly = false);

/// <summary>An answer and where it came from.</summary>
/// <param name="Source"><see cref="DirectorySource.Isms"/> or <see cref="DirectorySource.LmsCopy"/>.</param>
/// <param name="Note">Why the LMS's own copy was used, when it was.</param>
public sealed record IsmsDirectoryResult<T>(T Data, string Source, DateTimeOffset AsOf, string? Note = null);

public static class DirectorySource
{
    /// <summary>Read from ISMS through the gateway: the whole school.</summary>
    public const string Isms = "isms";
    /// <summary>
    /// Worked out from the classes and class lists the LMS has synced: only people on a class of
    /// the current term, with no email, number or status. Used where the gateway's admin routes
    /// are not there (the "v1" stand-in, Demo mode, or an older gateway).
    /// </summary>
    public const string LmsCopy = "lms";
}

/// <summary>The gateway's admin routes. Registered only when <c>Isms:Api</c> is "gateway".</summary>
public interface IIsmsDirectoryClient
{
    /// <summary>Each returns null when the gateway has no such route (404).</summary>
    Task<IsmsHeadCounts?> GetHeadCountsAsync(CancellationToken ct = default);
    Task<IsmsTermList?> GetTermsAsync(CancellationToken ct = default);
    Task<IsmsDirectoryPage<IsmsPerson>?> GetStudentsAsync(IsmsDirectoryQuery query, CancellationToken ct = default);
    Task<IsmsDirectoryPage<IsmsPerson>?> GetEmployeesAsync(IsmsDirectoryQuery query, CancellationToken ct = default);
    Task<IsmsDirectoryPage<IsmsDirectorySubject>?> GetSubjectsAsync(IsmsDirectoryQuery query, CancellationToken ct = default);
}

/// <summary>
/// The school-wide reads of the admin workspace: from ISMS when the gateway serves them,
/// otherwise from the LMS's synced copy (see <see cref="DirectorySource"/>). Never throws for an
/// ISMS failure; the result says which source answered.
/// </summary>
public interface IIsmsDirectory
{
    Task<IsmsDirectoryResult<IsmsHeadCounts>> GetHeadCountsAsync(CancellationToken ct = default);
    Task<IsmsDirectoryResult<IsmsTermList>> GetTermsAsync(CancellationToken ct = default);
    Task<IsmsDirectoryResult<IsmsDirectoryPage<IsmsPerson>>> GetStudentsAsync(IsmsDirectoryQuery query, CancellationToken ct = default);
    Task<IsmsDirectoryResult<IsmsDirectoryPage<IsmsPerson>>> GetEmployeesAsync(IsmsDirectoryQuery query, CancellationToken ct = default);
    Task<IsmsDirectoryResult<IsmsDirectoryPage<IsmsDirectorySubject>>> GetSubjectsAsync(IsmsDirectoryQuery query, CancellationToken ct = default);
}
