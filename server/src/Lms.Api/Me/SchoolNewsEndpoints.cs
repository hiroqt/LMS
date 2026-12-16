using Lms.Api.Identity;
using Lms.Api.Isms;

namespace Lms.Api.Me;

/// <param name="Audience"><c>everyone</c>, <c>students</c> or <c>personnel</c>.</param>
/// <param name="HasAttachments">The files themselves stay in ISMS.</param>
public sealed record SchoolAnnouncementItem(string Id, string Title, string Message, string Audience, DateTimeOffset? PostedAt, string? PostedByName, bool HasAttachments);

/// <param name="Available">False when this LMS is not connected to a source of school news.</param>
/// <param name="IsStale">ISMS could not be reached, so this is the copy read at <paramref name="AsOf"/>.</param>
public sealed record SchoolAnnouncements(bool Available, IReadOnlyList<SchoolAnnouncementItem> Items, DateTimeOffset? AsOf, bool IsStale);

public sealed record BirthdayItem(string Name, string? Position, string? Department, DateOnly Date);
public sealed record Birthdays(bool Available, DateOnly? WeekStart, DateOnly? WeekEnd, IReadOnlyList<BirthdayItem> Items, DateTimeOffset? AsOf, bool IsStale);

/// <summary>
/// The school's announcements and this week's employee birthdays, read from ISMS (D-107). Who is
/// asking decides the audience and the branch; a request cannot ask for another. Birthdays are for
/// instructors only.
/// </summary>
public static class SchoolNewsEndpoints
{
    public static IEndpointRouteBuilder MapSchoolNewsEndpoints(this IEndpointRouteBuilder app)
    {
        var me = app.MapGroup("/api/me").RequireUser();

        me.MapGet("/school-announcements", async (HttpContext http, ISchoolNews news, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var posts = await news.GetAnnouncementsAsync(user.Id, user.IsStudent ? IsmsAudience.Students : IsmsAudience.Personnel, ct);
            return posts is null
                ? new SchoolAnnouncements(false, [], null, false)
                : new SchoolAnnouncements(true, [.. posts.Data.Select(p => new SchoolAnnouncementItem(
                    p.Id, p.Title, p.Details, p.Audience.ToString().ToLowerInvariant(), p.PostedAt, p.PostedBy, p.HasAttachments))], posts.SyncedAt, posts.IsStale);
        }).WithName("GetSchoolAnnouncements");

        me.MapGet("/birthdays", async Task<IResult> (HttpContext http, ISchoolNews news, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            if (!user.IsInstructor)
                return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only instructors can see employee birthdays.");
            var week = await news.GetBirthdaysAsync(user.Id, ct);
            return TypedResults.Ok(week is null
                ? new Birthdays(false, null, null, [], null, false)
                : new Birthdays(true, week.Data.WeekStart, week.Data.WeekEnd, [.. week.Data.Items.Select(b => new BirthdayItem(b.Name, b.Position, b.Department, b.Date))], week.SyncedAt, week.IsStale));
        }).WithName("GetBirthdays");

        return app;
    }
}
