namespace Lms.Api.Identity;

/// <summary>
/// Who is making a request: an ISMS reference id (students_tbl.RefID or employees_tbl.RefID) and
/// the LMS role. It comes from a signed-in session (<see cref="UserIdentity"/>) or, in Development
/// and Demo mode only, from the demo headers (<see cref="DemoIdentity"/>).
/// </summary>
public sealed record CurrentUser(string Id, string Role)
{
    public const string Instructor = "instructor";
    public const string Student = "student";
    /// <summary>The admin workspace (/api/admin). Admins have no classes and cannot use the class endpoints.</summary>
    public const string Admin = "admin";

    public bool IsInstructor => Role == Instructor;
    public bool IsStudent => Role == Student;
    public bool IsAdmin => Role == Admin;
}
