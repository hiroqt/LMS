namespace Lms.Api.Isms;

// School announcements and employee birthdays (D-107). ISMS owns them; the LMS only reads.

/// <summary>Who an ISMS announcement is for: the codes of announcements_tbl.Audience.</summary>
public enum IsmsAudience
{
    Everyone = 1,
    Personnel = 2,
    Students = 3,
}

/// <param name="BranchId">0 means every branch.</param>
/// <param name="Details">Plain text, as typed in ISMS.</param>
public sealed record IsmsAnnouncement(
    string Id, string Title, string Details, IsmsAudience Audience, int BranchId, DateTimeOffset? PostedAt, string? PostedBy, bool HasAttachments);

/// <param name="Date">This week's date of the birthday. The year of birth is never read.</param>
public sealed record IsmsBirthday(string Name, string? Position, string? Department, DateOnly Date);

/// <summary>The birthdays of one Monday-to-Sunday week.</summary>
public sealed record IsmsBirthdayWeek(DateOnly WeekStart, DateOnly WeekEnd, IReadOnlyList<IsmsBirthday> Items);

/// <summary>Where the school news comes from: the gateway, or the fictional one in Demo mode. Absent with "v1".</summary>
public interface IIsmsSchoolNewsClient
{
    /// <summary>The branch of a student or an employee; null when ISMS has none for them.</summary>
    Task<int?> GetBranchAsync(string personId, IsmsAudience personKind, CancellationToken ct = default);

    /// <summary>Active posts for one audience and branch, newest first. <see cref="SchoolNews"/> checks them again.</summary>
    Task<IReadOnlyList<IsmsAnnouncement>> GetAnnouncementsAsync(IsmsAudience audience, int? branchId, CancellationToken ct = default);

    Task<IsmsBirthdayWeek> GetBirthdaysAsync(int branchId, CancellationToken ct = default);
}

/// <summary>What one signed-in person may see of the school's news.</summary>
public interface ISchoolNews
{
    /// <summary>
    /// Posts for everyone and for this person's side (students, or personnel), for every branch and
    /// for their own. Null when this LMS has no source for them.
    /// </summary>
    Task<IsmsSnapshot<IReadOnlyList<IsmsAnnouncement>>?> GetAnnouncementsAsync(string personId, IsmsAudience personKind, CancellationToken ct = default);

    /// <summary>
    /// This week's birthdays in an employee's branch; empty when ISMS gives the employee no branch.
    /// Null when this LMS has no source for them.
    /// </summary>
    Task<IsmsSnapshot<IsmsBirthdayWeek>?> GetBirthdaysAsync(string employeeId, CancellationToken ct = default);
}
