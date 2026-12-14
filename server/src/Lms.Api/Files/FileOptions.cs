using System.Threading.RateLimiting;
using Lms.Api.Demo;
using Lms.Api.Identity;
using Microsoft.Extensions.Options;

namespace Lms.Api.Files;

public sealed class ClamAvOptions
{
    public string Host { get; set; } = "127.0.0.1";
    public int Port { get; set; } = 3310;
    /// <summary>For one whole scan.</summary>
    public int TimeoutSeconds { get; set; } = 60;
}

public sealed class FileOptions
{
    public const string SectionName = "Lms:Files";
    public const string Clamav = "clamav";
    public const string LibreOfficeName = "libreoffice";
    public const string None = "none";
    public const string UploadPolicy = "uploads";

    /// <summary>The folder file bytes are kept in. Required outside Development and Demo.</summary>
    public string? Root { get; set; }
    /// <summary><c>clamav</c> or <c>none</c>. Required outside Development and Demo, where <c>none</c> is refused unless <see cref="AllowUnscannedUploads"/>.</summary>
    public string? Scanner { get; set; }
    /// <summary>
    /// TEST DEPLOYMENTS ONLY. With <c>true</c>, <see cref="Scanner"/> = <c>none</c> is accepted outside
    /// Development and Demo, so uploads work on a host with no clamd (such as shared hosting). Files are
    /// still type-checked and recorded as <c>not_scanned</c> (<c>Data.ScanStatus.NotScanned</c>), and a warning is logged
    /// at every start-up. Remove it before real use.
    /// </summary>
    public bool AllowUnscannedUploads { get; set; }
    public ClamAvOptions ClamAv { get; set; } = new();
    /// <summary>
    /// <c>libreoffice</c> or <c>none</c>: what makes the PDF previews of Office materials (D-067).
    /// Unset: LibreOffice when it is installed, otherwise none.
    /// </summary>
    public string? Converter { get; set; }
    public LibreOfficeOptions LibreOffice { get; set; } = new();
    /// <summary>Uploads one student may make per minute.</summary>
    public int UploadsPerMinute { get; set; } = 20;
}

public static class FileServices
{
    /// <summary>
    /// Registers the file store, the scanner and the upload rate limit. Like a missing connection
    /// string, a missing storage folder or scanner stops the API from starting (D-055): outside
    /// Development and Demo, files are never accepted unscanned, except on a test deployment that sets
    /// <c>Lms:Files:AllowUnscannedUploads</c> along with <c>Scanner = none</c>.
    /// </summary>
    public static void AddLmsFiles(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment, DemoOptions demo)
    {
        var section = configuration.GetSection(FileOptions.SectionName);
        var options = section.Get<FileOptions>() ?? new FileOptions();
        services.Configure<FileOptions>(section);
        var relaxed = environment.IsDevelopment() || demo.Enabled;

        var scanner = options.Scanner?.Trim().ToLowerInvariant() is { Length: > 0 } chosen ? chosen : relaxed ? FileOptions.None : null;
        switch (scanner)
        {
            case FileOptions.Clamav:
                services.AddSingleton<IFileScanner, ClamAvScanner>();
                break;
            case FileOptions.None when relaxed:
                services.AddSingleton<IFileScanner, NoScanner>();
                break;
            case FileOptions.None when options.AllowUnscannedUploads:
                // An explicit opt-in for a test deployment with no clamd: said loudly at every start.
                services.AddSingleton<IFileScanner, NoScanner>();
                services.AddHostedService<UnscannedUploadsWarning>();
                break;
            case FileOptions.None:
                throw new InvalidOperationException("Lms:Files:Scanner is \"none\", which is allowed only in Development and Demo mode. Set Lms__Files__Scanner=clamav and point Lms:Files:ClamAv:Host and Port at clamd. (For a test deployment only, Lms:Files:AllowUnscannedUploads=true accepts it.)");
            case null:
                throw new InvalidOperationException("Lms:Files:Scanner is not set. Set Lms__Files__Scanner=clamav and point Lms:Files:ClamAv:Host and Port at clamd; student files are never accepted unscanned.");
            default:
                throw new InvalidOperationException($"Lms:Files:Scanner is \"{options.Scanner}\". Use clamav (or none, in Development and Demo mode only).");
        }

        // Previews of Office materials are optional: without LibreOffice those files are downloaded only.
        var converter = options.Converter?.Trim().ToLowerInvariant() is { Length: > 0 } picked ? picked : null;
        var program = converter is null or FileOptions.LibreOfficeName ? LibreOfficeConverter.Find(options.LibreOffice.Path) : null;
        switch (converter)
        {
            case null when program is null:
            case FileOptions.None:
                services.AddSingleton<IDocumentConverter, NoConverter>();
                services.AddSingleton(new ConverterNotice(converter is null
                    ? "LibreOffice was not found, so Word, PowerPoint and Excel materials get no preview. Install it, or set Lms:Files:LibreOffice:Path."
                    : "Lms:Files:Converter is \"none\", so Word, PowerPoint and Excel materials get no preview."));
                break;
            case null:
            case FileOptions.LibreOfficeName when program is not null:
                services.AddSingleton<IDocumentConverter>(sp => new LibreOfficeConverter(program!, options.LibreOffice, sp.GetRequiredService<ILogger<LibreOfficeConverter>>()));
                services.AddSingleton(new ConverterNotice($"Office materials are previewed with LibreOffice ({program})."));
                break;
            case FileOptions.LibreOfficeName:
                throw new InvalidOperationException(string.IsNullOrWhiteSpace(options.LibreOffice.Path)
                    ? "Lms:Files:Converter is \"libreoffice\", but soffice was not found on the PATH. Install LibreOffice or set Lms:Files:LibreOffice:Path."
                    : $"Lms:Files:LibreOffice:Path is \"{options.LibreOffice.Path}\", which does not exist.");
            default:
                throw new InvalidOperationException($"Lms:Files:Converter is \"{options.Converter}\". Use libreoffice or none.");
        }
        services.AddHostedService<ConverterNoticeLogger>();

        if (demo.Enabled)
        {
            // Each sandbox keeps its files in its own folder, beside its database.
            services.AddScoped<IFileStore>(sp => new DiskFileStore(DemoDatabases.FilesDirectory(demo,
                DemoDatabases.SandboxOf(sp.GetRequiredService<IHttpContextAccessor>().HttpContext))));
        }
        else
        {
            var root = !string.IsNullOrWhiteSpace(options.Root) ? options.Root
                : environment.IsDevelopment() ? Path.Combine(environment.ContentRootPath, "App_Data", "files")
                : throw new InvalidOperationException("Lms:Files:Root is not set. Set Lms__Files__Root to the folder where student files are kept (outside the web root, backed up, writable by the API only).");
            services.AddSingleton<IFileStore>(_ => new DiskFileStore(root));
        }

        services.AddRateLimiter(limiter =>
        {
            limiter.OnRejected = async (context, ct) =>
            {
                context.HttpContext.Response.Headers.RetryAfter = "60";
                var title = context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<RateLimitTitle>()?.Title ?? "Too many uploads. Wait a minute and try again.";
                await TypedResults.Problem(statusCode: StatusCodes.Status429TooManyRequests, title: title).ExecuteAsync(context.HttpContext);
            };
            // One window per person (and per sandbox in Demo mode); without an identity, per address.
            limiter.AddPolicy(FileOptions.UploadPolicy, http =>
            {
                var who = http.FindUser()?.Id ?? http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
                var perMinute = Math.Max(1, http.RequestServices.GetRequiredService<IOptions<FileOptions>>().Value.UploadsPerMinute);
                return RateLimitPartition.GetFixedWindowLimiter($"{DemoDatabases.SandboxOf(http)}|{who}", _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = perMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true,
                });
            });
        });
    }
}

/// <summary>What a rate-limited endpoint says when someone goes over its limit. Without it: "Too many uploads".</summary>
public sealed record RateLimitTitle(string Title);

/// <summary>What the server uses for Office previews, said once at start-up.</summary>
public sealed record ConverterNotice(string Message);

internal sealed class ConverterNoticeLogger(ConverterNotice notice, ILogger<ConverterNoticeLogger> logger) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        logger.LogInformation("{Notice}", notice.Message);
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}

/// <summary>Logs, at every start-up, that uploads are accepted without a virus scan (<c>Lms:Files:AllowUnscannedUploads</c>).</summary>
internal sealed class UnscannedUploadsWarning(ILogger<UnscannedUploadsWarning> logger) : IHostedService
{
    public const string Message = "Uploads are NOT virus-scanned: Lms:Files:Scanner is \"none\" and Lms:Files:AllowUnscannedUploads is on. This is for a test deployment only; set up clamd and remove both before real use.";

    public Task StartAsync(CancellationToken cancellationToken)
    {
        logger.LogWarning("{Warning}", Message);
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
