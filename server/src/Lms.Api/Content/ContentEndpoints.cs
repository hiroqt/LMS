using Lms.Api.Data;
using Lms.Api.Files;
using Lms.Api.Identity;
using Microsoft.EntityFrameworkCore;

namespace Lms.Api.Content;

/// <summary>
/// Modules, materials and announcements of a class. Instructors manage their own classes;
/// students on the class list read them (archived items hidden). Every change writes a
/// metadata-only audit row in the same transaction.
/// </summary>
public static class ContentEndpoints
{
    public static IEndpointRouteBuilder MapContentEndpoints(this IEndpointRouteBuilder app)
    {
        var me = app.MapGroup("/api/me").RequireDemoUser();

        // The active classes of the person the client is viewing as, from lmsdb.
        me.MapGet("/classes", async (HttpContext http, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var query = db.IsmsClasses.AsNoTracking().Where(c => c.IsActive);
            query = user.IsInstructor
                ? query.Where(c => c.InstructorId == user.Id)
                : query.Where(c => db.IsmsClassStudents.Any(s => s.ClassId == c.Id && s.StudentId == user.Id && s.IsActive));
            var rows = await query.OrderBy(c => c.SectionName).ThenBy(c => c.SubjectCode).ToListAsync(ct);
            return TypedResults.Ok(new MyClasses(user.Role, rows.Select(ToClass).ToList()));
        }).WithName("ListMyClasses");

        var cls = app.MapGroup("/api/classes/{classId}").RequireDemoUser();

        // ------------------------------------------------------------------ modules
        cls.MapGet("/modules", async Task<IResult> (string classId, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var (_, denied) = await access.ForReadAsync(classId, http.CurrentUser(), ct);
            if (denied is not null) return denied;
            var rows = await db.Modules.AsNoTracking().Where(m => m.ClassId == classId)
                .OrderBy(m => m.SortOrder).ThenBy(m => m.Id).ToListAsync(ct);
            return TypedResults.Ok(rows.Select(m => m.ToDto()).ToList());
        }).WithName("ListModules");

        cls.MapPost("/modules", async Task<IResult> (string classId, ModuleCreate input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var errors = new Errors();
            var title = errors.Required("title", input.Title, ContentRules.TitleMax, "a title");
            if (input.SortOrder is < 0) errors.Add("sortOrder", "Sort order must be 0 or more.");
            if (input.ParentModuleId is { } parentId)
            {
                // Two levels at most: a module, and submodules under it.
                var parent = await db.Modules.AsNoTracking().SingleOrDefaultAsync(m => m.Id == parentId && m.ClassId == classId, ct);
                if (parent is null) errors.Add("parentModuleId", "Choose a module of this class.");
                else if (parent.ParentModuleId is not null) errors.Add("parentModuleId", "A submodule cannot have its own submodules.");
            }
            if (errors.Any) return errors.Result();

            var sortOrder = input.SortOrder ?? (await db.Modules.Where(m => m.ClassId == classId && m.ParentModuleId == input.ParentModuleId)
                .Select(m => (int?)m.SortOrder).MaxAsync(ct) ?? 0) + 1;
            var row = new Module { ClassId = classId, ParentModuleId = input.ParentModuleId, Title = title!, SortOrder = sortOrder };
            await SaveWithAuditAsync(db, user, row, "created", "Module", () => row.Id, ct);
            return TypedResults.Created($"/api/classes/{classId}/modules/{row.Id}", row.ToDto());
        }).WithName("CreateModule");

        cls.MapPatch("/modules/{id:long}", async Task<IResult> (string classId, long id, ModuleUpdate input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var row = await db.Modules.SingleOrDefaultAsync(m => m.Id == id && m.ClassId == classId, ct);
            if (row is null) return NotFound("Module");
            var errors = new Errors();
            if (input.Title is not null) row.Title = errors.Required("title", input.Title, ContentRules.TitleMax, "a title") ?? row.Title;
            if (input.SortOrder is { } order) { if (order < 0) errors.Add("sortOrder", "Sort order must be 0 or more."); else row.SortOrder = order; }
            if (errors.Any) return errors.Result();
            await SaveWithAuditAsync(db, user, row, "updated", "Module", () => row.Id, ct);
            return TypedResults.Ok(row.ToDto());
        }).WithName("UpdateModule");

        // ---------------------------------------------------------------- materials
        cls.MapGet("/materials", async Task<IResult> (string classId, long? moduleId, int? page, int? pageSize, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForReadAsync(classId, user, ct);
            if (denied is not null) return denied;
            if (PageError(page, pageSize) is { } bad) return bad;
            var query = db.Materials.AsNoTracking().Where(m => m.ClassId == classId);
            if (user.IsStudent) query = query.Where(m => m.Status == ContentStatus.Active);
            if (moduleId is { } mid) query = query.Where(m => m.ModuleId == mid);
            var listed = await PageAsync(query.OrderBy(m => m.Id), page, pageSize, m => m, ct);
            var files = await MaterialFileEndpoints.FilesOfAsync(db, listed.Items, ct);
            return TypedResults.Ok(new PagedList<MaterialDto>(listed.Items.Select(m => m.ToDto(files)).ToList(), listed.Page, listed.PageSize, listed.Total));
        }).WithName("ListMaterials");

        cls.MapPost("/materials", async Task<IResult> (string classId, MaterialCreate input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var errors = new Errors();
            var title = errors.Required("title", input.Title, ContentRules.TitleMax, "a title");
            var kind = KindOf(errors, input.Kind);
            var description = errors.Optional("description", input.Description, ContentRules.DescriptionMax);
            var fileName = errors.Optional("fileName", input.FileName, 255);
            if (fileName?.IndexOfAny(['/', '\\']) >= 0) errors.Add("fileName", "Use a file name without a folder path.");
            var fileType = errors.Optional("fileType", input.FileType, 20);
            var fileSize = errors.Optional("fileSize", input.FileSize, 20);
            var videoUrl = VideoOf(errors, input.VideoUrl);
            if (!await db.Modules.AnyAsync(m => m.Id == input.ModuleId && m.ClassId == classId, ct))
                errors.Add("moduleId", "Choose a module of this class.");
            if (errors.Any) return errors.Result();

            var row = new Material { ClassId = classId, ModuleId = input.ModuleId, Title = title!, Kind = kind!, Description = description, FileName = fileName, FileType = fileType, FileSize = fileSize, VideoUrl = videoUrl };
            await SaveWithAuditAsync(db, user, row, "created", "Material", () => row.Id, ct);
            return TypedResults.Created($"/api/classes/{classId}/materials/{row.Id}", row.ToDto());
        }).WithName("CreateMaterial");

        cls.MapPatch("/materials/{id:long}", async Task<IResult> (string classId, long id, MaterialUpdate input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var row = await db.Materials.SingleOrDefaultAsync(m => m.Id == id && m.ClassId == classId, ct);
            if (row is null) return NotFound("Material");
            var errors = new Errors();
            if (input.Title is not null) row.Title = errors.Required("title", input.Title, ContentRules.TitleMax, "a title") ?? row.Title;
            if (input.Kind is not null) row.Kind = KindOf(errors, input.Kind) ?? row.Kind;
            if (input.Description is not null) row.Description = errors.Optional("description", input.Description, ContentRules.DescriptionMax);
            if (input.VideoUrl is not null) row.VideoUrl = VideoOf(errors, input.VideoUrl);
            if (input.Status is not null) row.Status = StatusOf(errors, input.Status) ?? row.Status;
            if (input.ModuleId is { } moduleId)
            {
                if (await db.Modules.AnyAsync(m => m.Id == moduleId && m.ClassId == classId, ct)) row.ModuleId = moduleId;
                else errors.Add("moduleId", "Choose a module of this class.");
            }
            if (errors.Any) return errors.Result();
            var action = input.Status == ContentStatus.Archived ? "archived" : input.Status == ContentStatus.Active ? "restored" : "updated";
            await SaveWithAuditAsync(db, user, row, action, "Material", () => row.Id, ct);
            return TypedResults.Ok(row.ToDto(await MaterialFileEndpoints.FilesOfAsync(db, [row], ct)));
        }).WithName("UpdateMaterial");

        cls.MapDelete("/materials/{id:long}", async Task<IResult> (string classId, long id, HttpContext http, ClassAccess access, LmsDbContext db,
            IFileStore store, TimeProvider time, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var row = await db.Materials.SingleOrDefaultAsync(m => m.Id == id && m.ClassId == classId, ct);
            if (row is null) return NotFound("Material");
            // Its file and preview go with it; the bytes only once the database says so (D-067).
            // Locked like a file change, so a replacement that lands first isn't left with nothing pointing at it.
            List<string> unused;
            await using (var transaction = await db.Database.BeginTransactionAsync(ct))
            {
                if (!await MaterialFileEndpoints.LockAsync(db, row, time, ct)) return MaterialFileEndpoints.Conflict();
                unused = await MaterialFileEndpoints.ReleaseAsync(db, row, time, ct);
                // Its discussion goes with it: comments have no foreign key to their target.
                db.Comments.RemoveRange(db.Comments.Where(c => c.ClassId == classId && c.TargetType == CommentTarget.Material && c.TargetId == id));
                db.Materials.Remove(row);
                await db.SaveChangesAsync(ct);
                MaterialFileEndpoints.Audit(db, user, "deleted", id);
                await db.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
            }
            foreach (var key in unused) store.Delete(key);
            return TypedResults.NoContent();
        }).WithName("DeleteMaterial");

        // ------------------------------------------------------------ announcements
        cls.MapGet("/announcements", async Task<IResult> (string classId, int? page, int? pageSize, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForReadAsync(classId, user, ct);
            if (denied is not null) return denied;
            if (PageError(page, pageSize) is { } bad) return bad;
            var query = db.Announcements.AsNoTracking().Where(a => a.ClassId == classId);
            if (user.IsStudent) query = query.Where(a => a.Status == ContentStatus.Active);
            return TypedResults.Ok(await PageAsync(query.OrderByDescending(a => a.PublishedAt).ThenByDescending(a => a.Id), page, pageSize, a => a.ToDto(), ct));
        }).WithName("ListAnnouncements");

        cls.MapPost("/announcements", async Task<IResult> (string classId, AnnouncementCreate input, HttpContext http, ClassAccess access, LmsDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var errors = new Errors();
            var title = errors.Required("title", input.Title, ContentRules.AnnouncementTitleMax, "a title");
            var message = errors.Required("message", input.Message, ContentRules.AnnouncementMessageMax, "a message");
            if (errors.Any) return errors.Result();
            var row = new Announcement { ClassId = classId, Title = title!, Message = message!, PublishedAt = time.GetUtcNow().UtcDateTime };
            await SaveWithAuditAsync(db, user, row, "published", "Announcement", () => row.Id, ct);
            return TypedResults.Created($"/api/classes/{classId}/announcements/{row.Id}", row.ToDto());
        }).WithName("CreateAnnouncement");

        cls.MapPatch("/announcements/{id:long}", async Task<IResult> (string classId, long id, AnnouncementUpdate input, HttpContext http, ClassAccess access, LmsDbContext db, CancellationToken ct) =>
        {
            var user = http.CurrentUser();
            var (_, denied) = await access.ForWriteAsync(classId, user, ct);
            if (denied is not null) return denied;
            var row = await db.Announcements.SingleOrDefaultAsync(a => a.Id == id && a.ClassId == classId, ct);
            if (row is null) return NotFound("Announcement");
            var errors = new Errors();
            row.Status = StatusOf(errors, input.Status) ?? row.Status;
            if (errors.Any) return errors.Result();
            await SaveWithAuditAsync(db, user, row, row.Status == ContentStatus.Archived ? "archived" : "restored", "Announcement", () => row.Id, ct);
            return TypedResults.Ok(row.ToDto());
        }).WithName("UpdateAnnouncement");

        // One announcement to several of the instructor's classes (D-078). Each class gets its own
        // copy, checked as for one class and saved together: all of them, or none.
        app.MapGroup("/api/announcements").RequireDemoUser()
            .MapPost("", async Task<IResult> (AnnouncementBatchCreate input, HttpContext http, LmsDbContext db, TimeProvider time, CancellationToken ct) =>
            {
                var user = http.CurrentUser();
                if (!user.IsInstructor)
                    return TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Only the class's instructor can change its content.");
                var errors = new Errors();
                var title = errors.Required("title", input.Title, ContentRules.AnnouncementTitleMax, "a title");
                var message = errors.Required("message", input.Message, ContentRules.AnnouncementMessageMax, "a message");
                var ids = (input.ClassIds ?? []).Select(id => id?.Trim() ?? "").Where(id => id.Length > 0).Distinct(StringComparer.Ordinal).ToList();
                if (ids.Count == 0) errors.Add("classIds", "Choose at least one class.");
                else if (ids.Count > ContentRules.AnnouncementClassesMax) errors.Add("classIds", $"Choose at most {ContentRules.AnnouncementClassesMax} classes.");
                if (errors.Any) return errors.Result();

                var rooms = await db.IsmsClasses.AsNoTracking().Where(c => ids.Contains(c.Id)).ToListAsync(ct);
                // Another instructor's class reads as missing, as it does for one class, so ids can't be probed.
                if (rooms.Count != ids.Count || rooms.Any(c => c.InstructorId != user.Id))
                    return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Class not found", detail: "One of the chosen classes doesn't exist for you.");
                var closed = rooms.Where(c => !c.IsActive).OrderBy(c => c.SubjectName).ThenBy(c => c.SectionName).ToList();
                if (closed.Count > 0)
                    return TypedResults.Problem(statusCode: StatusCodes.Status409Conflict,
                        title: "Some classes are no longer offered in ISMS, so their content is read-only.",
                        detail: $"Not posted to: {string.Join("; ", closed.Select(ClassName))}. Nothing was posted.",
                        extensions: new Dictionary<string, object?> { ["classIds"] = closed.Select(c => c.Id).ToList() });

                db.Actor = user.Id;
                var now = time.GetUtcNow().UtcDateTime;
                var rows = rooms.OrderBy(c => c.SubjectName).ThenBy(c => c.SectionName)
                    .Select(c => new Announcement { ClassId = c.Id, Title = title!, Message = message!, PublishedAt = now }).ToList();
                db.Announcements.AddRange(rows);
                await using var transaction = await db.Database.BeginTransactionAsync(ct);
                await db.SaveChangesAsync(ct);
                db.AuditLog.AddRange(rows.Select(row => Audit(user, "published", "Announcement", row.Id)));
                await db.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
                return TypedResults.Created((string?)null, new PostedAnnouncements(rows.Select(row => new PostedAnnouncement(row.ClassId, row.ToDto())).ToList()));
            }).WithName("CreateAnnouncements");

        return app;
    }

    /// <summary>"IT101 Introduction to Programming (BSIT · Year 1 · Section A)".</summary>
    private static string ClassName(IsmsClass c) =>
        $"{(string.IsNullOrEmpty(c.SubjectCode) ? "" : c.SubjectCode + " ")}{c.SubjectName}{(string.IsNullOrEmpty(c.SectionName) ? "" : $" ({c.SectionName})")}";

    private static MyClass ToClass(IsmsClass c) => new(
        c.Id, c.ScheduleId, c.SubjectId, c.SubjectCode, c.SubjectName, c.SectionId, c.SectionName,
        c.InstructorId, c.InstructorName, c.SchoolYearId, c.SemesterId, c.TermName,
        System.Text.Json.JsonSerializer.Deserialize<List<Classes.ClassMeeting>>(c.MeetingsJson, System.Text.Json.JsonSerializerOptions.Web) ?? []);

    internal static string? KindOf(Errors errors, string? kind)
    {
        var match = ContentRules.MaterialKinds.FirstOrDefault(k => string.Equals(k, kind?.Trim(), StringComparison.OrdinalIgnoreCase));
        if (match is null) errors.Add("kind", $"Choose one of: {string.Join(", ", ContentRules.MaterialKinds)}.");
        return match;
    }

    /// <summary>A YouTube link as stored (D-101); null for an empty one, which means none.</summary>
    internal static string? VideoOf(Errors errors, string? link)
    {
        if (string.IsNullOrWhiteSpace(link)) return null;
        var video = YouTube.Canonical(link);
        if (video is null) errors.Add("videoUrl", YouTube.Refusal);
        return video;
    }

    private static string? StatusOf(Errors errors, string? status)
    {
        if (status is ContentStatus.Active or ContentStatus.Archived) return status;
        errors.Add("status", "Choose active or archived.");
        return null;
    }

    internal static IResult? PageError(int? page, int? pageSize)
    {
        var errors = new Errors();
        if (page is < 1) errors.Add("page", "page must be 1 or more.");
        if (pageSize is < 1 or > ContentRules.MaxPageSize) errors.Add("pageSize", $"pageSize must be between 1 and {ContentRules.MaxPageSize}.");
        return errors.Any ? errors.Result() : null;
    }

    internal static async Task<PagedList<TDto>> PageAsync<TRow, TDto>(IQueryable<TRow> ordered, int? page, int? pageSize, Func<TRow, TDto> map, CancellationToken ct)
    {
        var p = page ?? 1;
        var size = pageSize ?? ContentRules.DefaultPageSize;
        var total = await ordered.CountAsync(ct);
        var rows = await ordered.Skip((p - 1) * size).Take(size).ToListAsync(ct);
        return new PagedList<TDto>(rows.Select(map).ToList(), p, size, total);
    }

    internal static IResult NotFound(string what) =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: $"{what} not found");

    /// <summary>
    /// Saves the change and its audit row together: the row's id is known only after the first
    /// save, so both saves share one transaction and neither is kept if the other fails.
    /// </summary>
    internal static async Task SaveWithAuditAsync(LmsDbContext db, CurrentUser user, object? added, string action, string target, Func<long> id, CancellationToken ct, string category = "content")
    {
        if (added is not null && db.Entry(added).State == EntityState.Detached) db.Add(added);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.SaveChangesAsync(ct);
        db.AuditLog.Add(Audit(user, action, target, id(), category));
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    /// <summary>A metadata-only audit row: who, what, and which record; never the content.</summary>
    private static AuditLogEntry Audit(CurrentUser user, string action, string target, long id, string category = "content") => new()
    {
        ActorId = user.Id,
        ActorRole = user.Role,
        Category = category,
        Action = action,
        Target = target,
        TargetId = id.ToString(System.Globalization.CultureInfo.InvariantCulture),
        Summary = $"{target} {action}",
    };
}
