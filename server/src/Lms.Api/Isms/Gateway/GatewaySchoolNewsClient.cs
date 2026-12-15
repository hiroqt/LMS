using System.Globalization;

namespace Lms.Api.Isms.Gateway;

/// <summary>
/// <see cref="IIsmsSchoolNewsClient"/> for the school's centralized gateway: <c>api/announcements</c>,
/// <c>api/birthdays</c>, and a person's branch from <c>api/students/{id}</c> or <c>api/employees/{id}</c>.
/// </summary>
internal sealed class GatewaySchoolNewsClient(HttpClient http, ILogger<GatewaySchoolNewsClient> logger) : IIsmsSchoolNewsClient
{
    public async Task<int?> GetBranchAsync(string personId, IsmsAudience personKind, CancellationToken ct = default)
    {
        var directory = personKind == IsmsAudience.Students ? "api/students" : "api/employees";
        var person = await GatewayHttp.GetAsync<GatewayPersonBranch>(http, logger, $"{directory}/{Uri.EscapeDataString(personId)}", directory + "/{refId}", ct);
        return person?.BranchId;
    }

    public async Task<IReadOnlyList<IsmsAnnouncement>> GetAnnouncementsAsync(IsmsAudience audience, int? branchId, CancellationToken ct = default)
    {
        var uri = "api/announcements?audience=" + (audience == IsmsAudience.Students ? "students" : "personnel");
        if (branchId is { } branch) uri += "&branchId=" + branch.ToString(CultureInfo.InvariantCulture);
        var list = await GatewayHttp.GetAsync<GatewayAnnouncementList>(http, logger, uri, "api/announcements", ct) ?? throw NoRoute("announcements");
        return (list.Items ?? [])
            // A post whose audience or branch is missing cannot be shown to the right people, so it is left out.
            .Where(a => !string.IsNullOrWhiteSpace(a.RefId) && a.Audience is (1 or 2 or 3) && a.BranchId is >= 0)
            .Select(a => new IsmsAnnouncement(
                a.RefId!, Clean(a.Subject) ?? "Announcement", a.Details?.Trim() ?? "", (IsmsAudience)a.Audience!.Value, a.BranchId!.Value,
                a.PostedAt, Clean(a.PostedBy), a.HasAttachments))
            .ToList();
    }

    public async Task<IsmsBirthdayWeek> GetBirthdaysAsync(int branchId, CancellationToken ct = default)
    {
        var uri = "api/birthdays?branchId=" + branchId.ToString(CultureInfo.InvariantCulture);
        var week = await GatewayHttp.GetAsync<GatewayBirthdayWeek>(http, logger, uri, "api/birthdays", ct) ?? throw NoRoute("birthdays");
        if (week.WeekStart is not { } start || week.WeekEnd is not { } end)
            throw new IsmsException(IsmsFailure.BadResponse, "The ISMS API sent a birthday week without dates.");
        var people = (week.Items ?? [])
            .Select(b => (Row: b, Name: NameOf(b)))
            .Where(b => b.Name.Length > 0 && b.Row.Date is not null)
            .Select(b => new IsmsBirthday(b.Name, Clean(b.Row.Position), Clean(b.Row.DepartmentName), b.Row.Date!.Value))
            .ToList();
        return new IsmsBirthdayWeek(start, end, people);
    }

    private static string NameOf(GatewayBirthday b) =>
        string.Join(" ", new[] { b.FirstName, b.LastName, b.Suffix }.Select(Clean).Where(part => part is not null));

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    /// <summary>A gateway from before these routes were added.</summary>
    private static IsmsException NoRoute(string what) => new(IsmsFailure.BadResponse, $"The ISMS gateway does not serve {what} yet.", 404);
}
