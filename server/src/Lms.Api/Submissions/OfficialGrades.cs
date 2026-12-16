using Lms.Api.Data;

namespace Lms.Api.Submissions;

/// <summary>One row of the school's table: whole grades <paramref name="From"/> to <paramref name="To"/>.</summary>
public sealed record GradeEquivalent(int From, int To, string Equivalent, string Remarks);

/// <summary>Percent of a period grade each part is worth. They add up to 100.</summary>
public sealed record OfficialGradeWeights(int TermExam, int Quizzes, int Output, int Attendance, int Character);

/// <summary>The rules a result was worked out with, sent beside it so the client never writes them itself.</summary>
public sealed record OfficialGradeRules(OfficialGradeWeights Weights, int PassingGrade, int ConditionalGrade, IReadOnlyList<GradeEquivalent> Equivalents);

/// <summary>A published or closed piece of work. A null period or component means the instructor has not chosen it.</summary>
public sealed record GradedWork(long Id, string? GradingPeriod, string? Component);

/// <summary>One attendance record. A null period means the instructor has not chosen it.</summary>
/// <param name="DaysPresent">By student id. A student with no entry was not recorded, which is not the same as 0 days.</param>
public sealed record AttendanceRecord(string? GradingPeriod, int SchoolDays, IReadOnlyDictionary<string, int> DaysPresent);

/// <summary>Everything a class's official grades are made of, already read from the database.</summary>
/// <param name="Scores">The score that counts for a student and a piece of work, in percent of its points.</param>
/// <param name="Excused">Work a student is excused from: left out, never a 0.</param>
public sealed record GradeInputs(
    IReadOnlyList<GradedWork> Work,
    IReadOnlyDictionary<(string StudentId, long CourseworkId), decimal> Scores,
    IReadOnlySet<(string StudentId, long CourseworkId)> Excused,
    IReadOnlyList<AttendanceRecord> Attendance,
    IReadOnlyDictionary<(string StudentId, string GradingPeriod), decimal> Character);

/// <summary>Term exam, Quizzes or Output for one student and period.</summary>
/// <param name="Percent">The average of the counted scores; null while a score is missing or nothing counts.</param>
public sealed record WorkPart(decimal? Percent, int Counted, int Missing, int Excused);

/// <param name="Percent">Days present over school days; null until the student is in every record of the period.</param>
public sealed record AttendancePart(decimal? Percent, int? DaysPresent, int SchoolDays);

/// <summary>Why a period grade is blank. See the codes on <see cref="OfficialGrades"/>.</summary>
/// <param name="Part">The <see cref="GradeComponent"/> it is about, when it is about one.</param>
/// <param name="Work">The pieces of work it is about, so a page can link to where each score is entered.</param>
public sealed record BlankReason(string Code, string? Part = null, int? Count = null, IReadOnlyList<long>? Work = null);

/// <param name="Grade">A whole number, or null with at least one of <paramref name="Reasons"/>.</param>
public sealed record PeriodGrade(WorkPart TermExam, WorkPart Quizzes, WorkPart Output, AttendancePart Attendance, decimal? Character,
    int? Grade, string? Equivalent, string? Remarks, IReadOnlyList<BlankReason> Reasons);

/// <summary>The Final Grade: null until Midterm and Finals both have a grade.</summary>
public sealed record FinalGrade(int? Grade, string? Equivalent, string? Remarks);

public sealed record StudentGrades(PeriodGrade Midterm, PeriodGrade Finals, FinalGrade FinalGrade);

/// <summary>
/// The school's official grade (D-109): the only place its numbers and rules are written, and with
/// no database access, so every rule can be tested alone. The weights, the passing grade and the
/// equivalents are the school's, read from ISMS; they are constants on purpose, so no instructor
/// can change them. The questions still open with the school are in
/// client/docs/OFFICIAL_GRADES_PLAN.md.
/// </summary>
public static class OfficialGrades
{
    public const int TermExamWeight = 30;
    public const int QuizWeight = 15;
    public const int OutputWeight = 40;
    public const int AttendanceWeight = 10;
    public const int CharacterWeight = 5;

    public const int PassingGrade = 75;
    /// <summary>From here up to the passing grade the remark is CONDITIONAL; below it, FAILED.</summary>
    public const int ConditionalGrade = 70;

    public const string Passed = "PASSED";
    public const string Conditional = "CONDITIONAL";
    public const string Failed = "FAILED";

    /// <summary>The ISMS table (Grades.aspx, GradesArchive.aspx.vb), highest grades first.</summary>
    public static readonly IReadOnlyList<GradeEquivalent> Equivalents =
    [
        new(98, 100, "1.00", Passed),
        new(95, 97, "1.25", Passed),
        new(92, 94, "1.50", Passed),
        new(88, 91, "1.75", Passed),
        new(85, 87, "2.00", Passed),
        new(82, 84, "2.25", Passed),
        new(79, 81, "2.50", Passed),
        new(76, 78, "2.75", Passed),
        new(PassingGrade, PassingGrade, "3.00", Passed),
        new(ConditionalGrade, PassingGrade - 1, "4.00", Conditional),
        new(0, ConditionalGrade - 1, "5.00", Failed),
    ];

    public static readonly OfficialGradeRules Rules = new(
        new OfficialGradeWeights(TermExamWeight, QuizWeight, OutputWeight, AttendanceWeight, CharacterWeight),
        PassingGrade, ConditionalGrade, Equivalents);

    // Why a period grade is blank.
    /// <summary>Published work has no grading period, or work of this period has no component, so it cannot be placed.</summary>
    public const string UnplacedWork = "unplaced_work";
    /// <summary>An attendance record has no grading period, so it may belong to this one.</summary>
    public const string UnplacedAttendance = "unplaced_attendance";
    /// <summary>The part has no work, or the student is excused from all of it.</summary>
    public const string NothingToCount = "nothing_to_count";
    /// <summary>Work in the part has no score for the student yet.</summary>
    public const string MissingScores = "missing_scores";
    /// <summary>The period has no attendance record.</summary>
    public const string NoAttendance = "no_attendance";
    /// <summary>The student is not in some of the period's attendance records.</summary>
    public const string AttendanceMissing = "attendance_missing";
    public const string NoCharacter = "no_character";

    /// <summary>
    /// To a whole number, .5 up. Plain Math.Round rounds .5 to the even number: 74.5 would become
    /// 74 and turn a pass into a conditional.
    /// </summary>
    public static int Round(decimal value) => (int)Math.Round(value, 0, MidpointRounding.AwayFromZero);

    /// <summary>
    /// A part is kept to 2 decimals, and the grade is worked out from that, so the parts a person
    /// reads on screen give the same grade by hand.
    /// </summary>
    public static decimal RoundPart(decimal percent) => Math.Round(percent, 2, MidpointRounding.AwayFromZero);

    /// <summary>A period grade from its five parts, each in percent.</summary>
    public static int GradeOf(decimal termExam, decimal quizzes, decimal output, decimal attendance, decimal character) =>
        Round((termExam * TermExamWeight + quizzes * QuizWeight + output * OutputWeight + attendance * AttendanceWeight + character * CharacterWeight) / 100m);

    /// <summary>
    /// The Final Grade: the average of the two rounded period grades, rounded the same way, so it
    /// can be checked by hand from the Midterm and Final Term sheets in ISMS.
    /// </summary>
    public static int FinalOf(int midterm, int finals) => Round((midterm + finals) / 2m);

    /// <summary>The equivalent and remarks of a whole grade.</summary>
    public static GradeEquivalent StandingOf(int grade) => Equivalents.FirstOrDefault(e => grade >= e.From) ?? Equivalents[^1];

    /// <summary>Pieces of work the instructor still has to give a grading period or a component.</summary>
    public static int UnplacedWorkCount(GradeInputs inputs) => inputs.Work.Count(w => w.GradingPeriod is null || w.Component is null);

    /// <summary>Attendance records the instructor still has to give a grading period.</summary>
    public static int UnplacedAttendanceCount(GradeInputs inputs) => inputs.Attendance.Count(a => a.GradingPeriod is null && a.SchoolDays > 0);

    /// <summary>
    /// Where a student stands during the term, for the class report: the same weights over the
    /// parts that have something so far, across both periods, divided by the weights of those
    /// parts. Work with no score yet and excused work are left out, so this is never a grade and
    /// must always be labelled "so far". Null until a quiz, an exam or an output has a score. Work
    /// needs a component to count; it does not need a grading period.
    /// </summary>
    public static decimal? StandingSoFar(string studentId, GradeInputs inputs)
    {
        decimal? Part(string component)
        {
            var percents = inputs.Work.Where(w => w.Component == component && !inputs.Excused.Contains((studentId, w.Id)))
                .Select(w => inputs.Scores.TryGetValue((studentId, w.Id), out var percent) ? percent : (decimal?)null).OfType<decimal>().ToList();
            return percents.Count == 0 ? null : percents.Average();
        }
        decimal? termExam = Part(GradeComponent.TermExam), quizzes = Part(GradeComponent.Quiz), output = Part(GradeComponent.Output);
        if (termExam is null && quizzes is null && output is null) return null;

        var recorded = inputs.Attendance.Where(a => a.SchoolDays > 0 && a.DaysPresent.ContainsKey(studentId)).ToList();
        decimal? attendance = recorded.Count == 0 ? null
            : 100m * recorded.Sum(a => Math.Clamp(a.DaysPresent[studentId], 0, a.SchoolDays)) / recorded.Sum(a => a.SchoolDays);
        var scores = GradingPeriod.All.Select(period => inputs.Character.TryGetValue((studentId, period), out var score) ? score : (decimal?)null).OfType<decimal>().ToList();
        decimal? character = scores.Count == 0 ? null : scores.Average();

        var parts = new (decimal? Percent, int Weight)[]
        {
            (termExam, TermExamWeight), (quizzes, QuizWeight), (output, OutputWeight), (attendance, AttendanceWeight), (character, CharacterWeight),
        }.Where(p => p.Percent is not null).ToList();
        return Math.Round(parts.Sum(p => p.Percent!.Value * p.Weight) / parts.Sum(p => p.Weight), 1, MidpointRounding.AwayFromZero);
    }

    public static StudentGrades For(string studentId, GradeInputs inputs)
    {
        var midterm = ForPeriod(studentId, GradingPeriod.Midterm, inputs);
        var finals = ForPeriod(studentId, GradingPeriod.Finals, inputs);
        if (midterm.Grade is not { } m || finals.Grade is not { } f) return new(midterm, finals, new FinalGrade(null, null, null));
        var grade = FinalOf(m, f);
        var standing = StandingOf(grade);
        return new(midterm, finals, new FinalGrade(grade, standing.Equivalent, standing.Remarks));
    }

    /// <summary>
    /// One student's grade for Midterm or Finals. It stays blank, with every reason, until it is
    /// complete: nothing missing is ever counted as 0, and nothing missing is left out either,
    /// because the first fails a student over work not yet checked and the second raises the grade.
    /// </summary>
    public static PeriodGrade ForPeriod(string studentId, string period, GradeInputs inputs)
    {
        var reasons = new List<BlankReason>();

        // Work with no period could belong to this one; work of this period with no component has no part to count in.
        var unplacedWork = inputs.Work.Count(w => w.GradingPeriod is null || (w.GradingPeriod == period && w.Component is null));
        if (unplacedWork > 0) reasons.Add(new(UnplacedWork, Count: unplacedWork));
        var unplacedAttendance = UnplacedAttendanceCount(inputs);
        if (unplacedAttendance > 0) reasons.Add(new(UnplacedAttendance, Count: unplacedAttendance));

        // Each piece of work in a part counts the same, whatever its points.
        WorkPart Part(string component)
        {
            var percents = new List<decimal>();
            var missing = new List<long>();
            var excused = 0;
            foreach (var work in inputs.Work.Where(w => w.GradingPeriod == period && w.Component == component))
            {
                if (inputs.Excused.Contains((studentId, work.Id))) excused++;
                else if (inputs.Scores.TryGetValue((studentId, work.Id), out var percent)) percents.Add(percent);
                else missing.Add(work.Id);
            }
            if (missing.Count > 0) reasons.Add(new(MissingScores, component, missing.Count, missing));
            else if (percents.Count == 0) reasons.Add(new(NothingToCount, component));
            return new WorkPart(missing.Count == 0 && percents.Count > 0 ? RoundPart(percents.Average()) : null, percents.Count, missing.Count, excused);
        }
        var termExam = Part(GradeComponent.TermExam);
        var quizzes = Part(GradeComponent.Quiz);
        var output = Part(GradeComponent.Output);

        // A month split between Midterm and Finals has a record for each; only this period's count.
        var records = inputs.Attendance.Where(a => a.GradingPeriod == period && a.SchoolDays > 0).ToList();
        var schoolDays = records.Sum(a => a.SchoolDays);
        var notRecorded = records.Count(a => !a.DaysPresent.ContainsKey(studentId));
        AttendancePart attendance;
        if (records.Count == 0)
        {
            reasons.Add(new(NoAttendance));
            attendance = new(null, null, 0);
        }
        else if (notRecorded > 0)
        {
            reasons.Add(new(AttendanceMissing, Count: notRecorded));
            attendance = new(null, null, schoolDays);
        }
        else
        {
            var present = records.Sum(a => Math.Clamp(a.DaysPresent[studentId], 0, a.SchoolDays));
            attendance = new(RoundPart(100m * present / schoolDays), present, schoolDays);
        }

        decimal? character = inputs.Character.TryGetValue((studentId, period), out var score) ? score : null;
        if (character is null) reasons.Add(new(NoCharacter));

        if (reasons.Count > 0) return new(termExam, quizzes, output, attendance, character, null, null, null, reasons);
        var grade = GradeOf(termExam.Percent!.Value, quizzes.Percent!.Value, output.Percent!.Value, attendance.Percent!.Value, character!.Value);
        var standing = StandingOf(grade);
        return new(termExam, quizzes, output, attendance, character, grade, standing.Equivalent, standing.Remarks, []);
    }
}
