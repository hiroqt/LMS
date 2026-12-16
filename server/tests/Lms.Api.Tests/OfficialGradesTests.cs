using Lms.Api.Data;
using Lms.Api.Submissions;

namespace Lms.Api.Tests;

/// <summary>The school's official grade (D-109): every rule, worked out by hand, with no database.</summary>
public sealed class OfficialGradesTests
{
    private const string Lia = "STU-1";
    private const string Max = "STU-2";

    /// <summary>A class being put together for a test: work, scores, attendance and character.</summary>
    private sealed class Class
    {
        private readonly List<GradedWork> _work = [];
        private readonly Dictionary<(string, long), decimal> _scores = [];
        private readonly HashSet<(string, long)> _excused = [];
        private readonly List<AttendanceRecord> _attendance = [];
        private readonly Dictionary<(string, string), decimal> _character = [];

        public long Work(string? period, string? component)
        {
            _work.Add(new GradedWork(_work.Count + 1, period, component));
            return _work.Count;
        }

        /// <summary>A piece of work in a part, with Lia's score.</summary>
        public Class Scored(string period, string component, decimal percent, string student = Lia)
        {
            _scores[(student, Work(period, component))] = percent;
            return this;
        }

        public Class Score(long work, decimal percent, string student = Lia) { _scores[(student, work)] = percent; return this; }
        public Class Excuse(long work, string student = Lia) { _excused.Add((student, work)); return this; }

        public Class Attendance(string? period, int schoolDays, params (string Student, int Days)[] present)
        {
            _attendance.Add(new AttendanceRecord(period, schoolDays, present.ToDictionary(p => p.Student, p => p.Days)));
            return this;
        }

        public Class Character(string period, decimal score, string student = Lia) { _character[(student, period)] = score; return this; }

        public GradeInputs Inputs => new(_work, _scores, _excused, _attendance, _character);
    }

    /// <summary>The plan's worked example: Midterm 80, 90, 85, 95, 100 and Finals 70, 80, 78, 90, 100.</summary>
    private static Class WorkedExample() => new Class()
        .Scored(GradingPeriod.Midterm, GradeComponent.TermExam, 80)
        .Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 85).Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 95)
        .Scored(GradingPeriod.Midterm, GradeComponent.Output, 85)
        .Attendance(GradingPeriod.Midterm, 20, (Lia, 19))
        .Character(GradingPeriod.Midterm, 100)
        .Scored(GradingPeriod.Finals, GradeComponent.TermExam, 70)
        .Scored(GradingPeriod.Finals, GradeComponent.Quiz, 80)
        .Scored(GradingPeriod.Finals, GradeComponent.Output, 78)
        .Attendance(GradingPeriod.Finals, 20, (Lia, 18))
        .Character(GradingPeriod.Finals, 100);

    private static (string Code, string? Part, int? Count)[] Reasons(PeriodGrade grade) => grade.Reasons.Select(r => (r.Code, r.Part, r.Count)).ToArray();

    [Fact]
    public void The_worked_example_gives_86_78_and_82()
    {
        var grades = OfficialGrades.For(Lia, WorkedExample().Inputs);

        // 24 + 13.5 + 34 + 9.5 + 5 = 86.
        Assert.Equal((80m, 90m, 85m, 95m, 100m), (grades.Midterm.TermExam.Percent, grades.Midterm.Quizzes.Percent, grades.Midterm.Output.Percent, grades.Midterm.Attendance.Percent, grades.Midterm.Character));
        Assert.Equal((86, "2.00", "PASSED"), (grades.Midterm.Grade, grades.Midterm.Equivalent, grades.Midterm.Remarks));
        Assert.Empty(grades.Midterm.Reasons);
        // 21 + 12 + 31.2 + 9 + 5 = 78.2, so 78.
        Assert.Equal((78, "2.75", "PASSED"), (grades.Finals.Grade, grades.Finals.Equivalent, grades.Finals.Remarks));
        // (86 + 78) / 2 = 82.
        Assert.Equal(new FinalGrade(82, "2.25", "PASSED"), grades.FinalGrade);
    }

    [Fact]
    public void The_weights_are_the_schools_and_add_up_to_100()
    {
        var weights = OfficialGrades.Rules.Weights;
        Assert.Equal((30, 15, 40, 10, 5), (weights.TermExam, weights.Quizzes, weights.Output, weights.Attendance, weights.Character));
        Assert.Equal(100, weights.TermExam + weights.Quizzes + weights.Output + weights.Attendance + weights.Character);
        Assert.Equal((75, 70), (OfficialGrades.Rules.PassingGrade, OfficialGrades.Rules.ConditionalGrade));
        // Each part alone is worth its weight.
        Assert.Equal((30, 15, 40, 10, 5), (OfficialGrades.GradeOf(100, 0, 0, 0, 0), OfficialGrades.GradeOf(0, 100, 0, 0, 0), OfficialGrades.GradeOf(0, 0, 100, 0, 0), OfficialGrades.GradeOf(0, 0, 0, 100, 0), OfficialGrades.GradeOf(0, 0, 0, 0, 100)));
    }

    [Theory]
    [InlineData("69.4", 69, "5.00", "FAILED")]
    [InlineData("69.5", 70, "4.00", "CONDITIONAL")]
    [InlineData("74.4", 74, "4.00", "CONDITIONAL")]
    [InlineData("74.5", 75, "3.00", "PASSED")] // plain Math.Round gives 74
    [InlineData("75", 75, "3.00", "PASSED")]
    [InlineData("75.5", 76, "2.75", "PASSED")]
    [InlineData("97.4", 97, "1.25", "PASSED")]
    [InlineData("97.5", 98, "1.00", "PASSED")]
    [InlineData("100", 100, "1.00", "PASSED")]
    [InlineData("0", 0, "5.00", "FAILED")]
    public void A_grade_is_rounded_to_a_whole_number_with_half_going_up(string exact, int grade, string equivalent, string remarks)
    {
        var value = decimal.Parse(exact, System.Globalization.CultureInfo.InvariantCulture);
        Assert.Equal(grade, OfficialGrades.Round(value));
        // The same through the weights: every part at the same percent gives that percent.
        Assert.Equal(grade, OfficialGrades.GradeOf(value, value, value, value, value));
        var standing = OfficialGrades.StandingOf(grade);
        Assert.Equal((equivalent, remarks), (standing.Equivalent, standing.Remarks));
    }

    [Theory]
    [InlineData(74, 75, 75, "PASSED")] // 74.5: rounding each period first is what makes this a pass (question 3)
    [InlineData(74, 74, 74, "CONDITIONAL")]
    [InlineData(69, 70, 70, "CONDITIONAL")]
    [InlineData(60, 79, 70, "CONDITIONAL")]
    [InlineData(100, 95, 98, "PASSED")]
    [InlineData(68, 70, 69, "FAILED")]
    public void The_final_grade_is_the_average_of_the_two_rounded_grades_rounded_again(int midterm, int finals, int final, string remarks)
    {
        Assert.Equal(final, OfficialGrades.FinalOf(midterm, finals));
        Assert.Equal(remarks, OfficialGrades.StandingOf(final).Remarks);
    }

    /// <summary>ISMS's server side (GradesArchive.aspx.vb, GetEquivalent and the remarks beside it).</summary>
    private static (string Equivalent, string Remarks) IsmsServer(decimal grade) => (
        grade >= 98 ? "1.00" : grade >= 95 ? "1.25" : grade >= 92 ? "1.50" : grade >= 88 ? "1.75" : grade >= 85 ? "2.00"
            : grade >= 82 ? "2.25" : grade >= 79 ? "2.50" : grade >= 76 ? "2.75" : grade >= 75 ? "3.00" : grade >= 70 ? "4.00" : "5.00",
        grade >= 75 ? "PASSED" : grade >= 70 ? "CONDITIONAL" : "FAILED");

    /// <summary>ISMS's Grades page (Grades.aspx, getEquivalent and getRemarksByGrade): ranges, with nothing between two rows.</summary>
    private static (string Equivalent, string Remarks) IsmsPage(decimal g) => (
        g >= 98 && g <= 100 ? "1.00" : g >= 95 && g <= 97 ? "1.25" : g >= 92 && g <= 94 ? "1.50" : g >= 88 && g <= 91 ? "1.75"
            : g >= 85 && g <= 87 ? "2.00" : g >= 82 && g <= 84 ? "2.25" : g >= 79 && g <= 81 ? "2.50" : g >= 76 && g <= 78 ? "2.75"
            : g == 75 ? "3.00" : g >= 70 && g <= 74 ? "4.00" : g < 70 ? "5.00" : "",
        g >= 75 ? "PASSED" : g >= 70 ? "CONDITIONAL" : "FAILED");

    [Fact]
    public void Every_whole_grade_gets_the_equivalent_and_remarks_isms_gives_it()
    {
        for (var grade = 0; grade <= 100; grade++)
        {
            var standing = OfficialGrades.StandingOf(grade);
            Assert.Equal(IsmsServer(grade), (standing.Equivalent, standing.Remarks));
            Assert.Equal(IsmsPage(grade), (standing.Equivalent, standing.Remarks));
        }
        // The table sent to the client covers 0 to 100 once each, with no gap.
        var rows = OfficialGrades.Equivalents;
        Assert.Equal(Enumerable.Range(0, 101), rows.Reverse().SelectMany(r => Enumerable.Range(r.From, r.To - r.From + 1)));
    }

    [Fact]
    public void Each_piece_of_work_in_a_part_counts_the_same_whatever_its_points()
    {
        // 10 of 10 and 25 of 50: (100 + 50) / 2 = 75, not 35 of 60.
        var inputs = WorkedExample().Scored(GradingPeriod.Finals, GradeComponent.TermExam, 100).Inputs;
        var finals = OfficialGrades.ForPeriod(Lia, GradingPeriod.Finals, inputs);
        Assert.Equal(new WorkPart(85m, 2, 0, 0), finals.TermExam); // (70 + 100) / 2
        // 25.5 + 12 + 31.2 + 9 + 5 = 82.7.
        Assert.Equal(83, finals.Grade);
    }

    [Fact]
    public void A_part_is_kept_to_two_decimals_and_the_grade_comes_from_what_is_shown()
    {
        // Three quizzes at 100, 100 and 0 are 66.67; 2 of 3 days is 66.67.
        var c = new Class()
            .Scored(GradingPeriod.Midterm, GradeComponent.TermExam, 75)
            .Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 100).Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 100).Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 0)
            .Scored(GradingPeriod.Midterm, GradeComponent.Output, 75)
            .Attendance(GradingPeriod.Midterm, 3, (Lia, 2))
            .Character(GradingPeriod.Midterm, 88.25m);
        var midterm = OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, c.Inputs);
        Assert.Equal((66.67m, 66.67m, 88.25m), (midterm.Quizzes.Percent, midterm.Attendance.Percent, midterm.Character));
        // 22.5 + 10.0005 + 30 + 6.667 + 4.4125 = 73.58.
        Assert.Equal((74, "4.00", "CONDITIONAL"), (midterm.Grade, midterm.Equivalent, midterm.Remarks));
    }

    [Theory]
    [InlineData(GradeComponent.TermExam)]
    [InlineData(GradeComponent.Quiz)]
    [InlineData(GradeComponent.Output)]
    public void A_part_with_no_work_leaves_the_grade_blank(string component)
    {
        var c = new Class().Attendance(GradingPeriod.Midterm, 20, (Lia, 20)).Character(GradingPeriod.Midterm, 90);
        foreach (var other in GradeComponent.All.Where(x => x != component)) c.Scored(GradingPeriod.Midterm, other, 90);
        // Work of the same part in the other period does not fill it.
        c.Scored(GradingPeriod.Finals, component, 90);

        var midterm = OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, c.Inputs);
        Assert.Equal((null, null, null), (midterm.Grade, midterm.Equivalent, midterm.Remarks));
        Assert.Equal([(OfficialGrades.NothingToCount, component, null)], Reasons(midterm));
    }

    [Fact]
    public void Missing_attendance_or_character_leaves_the_grade_blank()
    {
        var full = WorkedExample();
        Assert.Equal(86, OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, full.Inputs).Grade);

        // Max has every score but no attendance entry and no character score.
        foreach (var work in full.Inputs.Work) full.Score(work.Id, 90, Max);
        var max = OfficialGrades.For(Max, full.Inputs);
        Assert.Null(max.Midterm.Grade);
        Assert.Equal([(OfficialGrades.AttendanceMissing, null, 1), (OfficialGrades.NoCharacter, null, null)], Reasons(max.Midterm));
        Assert.Equal(new AttendancePart(null, null, 20), max.Midterm.Attendance);
        Assert.Equal(new FinalGrade(null, null, null), max.FinalGrade);

        // A period with no attendance record at all.
        var none = new Class().Scored(GradingPeriod.Midterm, GradeComponent.TermExam, 90).Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 90)
            .Scored(GradingPeriod.Midterm, GradeComponent.Output, 90).Character(GradingPeriod.Midterm, 90);
        Assert.Equal([(OfficialGrades.NoAttendance, null, null)], Reasons(OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, none.Inputs)));
        // Days present in only one of the period's two records: not counted as 0 for the other.
        none.Attendance(GradingPeriod.Midterm, 20, (Lia, 20)).Attendance(GradingPeriod.Midterm, 10, (Max, 10));
        Assert.Equal([(OfficialGrades.AttendanceMissing, null, 1)], Reasons(OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, none.Inputs)));
    }

    [Fact]
    public void Work_without_a_score_is_never_counted_as_0_and_never_left_out()
    {
        var c = WorkedExample();
        var quiz = c.Work(GradingPeriod.Midterm, GradeComponent.Quiz);
        var output = c.Work(GradingPeriod.Midterm, GradeComponent.Output);
        c.Work(GradingPeriod.Midterm, GradeComponent.Output);

        var grades = OfficialGrades.For(Lia, c.Inputs);
        Assert.Null(grades.Midterm.Grade);
        Assert.Equal([(OfficialGrades.MissingScores, GradeComponent.Quiz, 1), (OfficialGrades.MissingScores, GradeComponent.Output, 2)], Reasons(grades.Midterm));
        // The part itself is blank too: an average of what is scored so far would read as the part's grade.
        Assert.Equal((new WorkPart(null, 2, 1, 0), new WorkPart(null, 1, 2, 0)), (grades.Midterm.Quizzes, grades.Midterm.Output));
        Assert.Equal(80m, grades.Midterm.TermExam.Percent);
        // Finals is complete on its own, but there is no Final Grade without Midterm.
        Assert.Equal(78, grades.Finals.Grade);
        Assert.Equal(new FinalGrade(null, null, null), grades.FinalGrade);

        // The instructor decides: a 0 for one, and the scores for the others.
        c.Score(quiz, 0).Score(output, 85).Score(output + 1, 85);
        var decided = OfficialGrades.For(Lia, c.Inputs);
        // Quizzes (85 + 95 + 0) / 3 = 60: 24 + 9 + 34 + 9.5 + 5 = 81.5.
        Assert.Equal((60m, 82), (decided.Midterm.Quizzes.Percent, decided.Midterm.Grade));
        Assert.Equal(80, decided.FinalGrade.Grade);
    }

    [Fact]
    public void Excused_work_is_left_out_and_a_part_with_only_excused_work_has_nothing_to_count()
    {
        var c = WorkedExample();
        var quiz = c.Work(GradingPeriod.Midterm, GradeComponent.Quiz);
        c.Score(quiz, 0, Max).Excuse(quiz);

        // Lia is excused from the third quiz: her two others still average 90, and the grade is the example's.
        var lia = OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, c.Inputs);
        Assert.Equal((new WorkPart(90m, 2, 0, 1), 86), (lia.Quizzes, lia.Grade));

        // Excused from the only term exam: nothing to count, so no grade (question 5).
        c.Excuse(1);
        var excused = OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, c.Inputs);
        Assert.Equal(new WorkPart(null, 0, 0, 1), excused.TermExam);
        Assert.Equal([(OfficialGrades.NothingToCount, GradeComponent.TermExam, null)], Reasons(excused));
    }

    [Fact]
    public void A_month_split_between_two_periods_counts_each_record_in_its_own()
    {
        // October: 15 school days for Midterm and 5 for Finals. Lia missed 3 days, all before the Midterm exam.
        var c = WorkedExample()
            .Attendance(GradingPeriod.Midterm, 15, (Lia, 12))
            .Attendance(GradingPeriod.Finals, 5, (Lia, 5));
        var grades = OfficialGrades.For(Lia, c.Inputs);
        // Midterm: 19 + 12 of 35 days. Finals: 18 + 5 of 25 days.
        Assert.Equal(new AttendancePart(88.57m, 31, 35), grades.Midterm.Attendance);
        Assert.Equal(new AttendancePart(92m, 23, 25), grades.Finals.Attendance);
        // 24 + 13.5 + 34 + 8.857 + 5 = 85.36; 21 + 12 + 31.2 + 9.2 + 5 = 78.4.
        Assert.Equal((85, 78, 82), (grades.Midterm.Grade, grades.Finals.Grade, grades.FinalGrade.Grade));
    }

    [Fact]
    public void Work_or_attendance_that_cannot_be_placed_holds_back_the_grades_it_could_change()
    {
        // Work of Midterm with no component holds back Midterm only.
        var c = WorkedExample();
        c.Score(c.Work(GradingPeriod.Midterm, null), 100);
        var grades = OfficialGrades.For(Lia, c.Inputs);
        Assert.Equal([(OfficialGrades.UnplacedWork, null, 1)], Reasons(grades.Midterm));
        Assert.Equal((null, 78), (grades.Midterm.Grade, grades.Finals.Grade));
        Assert.Equal(1, OfficialGrades.UnplacedWorkCount(c.Inputs));

        // Work with no period could belong to either, so both wait.
        c = WorkedExample();
        c.Work(null, GradeComponent.Quiz);
        grades = OfficialGrades.For(Lia, c.Inputs);
        Assert.Equal([(OfficialGrades.UnplacedWork, null, 1)], Reasons(grades.Midterm));
        Assert.Equal([(OfficialGrades.UnplacedWork, null, 1)], Reasons(grades.Finals));

        // So does an attendance record with no period.
        c = WorkedExample().Attendance(null, 10, (Lia, 10));
        grades = OfficialGrades.For(Lia, c.Inputs);
        Assert.Equal([(OfficialGrades.UnplacedAttendance, null, 1)], Reasons(grades.Midterm));
        Assert.Equal([(OfficialGrades.UnplacedAttendance, null, 1)], Reasons(grades.Finals));
        Assert.Equal(1, OfficialGrades.UnplacedAttendanceCount(c.Inputs));
        Assert.Equal(new FinalGrade(null, null, null), grades.FinalGrade);
    }

    [Fact]
    public void Every_reason_is_listed_at_once_in_the_order_of_the_parts()
    {
        var c = new Class();
        c.Work(GradingPeriod.Midterm, GradeComponent.Output);
        var midterm = OfficialGrades.ForPeriod(Lia, GradingPeriod.Midterm, c.Inputs);
        Assert.Equal(
        [
            (OfficialGrades.NothingToCount, GradeComponent.TermExam, null),
            (OfficialGrades.NothingToCount, GradeComponent.Quiz, null),
            (OfficialGrades.MissingScores, GradeComponent.Output, 1),
            (OfficialGrades.NoAttendance, null, null),
            (OfficialGrades.NoCharacter, null, null),
        ], Reasons(midterm));
    }

    [Fact]
    public void A_missing_score_names_its_work_so_a_page_can_link_to_it()
    {
        var c = WorkedExample();
        var lab = c.Work(GradingPeriod.Finals, GradeComponent.Output);
        var essay = c.Work(GradingPeriod.Finals, GradeComponent.Output);
        c.Excuse(c.Work(GradingPeriod.Finals, GradeComponent.Output));
        var reason = Assert.Single(OfficialGrades.ForPeriod(Lia, GradingPeriod.Finals, c.Inputs).Reasons);
        Assert.Equal((OfficialGrades.MissingScores, GradeComponent.Output, 2), (reason.Code, reason.Part, reason.Count));
        Assert.Equal([lab, essay], reason.Work);
    }

    // ------------------------------------------------- standing so far (class reports)

    [Fact]
    public void The_standing_so_far_is_the_weights_over_the_parts_that_have_something()
    {
        // Every part, both periods together: exams 75, quizzes (85 + 95 + 80) / 3, output 81.5, 37 of 40 days, character 100.
        // (75 × 30 + 86.67 × 15 + 81.5 × 40 + 92.5 × 10 + 100 × 5) / 100 = 82.35.
        Assert.Equal(82.4m, OfficialGrades.StandingSoFar(Lia, WorkedExample().Inputs));

        // A quiz and attendance only: (80 × 15 + 90 × 10) / 25 = 84.
        var early = new Class().Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 80).Attendance(GradingPeriod.Midterm, 10, (Lia, 9));
        Assert.Equal(84m, OfficialGrades.StandingSoFar(Lia, early.Inputs));
        // One part alone is its own average, whatever its weight.
        Assert.Equal(72.5m, OfficialGrades.StandingSoFar(Lia, new Class().Scored(GradingPeriod.Midterm, GradeComponent.Output, 70).Scored(GradingPeriod.Finals, GradeComponent.Output, 75).Inputs));
    }

    [Fact]
    public void There_is_no_standing_until_a_quiz_an_exam_or_an_output_has_a_score()
    {
        var c = new Class().Attendance(GradingPeriod.Midterm, 10, (Lia, 10)).Character(GradingPeriod.Midterm, 100);
        c.Work(GradingPeriod.Midterm, GradeComponent.Quiz);
        Assert.Null(OfficialGrades.StandingSoFar(Lia, c.Inputs));
        Assert.Null(OfficialGrades.StandingSoFar(Max, WorkedExample().Inputs));
    }

    [Fact]
    public void The_standing_leaves_out_work_with_no_score_excused_work_and_work_with_no_component()
    {
        var c = new Class().Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 80);
        c.Work(GradingPeriod.Midterm, GradeComponent.Quiz);                            // no score yet: not a 0
        c.Excuse(c.Work(GradingPeriod.Midterm, GradeComponent.Quiz)).Score(3, 0);      // excused, whatever was recorded
        c.Score(c.Work(GradingPeriod.Midterm, null), 10);                              // no component: no weight to give it
        Assert.Equal(80m, OfficialGrades.StandingSoFar(Lia, c.Inputs));

        // Work with a component counts before it has a grading period, and so does attendance.
        c.Score(c.Work(null, GradeComponent.Quiz), 60).Attendance(null, 20, (Lia, 30));
        // Quizzes (80 + 60) / 2 = 70; days present are capped at the school days: (70 × 15 + 100 × 10) / 25 = 82.
        Assert.Equal(82m, OfficialGrades.StandingSoFar(Lia, c.Inputs));
        // A 0 that was given is a score.
        Assert.Equal(0m, OfficialGrades.StandingSoFar(Lia, new Class().Scored(GradingPeriod.Finals, GradeComponent.TermExam, 0).Inputs));
    }

    [Fact]
    public void The_standing_counts_only_the_attendance_and_character_that_were_recorded()
    {
        // Lia is in one of two attendance records, and has a character score for one period.
        var c = new Class().Scored(GradingPeriod.Midterm, GradeComponent.TermExam, 60)
            .Attendance(GradingPeriod.Midterm, 20, (Lia, 15)).Attendance(GradingPeriod.Finals, 20, (Max, 20))
            .Character(GradingPeriod.Midterm, 90);
        // (60 × 30 + 75 × 10 + 90 × 5) / 45 = 66.67.
        Assert.Equal(66.7m, OfficialGrades.StandingSoFar(Lia, c.Inputs));
        // Two character scores are averaged: (60 × 30 + 75 × 10 + 85 × 5) / 45 = 66.11.
        Assert.Equal(66.1m, OfficialGrades.StandingSoFar(Lia, c.Character(GradingPeriod.Finals, 80).Inputs));
        // A half rounds up: 74.25 is 74.3.
        Assert.Equal(74.3m, OfficialGrades.StandingSoFar(Lia, new Class().Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 74).Scored(GradingPeriod.Midterm, GradeComponent.Quiz, 74.5m).Inputs));
    }
}
