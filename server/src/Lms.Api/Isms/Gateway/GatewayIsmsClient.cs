using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace Lms.Api.Isms.Gateway;

/// <summary>
/// <see cref="IIsmsClient"/> for the school's centralized gateway (Isms:Api = "gateway"). The
/// gateway's answers are turned into the same shapes the "v1" client returns, so the catalog,
/// the sync and the endpoints do not change. Differences handled here:
/// <list type="bullet">
/// <item>The current term is one call; it becomes a one-item school-year and semester list.</item>
/// <item>A class lists several instructors; it becomes one schedule row per instructor, each with
/// that instructor's meetings. A class with no instructor yet is left out until it has one.</item>
/// <item>There are no subject or instructor lists; they are read off the current classes.</item>
/// <item>Class lists are per schedule + subject.</item>
/// </list>
/// Base address, the key header and timeouts are set in <see cref="IsmsServiceCollectionExtensions"/>;
/// retries are in <see cref="IsmsRetryHandler"/> and request pacing in <see cref="IsmsThrottleHandler"/>.
/// </summary>
internal sealed class GatewayIsmsClient(HttpClient http, IOptions<IsmsOptions> options, ILogger<GatewayIsmsClient> logger) : IIsmsClient
{
    // Safety net against a gateway that never sends a short page.
    private const int MaxPages = 1000;

    private const string TermPath = "api/terms/current";
    private const string ClassesPath = "api/classes";

    public bool RosterIsPerSubject => true;

    public async Task<IReadOnlyList<IsmsLookup>> GetSchoolYearsAsync(CancellationToken ct = default)
    {
        var term = await GetCurrentTermAsync(ct);
        var years = new List<IsmsLookup>();
        if (term is not null) years.Add(new IsmsLookup(term.SchoolYearId, SchoolYearName(term), "1", true));
        return years;
    }

    public async Task<IReadOnlyList<IsmsLookup>> GetSemestersAsync(CancellationToken ct = default)
    {
        var term = await GetCurrentTermAsync(ct);
        var semesters = new List<IsmsLookup>();
        if (term?.SemesterId is { } id) semesters.Add(new IsmsLookup(id, term.SemesterName ?? "", "1", true));
        return semesters;
    }

    public async Task<IReadOnlyList<IsmsSubject>> GetSubjectsAsync(CancellationToken ct = default)
    {
        var classes = await GetClassesAsync(null, null, ct);
        return classes
            .Where(c => c.SubjectId is not null)
            .GroupBy(c => c.SubjectId!.Value)
            .Select(g => g.First())
            .Select(c => new IsmsSubject(c.SubjectId!.Value, c.SubjectCode, c.SubjectName ?? c.SubjectCode ?? "", (int)decimal.Round(c.Units ?? 0m), null))
            .OrderBy(s => s.Code ?? s.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<IReadOnlyList<IsmsInstructor>> GetInstructorsAsync(CancellationToken ct = default)
    {
        var classes = await GetClassesAsync(null, null, ct);
        return classes
            .SelectMany(c => c.Instructors ?? [])
            .Where(i => !string.IsNullOrWhiteSpace(i.RefId))
            .GroupBy(i => i.RefId!, StringComparer.Ordinal)
            .Select(g => g.First())
            // The gateway sends one full name, not its parts; it is carried in LastName.
            .Select(i => new IsmsInstructor(i.RefId!, null, null, null, i.Name ?? i.RefId, null, null, null, null))
            .OrderBy(i => i.LastName, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<IReadOnlyList<IsmsSchedule>> GetSchedulesAsync(IsmsScheduleQuery query, CancellationToken ct = default)
    {
        // The gateway only takes positive ids; anything else matches no class.
        if (query.SchoolYearId is <= 0 || query.SemesterId is <= 0) return new List<IsmsSchedule>();

        var classes = await GetClassesAsync(query.SchoolYearId, query.SemesterId, ct);
        // Instructor and subject are filtered here, so caller text never reaches the gateway's URL.
        var instructor = string.IsNullOrWhiteSpace(query.InstructorId) ? null : query.InstructorId.Trim();
        return classes
            .SelectMany(c => ToSchedules(c))
            .Where(s => instructor is null || string.Equals(s.InstructorId, instructor, StringComparison.Ordinal))
            .Where(s => query.SubjectId is null || s.SubjectId == query.SubjectId)
            .ToList();
    }

    public async Task<IReadOnlyList<IsmsStudent>> GetScheduleStudentsAsync(string scheduleId, int subjectId, CancellationToken ct = default)
    {
        var path = $"api/classes/{Uri.EscapeDataString(scheduleId)}/subjects/{subjectId.ToString(CultureInfo.InvariantCulture)}/roster";
        var roster = await GetAsync<GatewayRoster>(path, "api/classes/{scheduleRefId}/subjects/{subjectId}/roster", ct)
            ?? throw new IsmsException(IsmsFailure.NotFound, "The ISMS API has no such record (404).", 404);
        return (roster.Items ?? [])
            .Select(s => new IsmsStudent(s.StudentRefId ?? "", s.EnrollmentId ?? "", s.FirstName, s.MiddleName, s.LastName))
            .ToList();
    }

    public async Task<IsmsProbeResult> ProbeAsync(CancellationToken ct = default)
    {
        try
        {
            using var response = await http.GetAsync(TermPath, ct);
            // 404 here means the key was accepted but no school year is open: reachable and authorized.
            var status = response.StatusCode == HttpStatusCode.NotFound ? 200 : (int)response.StatusCode;
            return new IsmsProbeResult(status);
        }
        catch (IsmsException ex) when (ex.Failure == IsmsFailure.RateLimited)
        {
            return new IsmsProbeResult(429);
        }
        catch (Exception ex) when (IsNetworkFailure(ex, ct))
        {
            logger.LogWarning("ISMS status probe failed: {ErrorType}", ex.GetType().Name);
            return new IsmsProbeResult(null);
        }
    }

    /// <summary>The open term, or null when the school has no open school year.</summary>
    private Task<GatewayTerm?> GetCurrentTermAsync(CancellationToken ct) => GetAsync<GatewayTerm>(TermPath, TermPath, ct);

    /// <summary>Every page of the class list. Without a school year the gateway uses the open one.</summary>
    private async Task<List<GatewayClass>> GetClassesAsync(int? schoolYearId, int? semesterId, CancellationToken ct)
    {
        var requestedPageSize = Math.Clamp(options.Value.PageSize, 1, 200);
        var all = new List<GatewayClass>();

        for (var page = 1; page <= MaxPages; page++)
        {
            var uri = new StringBuilder(ClassesPath)
                .Append("?page=").Append(page.ToString(CultureInfo.InvariantCulture))
                .Append("&pageSize=").Append(requestedPageSize.ToString(CultureInfo.InvariantCulture));
            if (schoolYearId is { } sy) uri.Append("&syId=").Append(sy.ToString(CultureInfo.InvariantCulture));
            if (semesterId is { } sem) uri.Append("&semesterId=").Append(sem.ToString(CultureInfo.InvariantCulture));

            // 404 on the class list means no school year is open: there are no classes.
            var result = await GetAsync<GatewayClassPage>(uri.ToString(), ClassesPath, ct);
            if (result is null) break;

            var items = result.Items ?? [];
            all.AddRange(items);

            // No total is sent, so a short (or empty) page is the last one. The gateway may cap
            // pageSize, so compare against the size it says it used.
            var effectivePageSize = result.PageSize > 0 ? result.PageSize : requestedPageSize;
            if (items.Count == 0 || items.Count < effectivePageSize) break;
        }

        return all;
    }

    /// <summary>One schedule row per instructor of the class, each with that instructor's meetings.</summary>
    private static IEnumerable<IsmsSchedule> ToSchedules(GatewayClass c)
    {
        if (string.IsNullOrWhiteSpace(c.ScheduleRefId) || c.SubjectId is not { } subjectId) yield break;

        foreach (var instructor in c.Instructors ?? [])
        {
            if (string.IsNullOrWhiteSpace(instructor.RefId)) continue;

            var meetings = (c.Meetings ?? [])
                .Where(m => string.Equals(m.InstructorRefId, instructor.RefId, StringComparison.Ordinal))
                // A TBA meeting has no time or room yet: empty times and room 0.
                .Select(m => new IsmsMeeting(m.Day ?? "TBA", m.TimeFrom ?? "", m.TimeTo ?? "", m.RoomId ?? 0, m.Modality ?? 0))
                .ToList();

            yield return new IsmsSchedule(
                c.ScheduleRefId,
                c.SchoolYearId ?? 0,
                c.SemesterId ?? 0,
                c.SectionId ?? 0,
                c.SectionName,
                subjectId,
                c.SubjectCode,
                c.SubjectName ?? c.SubjectCode ?? "",
                instructor.RefId,
                instructor.Name ?? instructor.RefId,
                meetings);
        }
    }

    private static string SchoolYearName(GatewayTerm term) =>
        !string.IsNullOrWhiteSpace(term.SyFrom) && !string.IsNullOrWhiteSpace(term.SyTo) ? $"{term.SyFrom}-{term.SyTo}"
        : !string.IsNullOrWhiteSpace(term.SyFrom) ? term.SyFrom
        : term.SchoolYearId.ToString(CultureInfo.InvariantCulture);

    /// <summary>One GET. Returns null for 404; every other failure is an <see cref="IsmsException"/>.</summary>
    private async Task<T?> GetAsync<T>(string uri, string pathForMessages, CancellationToken ct) where T : class
    {
        HttpResponseMessage response;
        try
        {
            response = await http.GetAsync(uri, ct);
        }
        catch (Exception ex) when (IsNetworkFailure(ex, ct))
        {
            logger.LogWarning("ISMS request to {Path} failed: {ErrorType}", pathForMessages, ex.GetType().Name);
            throw new IsmsException(IsmsFailure.Unreachable, "The ISMS API could not be reached or did not respond in time.", inner: ex);
        }

        using (response)
        {
            var status = (int)response.StatusCode;
            if (response.StatusCode == HttpStatusCode.NotFound) return null;

            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("ISMS request to {Path} answered {StatusCode}", pathForMessages, status);
                throw response.StatusCode switch
                {
                    HttpStatusCode.Unauthorized => new IsmsException(IsmsFailure.Unauthorized, "The ISMS API rejected the LMS's API key (401).", status),
                    HttpStatusCode.Forbidden => new IsmsException(IsmsFailure.Forbidden, "The ISMS API refused this request: the LMS's key lacks the scope (403).", status),
                    HttpStatusCode.TooManyRequests => new IsmsException(IsmsFailure.RateLimited, "The ISMS API is rate limiting the LMS (429).", status, RetryAfterOf(response)),
                    _ when status >= 500 => new IsmsException(IsmsFailure.Unreachable, $"The ISMS API is unavailable ({status}).", status, RetryAfterOf(response)),
                    _ => new IsmsException(IsmsFailure.BadResponse, $"The ISMS API answered an unexpected status ({status}).", status),
                };
            }

            try
            {
                var body = await response.Content.ReadFromJsonAsync<T>(IsmsClient.Json, ct);
                return body ?? throw new JsonException("Empty body.");
            }
            catch (Exception ex) when (ex is JsonException or NotSupportedException)
            {
                logger.LogWarning("ISMS response from {Path} could not be parsed: {ErrorType}", pathForMessages, ex.GetType().Name);
                throw new IsmsException(IsmsFailure.BadResponse, "The ISMS API sent a response the LMS could not read.", status, inner: ex);
            }
        }
    }

    private static TimeSpan? RetryAfterOf(HttpResponseMessage response)
    {
        var retryAfter = response.Headers.RetryAfter;
        if (retryAfter?.Delta is { } delta) return delta;
        if (retryAfter?.Date is { } date) return date - DateTimeOffset.UtcNow;
        return null;
    }

    private static bool IsNetworkFailure(Exception ex, CancellationToken callerToken) =>
        ex is HttpRequestException or TimeoutException
        || (ex is OperationCanceledException && !callerToken.IsCancellationRequested);
}
