using Lms.Api.Admin;
using Lms.Api.Attendance;
using Lms.Api.Character;
using Lms.Api.Content;
using Lms.Api.Coursework;
using Lms.Api.Submissions;
using Lms.Api.Data;
using Lms.Api.Demo;
using Lms.Api.Discussion;
using Lms.Api.Endpoints;
using Lms.Api.Files;
using Lms.Api.Identity;
using Lms.Api.Import;
using Lms.Api.Isms;
using Lms.Api.Me;
using Lms.Api.Meetings;
using Lms.Api.Rubrics;
using Lms.Api.Sync;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Cors.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<IsmsExceptionHandler>();
builder.Services.AddExceptionHandler<ConcurrencyExceptionHandler>();
builder.Services.AddExceptionHandler<MeetingExceptionHandler>();
builder.Services.AddOpenApi();
// Demo mode (Development tooling and browser tests only): SQLite per sandbox and a built-in fake
// ISMS, so the API runs with no MySQL and no ISMS API. See Demo/DemoMode.cs.
var demo = builder.Configuration.GetSection(DemoOptions.SectionName).Get<DemoOptions>() ?? new DemoOptions();
builder.Services.AddSingleton<SyncState>();
if (demo.Enabled)
{
    builder.Services.AddDemoMode(demo);
    builder.Services.AddScoped<IsmsReferenceSync>();
}
else
{
    builder.Services.AddIsms(builder.Configuration);

    // The LMS's own database (lmsdb). The connection string comes from user-secrets or the
    // environment variable ConnectionStrings__LmsDb, never from a committed file.
    var lmsDb = builder.Configuration.GetConnectionString("LmsDb");
    if (string.IsNullOrWhiteSpace(lmsDb))
        throw new InvalidOperationException(
            "ConnectionStrings:LmsDb is not set. Run `dotnet user-secrets set ConnectionStrings:LmsDb \"Server=127.0.0.1;Port=3307;Database=lmsdb;User=lms_api_rw;Password=<password>;\"` in server/src/Lms.Api, or set ConnectionStrings__LmsDb.");
    builder.Services.AddDbContext<LmsDbContext>(o => o.UseMySQL(lmsDb));
    builder.Services.AddScoped<IsmsReferenceSync>();
    builder.Services.Configure<SyncOptions>(builder.Configuration.GetSection(SyncOptions.SectionName));
    builder.Services.AddHostedService<IsmsSyncWorker>();
    // Daily anonymizing of old attempts (D-042). Not registered in Demo mode.
    builder.Services.Configure<RetentionOptions>(builder.Configuration.GetSection(RetentionOptions.SectionName));
    builder.Services.AddScoped<AttemptRetention>();
    builder.Services.AddHostedService<RetentionWorker>();
}
builder.Services.AddScoped<ClassAccess>();
// Student uploads (D-055): the file store, the virus scanner and the upload rate limit.
builder.Services.AddHttpContextAccessor();
builder.Services.AddLmsFiles(builder.Configuration, builder.Environment, demo);
// Class meetings on the media server (D-072); off without Lms:Meet settings.
builder.Services.AddLmsMeetings(builder.Configuration);

// Sign-in with ISMS accounts through the gateway (Phase B): sessions in lmsdb, an HttpOnly cookie.
builder.Services.AddLmsAuth(builder.Configuration);
// The demo identity lets anyone say who they are, so it may never reach a real server.
if (builder.Configuration.GetValue<bool>(DemoIdentity.EnabledSetting) && !DemoIdentity.AllowedIn(builder.Environment))
    throw new InvalidOperationException(
        $"{DemoIdentity.EnabledSetting} is on in the '{builder.Environment.EnvironmentName}' environment. It lets anyone choose who they are, so it is allowed only in Development, Demo and the test host. Turn it off and sign in with ISMS accounts (Isms:Api = gateway).");

// CORS origins come from Cors:AllowedOrigins (only http://localhost:5173 in Development).
// Read lazily so test hosts and environment overrides apply. Never allow-any-origin. Credentials
// are allowed so the browser sends the session cookie; that is safe only with exact origins.
builder.Services.AddCors();
builder.Services.AddOptions<CorsOptions>().Configure<IConfiguration>((cors, config) =>
{
    var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>()?
        .Where(o => !string.IsNullOrWhiteSpace(o) && o.Trim() != "*")
        .Select(o => o.Trim().TrimEnd('/'))
        .ToArray() ?? [];

    cors.AddDefaultPolicy(policy => policy
        .WithOrigins(origins)
        .WithMethods(HttpMethods.Get, HttpMethods.Post, HttpMethods.Put, HttpMethods.Patch, HttpMethods.Delete)
        .AllowAnyHeader()
        .AllowCredentials()
        // Lets the browser read the import template's file name.
        .WithExposedHeaders("Content-Disposition"));
});

// Calendar days late are counted in the school's time zone (D-062).
if (builder.Configuration["Lms:TimeZone"] is { Length: > 0 } zone) LatePenalty.Zone = TimeZoneInfo.FindSystemTimeZoneById(zone);

var app = builder.Build();

if (demo.Enabled)
    app.UseDemoMode();

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

app.UseCors();
// Who is asking (session cookie, or the demo headers where allowed); before the rate limits, which count per person.
app.UseLmsIdentity();
app.UseRateLimiter();

app.MapAuthEndpoints();
app.MapLmsEndpoints();
// The admin workspace: school-wide totals, activity, audit, reports and settings.
app.MapAdminEndpoints();
app.MapContentEndpoints();
// Class material files and their previews (D-067).
app.MapMaterialFileEndpoints();
app.MapQuestionnaireEndpoints();
app.MapImportEndpoints();
app.MapAnswerKeyEndpoints();
app.MapCourseworkEndpoints();
app.MapSubmissionEndpoints();
app.MapDraftEndpoints();
app.MapFileEndpoints();
app.MapExceptionEndpoints();
app.MapRubricEndpoints();
app.MapCommentBankEndpoints();
app.MapDownloadEndpoints();
app.MapAccuracyEndpoints();
app.MapGradebookEndpoints();
app.MapReportEndpoints();
app.MapAttendanceEndpoints();
// Character scores per grading period (D-108).
app.MapCharacterEndpoints();
// The official grade, worked out from those inputs (D-109).
app.MapOfficialGradeEndpoints();
app.MapOverviewEndpoints();
// School announcements and birthdays, read from ISMS (D-107).
app.MapSchoolNewsEndpoints();
// Class meetings and the media server's webhooks (D-072).
app.MapCommentEndpoints();
app.MapMeetingEndpoints();
app.MapMeetingWebhookEndpoints();

app.Run();

public partial class Program;
