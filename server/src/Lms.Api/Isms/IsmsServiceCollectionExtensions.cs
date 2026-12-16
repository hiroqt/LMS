using System.Net.Http.Headers;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Lms.Api.Isms.Gateway;
using Microsoft.Extensions.Options;

namespace Lms.Api.Isms;

public static class IsmsServiceCollectionExtensions
{
    /// <summary>Registers the ISMS typed client, its retry handler, and the cached catalog.</summary>
    public static IServiceCollection AddIsms(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<IsmsOptions>()
            .Bind(configuration.GetSection(IsmsOptions.SectionName))
            .ValidateOnStart();
        services.AddSingleton<IValidateOptions<IsmsOptions>, IsmsOptionsValidator>();

        services.TryAddSingleton(TimeProvider.System);
        // Bounded: every cached ISMS read counts as 1, so request parameters cannot grow memory.
        services.AddMemoryCache(o => o.SizeLimit = 512);
        services.AddIsmsCaches();
        services.AddScoped<IIsmsCatalog, MemoryIsmsCatalog>();
        // The admin workspace's school-wide reads (head counts, term lists, directories).
        services.AddScoped<IIsmsDirectory, IsmsDirectory>();

        services.AddTransient<IsmsRetryHandler>();

        // Isms:Api picks the client: the stand-in "v1" API (default) or the school's gateway.
        var useGateway = string.Equals(
            configuration[$"{IsmsOptions.SectionName}:{nameof(IsmsOptions.Api)}"]?.Trim(),
            IsmsOptions.GatewayApi,
            StringComparison.OrdinalIgnoreCase);

        if (useGateway)
        {
            services.AddSingleton<IsmsThrottle>();
            services.AddTransient<IsmsThrottleHandler>();
            // Retry is the outer handler, so every attempt takes its own turn in the throttle.
            services.AddHttpClient<IIsmsClient, GatewayIsmsClient>(ConfigureHttp)
                .AddHttpMessageHandler<IsmsRetryHandler>()
                .AddHttpMessageHandler<IsmsThrottleHandler>();
            // The admin routes: only the gateway has them.
            services.AddHttpClient<IIsmsDirectoryClient, GatewayDirectoryClient>(ConfigureHttp)
                .AddHttpMessageHandler<IsmsRetryHandler>()
                .AddHttpMessageHandler<IsmsThrottleHandler>();
            // School announcements and birthdays: only the gateway has them.
            services.AddHttpClient<IIsmsSchoolNewsClient, GatewaySchoolNewsClient>(ConfigureHttp)
                .AddHttpMessageHandler<IsmsRetryHandler>()
                .AddHttpMessageHandler<IsmsThrottleHandler>();
            // Sign-in (Phase B): only the gateway has it. Sent once, never retried; it paces itself
            // with the same throttle (see GatewayAuthClient).
            services.AddHttpClient<IIsmsAuthClient, GatewayAuthClient>((sp, http) =>
            {
                ConfigureHttp(sp, http);
                var o = sp.GetRequiredService<IOptions<IsmsOptions>>().Value;
                http.Timeout = TimeSpan.FromSeconds(o.TimeoutSeconds + 5);
            });
        }
        else
        {
            services.AddHttpClient<IIsmsClient, IsmsClient>(ConfigureHttp)
                .AddHttpMessageHandler<IsmsRetryHandler>();
        }

        return services;
    }

    /// <summary>The caching shared by every ISMS read, and the school news on top of it. Demo mode uses these too.</summary>
    internal static void AddIsmsCaches(this IServiceCollection services)
    {
        services.AddSingleton<IsmsFetchLocks>();
        services.AddSingleton<IsmsSnapshotCache>();
        services.AddSingleton<SchoolNewsCache>();
        services.AddScoped<ISchoolNews, SchoolNews>();
    }

    private static void ConfigureHttp(IServiceProvider sp, HttpClient http)
    {
        var o = sp.GetRequiredService<IOptions<IsmsOptions>>().Value;
        http.BaseAddress = new Uri(o.BaseUrl.TrimEnd('/') + "/");
        // Covers every attempt plus back-off; the per-attempt limit is in IsmsRetryHandler.
        var attempts = Math.Max(0, o.MaxRetries) + 1;
        http.Timeout = TimeSpan.FromSeconds(o.TimeoutSeconds * attempts)
            + TimeSpan.FromMilliseconds(o.RetryDelayMilliseconds * attempts * attempts)
            + TimeSpan.FromSeconds(5 + (o.UsesGateway ? IsmsThrottle.MaxWaitSeconds * attempts : 0));
        http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        // The gateway identifies the LMS by its key alone.
        if (!string.IsNullOrWhiteSpace(o.ClientId)) http.DefaultRequestHeaders.Add("X-Client-Id", o.ClientId);
        http.DefaultRequestHeaders.Add("X-Api-Key", o.ApiKey);
    }
}
