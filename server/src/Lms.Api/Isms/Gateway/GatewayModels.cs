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

internal sealed record GatewayRosterStudent(string? EnrollmentId, string? StudentRefId, string? FirstName, string? MiddleName, string? LastName, string? StudentNo = null);

/// <summary>GET api/classes/{scheduleRefId}/subjects/{subjectId}/roster: active students only.</summary>
internal sealed record GatewayRoster(IReadOnlyList<GatewayRosterStudent>? Items);

// ---- Admin workspace (GatewayDirectoryClient)

internal sealed record GatewayStudentCounts(int Active, int Inactive, int EnrolledThisTerm);

internal sealed record GatewayEmployeeCounts(int Active, int Inactive, int Faculty, int TeachingThisTerm);

internal sealed record GatewayClassCounts(int Active);

/// <summary>GET api/summary: head counts. The term counts are zero when no school year is open.</summary>
internal sealed record GatewaySummary(int? SchoolYearId, int? SemesterId, GatewayStudentCounts? Students, GatewayEmployeeCounts? Employees, GatewayClassCounts? Classes);

internal sealed record GatewaySchoolYear(int Id, string? SyFrom, string? SyTo, bool IsCurrent, int? Status);

internal sealed record GatewaySemester(int Id, string? Name, bool IsCurrent, int? Status);

/// <summary>GET api/terms: every school year and semester; Current is null when no school year is open.</summary>
internal sealed record GatewayTermList(GatewayTerm? Current, IReadOnlyList<GatewaySchoolYear>? SchoolYears, IReadOnlyList<GatewaySemester>? Semesters);

/// <summary>One page of a directory, with the count of everything the filters match.</summary>
internal sealed record GatewayPage<T>(int Page, int PageSize, int Total, IReadOnlyList<T>? Items);

/// <summary>Status 1 is active.</summary>
internal sealed record GatewayStudent(string? RefId, string? StudentNo, string? FirstName, string? MiddleName, string? LastName, string? Suffix, string? Email, int? Status);

internal sealed record GatewayEmployee(
    string? RefId, string? EmpNo, string? FirstName, string? MiddleName, string? LastName, string? Suffix, string? Email,
    string? Position, string? DepartmentName, int? Status, bool Faculty, bool TeachingThisTerm);

internal sealed record GatewaySubject(int Id, string? Code, string? Name, decimal? Units, int? Status);

// ---- School announcements and birthdays (GatewaySchoolNewsClient)

/// <summary>GET api/students/{refId} or api/employees/{refId}: only the branch is read.</summary>
internal sealed record GatewayPersonBranch(int? BranchId);

/// <summary>Audience is 1 everyone, 2 personnel, 3 students; BranchId 0 is every branch. PostedAt carries its offset.</summary>
internal sealed record GatewayAnnouncement(
    string? RefId, string? Subject, string? Details, int? Audience, int? BranchId, DateTimeOffset? PostedAt, string? PostedBy, bool HasAttachments);

internal sealed record GatewayAnnouncementList(IReadOnlyList<GatewayAnnouncement>? Items);

/// <summary>Date is this week's date of the birthday; ISMS does not send the year of birth.</summary>
internal sealed record GatewayBirthday(
    string? FirstName, string? MiddleName, string? LastName, string? Suffix, string? Position, string? DepartmentName, DateOnly? Date);

internal sealed record GatewayBirthdayWeek(DateOnly? WeekStart, DateOnly? WeekEnd, IReadOnlyList<GatewayBirthday>? Items);
