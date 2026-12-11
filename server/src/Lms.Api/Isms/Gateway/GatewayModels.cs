namespace Lms.Api.Isms.Gateway;

// Shapes returned by the school's centralized gateway (camelCase JSON). Only the fields the LMS
// uses are listed; unknown extra fields are ignored on read.

/// <summary>GET api/terms/current: the open school year and, when one is open, the semester.</summary>
internal sealed record GatewayTerm(int SchoolYearId, string? SyFrom, string? SyTo, int? SemesterId, string? SemesterName);

internal sealed record GatewayInstructor(string? RefId, string? Name);

/// <summary>A "TBA" day has no time or room yet.</summary>
internal sealed record GatewayMeeting(string? Day, string? TimeFrom, string? TimeTo, int? RoomId, int? Modality, string? InstructorRefId);

/// <summary>One subject taught in one section schedule; ScheduleRefId + SubjectId identify it.</summary>
internal sealed record GatewayClass(
    string? ScheduleRefId,
    int? SchoolYearId,
    int? SemesterId,
    int? SectionId,
    string? SectionName,
    int? SubjectId,
    string? SubjectCode,
    string? SubjectName,
    decimal? Units,
    IReadOnlyList<GatewayInstructor>? Instructors,
    IReadOnlyList<GatewayMeeting>? Meetings);

/// <summary>GET api/classes: one page. There is no total; a short page is the last page.</summary>
internal sealed record GatewayClassPage(int Page, int PageSize, IReadOnlyList<GatewayClass>? Items);

internal sealed record GatewayRosterStudent(string? EnrollmentId, string? StudentRefId, string? FirstName, string? MiddleName, string? LastName);

/// <summary>GET api/classes/{scheduleRefId}/subjects/{subjectId}/roster: active students only.</summary>
internal sealed record GatewayRoster(IReadOnlyList<GatewayRosterStudent>? Items);
