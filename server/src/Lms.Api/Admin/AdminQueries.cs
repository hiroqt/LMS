using System.Globalization;
using System.Text;
using Lms.Api.Data;
using Lms.Api.Identity;
using Lms.Api.Submissions;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Admin;

/// <summary>
/// The counting behind the admin workspace. Every figure is read from the LMS database as it is
/// now; days are calendar days in the school's time zone (<see cref="LatePenalty.Zone"/>).
/// </summary>
internal static class AdminQueries
{
    public static DateOnly LocalDate(DateTime utc) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), LatePenalty.Zone));

    /// <summary>The UTC instant a school day starts.</summary>
    public static DateTime StartOfDayUtc(DateOnly day) =>
        TimeZoneInfo.ConvertTimeToUtc(day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified), LatePenalty.Zone);

    public static string LocalTime(DateTime? utc) => utc is { } value
        ? TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(value, DateTimeKind.Utc), LatePenalty.Zone).ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)
        : "";

    public static string ClassName(string? code, string name) => string.IsNullOrWhiteSpace(code) ? name : $"{code} {name}";

    // Not a backslash: MySQL also reads that as an escape inside the SQL text itself.
    public const string LikeEscape = "!";

    /// <summary>
    /// "%text%" for LIKE, with the person's own %, _ and ! matched as typed. LIKE ignores letter
    /// case on MySQL and SQLite alike, so a search behaves the same everywhere.
    /// </summary>
    public static string LikePattern(string search) =>
        "%" + search.Trim().Replace("!", "!!").Replace("%", "!%").Replace("_", "!_") + "%";

    private static decimal? Percent(int part, int whole) => whole <= 0 ? null : Math.Round((decimal)part * 100 / whole, 1);

    // ---------------------------------------------------------------- Activity

    public static async Task<AdminActivity> ActivityAsync(LmsDbContext db, int days, DateTime nowUtc, CancellationToken ct)
    {
        var today = LocalDate(nowUtc);
        var first = today.AddDays(-(days - 1));
        var since = StartOfDayUtc(first);
        // The end of today: a record stamped later than "now" (a clock set back, a seeded practice school)
        // belongs to no day of the period, so it is in neither the day counts nor the class counts.
        var until = StartOfDayUtc(today.AddDays(1));

        var materials = await db.Materials.AsNoTracking().Where(m => m.CreatedAt >= since && m.CreatedAt < until).Select(m => new { m.ClassId, At = m.CreatedAt }).ToListAsync(ct);
        var coursework = await db.Coursework.AsNoTracking().Where(c => c.CreatedAt >= since && c.CreatedAt < until).Select(c => new { c.ClassId, At = c.CreatedAt }).ToListAsync(ct);
        var announcements = await db.Announcements.AsNoTracking().Where(a => a.PublishedAt >= since && a.PublishedAt < until).Select(a => new { a.ClassId, At = a.PublishedAt }).ToListAsync(ct);
        var submissions = await (
            from s in db.Submissions.AsNoTracking()
            join c in db.Coursework.AsNoTracking() on s.CourseworkId equals c.Id
            where s.SubmittedAt != null && s.SubmittedAt >= since && s.SubmittedAt < until && s.Status != SubmissionStatus.InProgress && s.Status != SubmissionStatus.Withdrawn
            select new { c.ClassId, s.StudentId, At = s.SubmittedAt }).ToListAsync(ct);
        var comments = await db.Comments.AsNoTracking().Where(c => c.AuthorRole == CurrentUser.Student && c.CreatedAt >= since && c.CreatedAt < until).Select(c => c.CreatedAt).ToListAsync(ct);
        var audit = await db.AuditLog.AsNoTracking().Where(a => a.CreatedAt >= since && a.CreatedAt < until).Select(a => new { a.Category, At = a.CreatedAt }).ToListAsync(ct);

        var series = Enumerable.Range(0, days).Select(offset =>
        {
            var day = first.AddDays(offset);
            var handedIn = submissions.Where(s => LocalDate(s.At!.Value) == day).ToList();
            return new AdminDay(
                day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                materials.Count(m => LocalDate(m.At) == day),
                coursework.Count(c => LocalDate(c.At) == day),
                announcements.Count(a => LocalDate(a.At) == day),
                handedIn.Count,
                handedIn.Select(s => s.StudentId).Distinct(StringComparer.Ordinal).Count(),
                comments.Count(c => LocalDate(c) == day),
                audit.Count(a => a.Category == AuditCategories.Auth && LocalDate(a.At) == day),
                audit.Count(a => a.Category != AuditCategories.Auth && LocalDate(a.At) == day));
        }).ToList();

        // The busiest classes of the period: new content plus work handed in.
        var content = materials.Select(m => m.ClassId).Concat(coursework.Select(c => c.ClassId)).Concat(announcements.Select(a => a.ClassId))
            .GroupBy(id => id, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        var handed = submissions.GroupBy(s => s.ClassId, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        var busiest = content.Keys.Union(handed.Keys, StringComparer.Ordinal)
            .Select(id => new { Id = id, Content = content.GetValueOrDefault(id), Handed = handed.GetValueOrDefault(id) })
            .OrderByDescending(x => x.Content + x.Handed).ThenBy(x => x.Id, StringComparer.Ordinal)
            .Take(8).ToList();
        var busiestIds = busiest.Select(x => x.Id).ToList();
        var rooms = await db.IsmsClasses.AsNoTracking().Where(c => busiestIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        var classes = busiest.Where(x => rooms.ContainsKey(x.Id)).Select(x =>
        {
            var room = rooms[x.Id];
            return new AdminClassActivity(room.Id, ClassName(room.SubjectCode, room.SubjectName), room.SectionName, room.InstructorName, x.Content, x.Handed);
        }).ToList();

        var recent = await db.AuditLog.AsNoTracking().OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Take(8).ToListAsync(ct);
        return new AdminActivity(days, series, classes, await AuditRowsAsync(db, recent, ct));
    }

    // ---------------------------------------------------------------- Learning analytics

    /// <param name="take">How many classes to list (the ones with the lowest hand-in rate first); null for all, by name.</param>
    public static async Task<AdminAnalytics> AnalyticsAsync(LmsDbContext db, DateTime nowUtc, int? take, CancellationToken ct)
    {
        var classes = await db.IsmsClasses.AsNoTracking().Where(c => c.IsActive)
            .Select(c => new { c.Id, c.SubjectCode, c.SubjectName, c.SectionName, c.InstructorName }).ToListAsync(ct);
        var roster = (await (
                from s in db.IsmsClassStudents.AsNoTracking()
                join c in db.IsmsClasses.AsNoTracking() on s.ClassId equals c.Id
                where s.IsActive && c.IsActive
                select new { s.ClassId, s.StudentId }).ToListAsync(ct))
            .GroupBy(s => s.ClassId, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Select(s => s.StudentId).Distinct(StringComparer.Ordinal).ToList(), StringComparer.Ordinal);

        // Work students can see, in classes ISMS still offers.
        var scope = db.Coursework.AsNoTracking().Where(c =>
            (c.Status == CourseworkStatus.Published || c.Status == CourseworkStatus.Closed)
            && (c.AvailableFrom == null || c.AvailableFrom <= nowUtc)
            && db.IsmsClasses.Any(k => k.Id == c.ClassId && k.IsActive));
        var coursework = await scope.Select(c => new { c.Id, c.ClassId, c.Type, c.DueAt }).ToListAsync(ct);
        var attempts = (await (
                from s in db.Submissions.AsNoTracking()
                join c in scope on s.CourseworkId equals c.Id
                select new { s.CourseworkId, s.StudentId, s.AttemptNumber, s.Status, s.SubmittedAt, HasGrade = db.Grades.Any(g => g.SubmissionId == s.Id) }).ToListAsync(ct))
            .ToLookup(s => (s.CourseworkId, s.StudentId));
        var excused = (await (
                from e in db.CourseworkExceptions.AsNoTracking()
                join c in scope on e.CourseworkId equals c.Id
                where e.Excused
                select new { e.CourseworkId, e.StudentId }).ToListAsync(ct))
            .Select(e => (e.CourseworkId, e.StudentId)).ToHashSet();
        var scores = await GradebookEndpoints.CountedScoresAsync(db, scope, forStudent: false, ct);
        var classOfWork = coursework.ToDictionary(c => c.Id, c => c.ClassId);
        var scoresByClass = scores.Where(s => classOfWork.ContainsKey(s.CourseworkId))
            .GroupBy(s => classOfWork[s.CourseworkId], StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Select(s => s.Percent).ToList(), StringComparer.Ordinal);

        var withDue = 0;
        var onTime = 0;
        var graded = 0;
        var rows = classes.Select(room =>
        {
            var students = roster.GetValueOrDefault(room.Id) ?? [];
            var work = coursework.Where(c => c.ClassId == room.Id).ToList();
            int expected = 0, handedIn = 0, awaiting = 0;
            foreach (var item in work)
            {
                foreach (var student in students)
                {
                    if (excused.Contains((item.Id, student))) continue;
                    expected++;
                    // The gradebook's rules (GradingRules): drafts and versions taken back are not handed in.
                    var visible = attempts[(item.Id, student)].Where(a => GradingRules.IsHandedIn(a.Status)).ToList();
                    var turnedIn = visible.Where(a => a.SubmittedAt is not null).ToList();
                    var isGraded = item.Type == CourseworkType.Assignment
                        ? visible.MaxBy(a => a.AttemptNumber) is { } latest && GradingRules.IsGraded(latest.Status) && latest.HasGrade
                        : visible.Any(a => GradingRules.IsGraded(a.Status) && a.HasGrade);
                    if (isGraded) graded++;
                    if (turnedIn.Count == 0) continue;
                    handedIn++;
                    if (!isGraded) awaiting++;
                    if (item.DueAt is { } due)
                    {
                        withDue++;
                        if (turnedIn.Min(a => a.SubmittedAt!.Value) <= due) onTime++;
                    }
                }
            }
            var mine = scoresByClass.GetValueOrDefault(room.Id);
            return new AdminClassAnalytics(
                room.Id, ClassName(room.SubjectCode, room.SubjectName), room.SectionName, room.InstructorName,
                students.Count, work.Count, expected, handedIn, Percent(handedIn, expected),
                mine is { Count: > 0 } ? Math.Round(mine.Average(), 1) : null, awaiting);
        }).ToList();

        var totalExpected = rows.Sum(r => r.Expected);
        var totalHandedIn = rows.Sum(r => r.HandedIn);
        var listed = take is { } limit
            ? rows.Where(r => r.Coursework > 0).OrderBy(r => r.SubmissionRate ?? 101).ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase).Take(limit).ToList()
            : rows.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.Section, StringComparer.OrdinalIgnoreCase).ToList();
        return new AdminAnalytics(
            rows.Count, rows.Count(r => r.Coursework > 0), coursework.Count,
            totalExpected, totalHandedIn, Percent(totalHandedIn, totalExpected), Percent(onTime, withDue),
            scores.Count > 0 ? Math.Round(scores.Average(s => s.Percent), 1) : null,
            graded, rows.Sum(r => r.AwaitingGrading), listed);
    }

    // ---------------------------------------------------------------- Classes

    public static IQueryable<IsmsClass> Courses(LmsDbContext db, string? search, string? status)
    {
        var query = db.IsmsClasses.AsNoTracking();
        if (status == "active") query = query.Where(c => c.IsActive);
        else if (status == "inactive") query = query.Where(c => !c.IsActive);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var like = LikePattern(search);
            query = query.Where(c => EF.Functions.Like(c.SubjectName, like, LikeEscape) || (c.SubjectCode != null && EF.Functions.Like(c.SubjectCode, like, LikeEscape))
                || (c.SectionName != null && EF.Functions.Like(c.SectionName, like, LikeEscape)) || EF.Functions.Like(c.InstructorName, like, LikeEscape));
        }
        return query;
    }

    /// <summary>The classes with what the LMS holds for each.</summary>
    public static async Task<List<AdminCourse>> CourseRowsAsync(LmsDbContext db, IReadOnlyList<IsmsClass> rooms, CancellationToken ct)
    {
        var ids = rooms.Select(r => r.Id).ToList();
        var students = await db.IsmsClassStudents.AsNoTracking().Where(s => ids.Contains(s.ClassId) && s.IsActive)
            .GroupBy(s => s.ClassId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var modules = await db.Modules.AsNoTracking().Where(m => ids.Contains(m.ClassId))
            .GroupBy(m => m.ClassId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var materials = await db.Materials.AsNoTracking().Where(m => ids.Contains(m.ClassId) && m.Status == ContentStatus.Active)
            .GroupBy(m => m.ClassId).Select(g => new { g.Key, Count = g.Count(), Last = g.Max(m => m.CreatedAt) }).ToDictionaryAsync(g => g.Key, ct);
        var coursework = await db.Coursework.AsNoTracking().Where(c => ids.Contains(c.ClassId) && c.Status != CourseworkStatus.Archived)
            .GroupBy(c => c.ClassId).Select(g => new { g.Key, Count = g.Count(), Last = g.Max(c => c.CreatedAt) }).ToDictionaryAsync(g => g.Key, ct);
        var announcements = await db.Announcements.AsNoTracking().Where(a => ids.Contains(a.ClassId))
            .GroupBy(a => a.ClassId).Select(g => new { g.Key, Last = g.Max(a => a.PublishedAt) }).ToDictionaryAsync(g => g.Key, ct);

        return rooms.Select(room =>
        {
            var times = new List<DateTime>();
            if (materials.TryGetValue(room.Id, out var m)) times.Add(m.Last);
            if (coursework.TryGetValue(room.Id, out var c)) times.Add(c.Last);
            if (announcements.TryGetValue(room.Id, out var a)) times.Add(a.Last);
            return new AdminCourse(
                room.Id, room.SubjectCode, room.SubjectName, room.SectionName, room.InstructorId, room.InstructorName, room.TermName, room.IsActive,
                students.GetValueOrDefault(room.Id), modules.GetValueOrDefault(room.Id), m?.Count ?? 0, c?.Count ?? 0,
                times.Count > 0 ? DateTime.SpecifyKind(times.Max(), DateTimeKind.Utc) : null, room.SyncedAt);
        }).ToList();
    }

    // ---------------------------------------------------------------- Audit

    public static IQueryable<AuditLogEntry> Audit(LmsDbContext db, string? category, string? role, string? search, DateOnly? from, DateOnly? to)
    {
        var query = db.AuditLog.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(category)) query = query.Where(a => a.Category == category);
        if (!string.IsNullOrWhiteSpace(role)) query = query.Where(a => a.ActorRole == role);
        if (from is { } first)
        {
            var start = StartOfDayUtc(first);
            query = query.Where(a => a.CreatedAt >= start);
        }
        if (to is { } last)
        {
            var end = StartOfDayUtc(last.AddDays(1));
            query = query.Where(a => a.CreatedAt < end);
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var like = LikePattern(search);
            query = query.Where(a => EF.Functions.Like(a.Summary, like, LikeEscape) || EF.Functions.Like(a.Target, like, LikeEscape)
                || EF.Functions.Like(a.Action, like, LikeEscape) || EF.Functions.Like(a.ActorId, like, LikeEscape));
        }
        return query;
    }

    /// <summary>Audit rows with each actor's name, where the LMS knows it (a sign-in, a class, a class list).</summary>
    public static async Task<List<AdminAuditRow>> AuditRowsAsync(LmsDbContext db, IReadOnlyList<AuditLogEntry> entries, CancellationToken ct)
    {
        var ids = entries.Select(e => e.ActorId).Distinct(StringComparer.Ordinal).ToList();
        var names = new Dictionary<(string Role, string Id), string>();
        foreach (var a in await db.UserActivity.AsNoTracking().Where(a => ids.Contains(a.UserId) && a.Name != null).Select(a => new { a.Role, a.UserId, a.Name }).ToListAsync(ct))
            names.TryAdd((a.Role, a.UserId), a.Name!);
        foreach (var c in await db.IsmsClasses.AsNoTracking().Where(c => ids.Contains(c.InstructorId)).Select(c => new { c.InstructorId, c.InstructorName }).Distinct().ToListAsync(ct))
            if (!string.IsNullOrWhiteSpace(c.InstructorName)) names.TryAdd((CurrentUser.Instructor, c.InstructorId), c.InstructorName);
        foreach (var s in await db.IsmsClassStudents.AsNoTracking().Where(s => ids.Contains(s.StudentId)).Select(s => new { s.StudentId, s.FirstName, s.LastName }).Distinct().ToListAsync(ct))
            if ($"{s.FirstName} {s.LastName}".Trim() is { Length: > 0 } name) names.TryAdd((CurrentUser.Student, s.StudentId), name);

        return entries.Select(e => new AdminAuditRow(
            e.Id, DateTime.SpecifyKind(e.CreatedAt, DateTimeKind.Utc), e.ActorId, names.GetValueOrDefault((e.ActorRole, e.ActorId)) ?? e.ActorId,
            e.ActorRole, e.Category, e.Action, e.Target, e.TargetId, e.Summary)).ToList();
    }

    // ---------------------------------------------------------------- CSV

    /// <summary>UTF-8 with a byte-order mark, so spreadsheet programs read accented names correctly.</summary>
    public static byte[] Csv(IEnumerable<string> header, IEnumerable<IEnumerable<object?>> rows)
    {
        var csv = new StringBuilder();
        csv.Append(string.Join(",", header.Select(Cell))).Append("\r\n");
        foreach (var row in rows) csv.Append(string.Join(",", row.Select(Cell))).Append("\r\n");
        return [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(csv.ToString())];
    }

    private static string Cell(object? value)
    {
        var text = value switch
        {
            null => "",
            IFormattable number => number.ToString(null, CultureInfo.InvariantCulture),
            _ => value.ToString() ?? "",
        };
        // A cell that starts like a formula is stored as text, so opening the file runs nothing.
        if (value is string && text.Length > 0 && text[0] is '=' or '+' or '-' or '@' or '\t' or '\r') text = "'" + text;
        return text.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? "\"" + text.Replace("\"", "\"\"") + "\"" : text;
    }
}

/// <summary>The categories of <see cref="AuditLogEntry"/> the admin workspace itself writes.</summary>
public static class AuditCategories
{
    public const string Auth = "auth";
    public const string System = "system";
    public const string Reports = "reports";
}
