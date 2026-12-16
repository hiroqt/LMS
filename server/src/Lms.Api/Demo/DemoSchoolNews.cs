using Lms.Api.Isms;
using Lms.Api.Submissions;

namespace Lms.Api.Demo;

/// <summary>
/// Fictional school announcements and birthdays for Demo mode, dated from the demo clock. Everyone
/// in the demo is in branch 1. The list also holds posts for the other side and for another branch,
/// as the real table does, so the demo shows that <see cref="SchoolNews"/> keeps them apart.
/// </summary>
public sealed class DemoSchoolNewsClient(TimeProvider time) : IIsmsSchoolNewsClient
{
    private const int Branch = 1;
    private const int OtherBranch = 2;

    public Task<int?> GetBranchAsync(string personId, IsmsAudience personKind, CancellationToken ct = default) => Task.FromResult<int?>(Branch);

    public Task<IReadOnlyList<IsmsAnnouncement>> GetAnnouncementsAsync(IsmsAudience audience, int? branchId, CancellationToken ct = default)
    {
        var now = time.GetUtcNow();
        return Task.FromResult<IReadOnlyList<IsmsAnnouncement>>(
        [
            new("demo-1", "Foundation Day program", "Classes end at 12:00 noon on Friday.\nThe program starts at 1:00 PM in the covered court.", IsmsAudience.Everyone, 0, now.AddHours(-20), "Grace Mendoza", false),
            new("demo-2", "Faculty meeting on Monday", "Bring your class records for the midterm review. Room 301, 3:00 PM.", IsmsAudience.Personnel, Branch, now.AddDays(-1.5), "Grace Mendoza", true),
            new("demo-3", "Scholarship applications are open", "Submit your form to the registrar by the end of the month.", IsmsAudience.Students, Branch, now.AddDays(-2), "Paolo Garcia", true),
            new("demo-4", "Library hours at the North Campus", "The North Campus library opens at 9:00 AM this week.", IsmsAudience.Everyone, OtherBranch, now.AddDays(-3), "Paolo Garcia", false),
        ]);
    }

    public Task<IsmsBirthdayWeek> GetBirthdaysAsync(int branchId, CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), LatePenalty.Zone).DateTime);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var items = new List<IsmsBirthday>
        {
            new("Teresa Aquino", "Librarian", "Library", monday),
            new("Marco Villanueva", "Instructor", "Computer Studies", today),
            new("Elena Domingo", "Registrar", "Registrar's Office", monday.AddDays(6)),
        };
        return Task.FromResult(new IsmsBirthdayWeek(monday, monday.AddDays(6), [.. items.OrderBy(b => b.Date)]));
    }
}
