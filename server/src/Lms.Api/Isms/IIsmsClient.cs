namespace Lms.Api.Isms;

/// <summary>
/// Typed client for the ISMS API. List methods follow every page and return the full list.
/// Failures are thrown as <see cref="IsmsException"/>.
/// </summary>
public interface IIsmsClient
{
    Task<IReadOnlyList<IsmsLookup>> GetSchoolYearsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<IsmsLookup>> GetSemestersAsync(CancellationToken ct = default);
    Task<IReadOnlyList<IsmsSubject>> GetSubjectsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<IsmsInstructor>> GetInstructorsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<IsmsSchedule>> GetSchedulesAsync(IsmsScheduleQuery query, CancellationToken ct = default);
    /// <summary>
    /// The class list of one subject in one schedule. The "v1" API keeps one list per schedule
    /// and ignores <paramref name="subjectId"/>; the gateway keeps one per schedule + subject.
    /// </summary>
    Task<IReadOnlyList<IsmsStudent>> GetScheduleStudentsAsync(string scheduleId, int subjectId, CancellationToken ct = default);

    /// <summary>True when class lists differ by subject, so they must be fetched and cached per subject.</summary>
    bool RosterIsPerSubject { get; }

    /// <summary>One small authenticated request; never throws for HTTP or network failures.</summary>
    Task<IsmsProbeResult> ProbeAsync(CancellationToken ct = default);
}
