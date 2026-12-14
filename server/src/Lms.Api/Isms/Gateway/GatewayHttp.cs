using System.Net;
using System.Text.Json;

namespace Lms.Api.Isms.Gateway;

/// <summary>Reading one JSON answer from the school's gateway, shared by its typed clients.</summary>
internal static class GatewayHttp
{
    /// <summary>One GET. Returns null for 404; every other failure is an <see cref="IsmsException"/>.</summary>
    public static async Task<T?> GetAsync<T>(HttpClient http, ILogger logger, string uri, string pathForMessages, CancellationToken ct) where T : class
    {
        HttpResponseMessage response;
        try
        {
            response = await http.GetAsync(uri, ct);
        }
        catch (Exception ex) when (IsNetworkFailure(ex, ct))
        {
            logger.LogWarning("ISMS request to {Path} failed: {ErrorType}", pathForMessages, ex.GetType().Name);
            throw new IsmsException(IsmsFailure.Unreachable, "The ISMS API could not be reached or did not respond in time.", inner: ex);
        }

        using (response)
        {
            var status = (int)response.StatusCode;
            if (response.StatusCode == HttpStatusCode.NotFound) return null;

            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("ISMS request to {Path} answered {StatusCode}", pathForMessages, status);
                throw response.StatusCode switch
                {
                    HttpStatusCode.Unauthorized => new IsmsException(IsmsFailure.Unauthorized, "The ISMS API rejected the LMS's API key (401).", status),
                    HttpStatusCode.Forbidden => new IsmsException(IsmsFailure.Forbidden, "The ISMS API refused this request: the LMS's key lacks the scope (403).", status),
                    HttpStatusCode.TooManyRequests => new IsmsException(IsmsFailure.RateLimited, "The ISMS API is rate limiting the LMS (429).", status, RetryAfterOf(response)),
                    _ when status >= 500 => new IsmsException(IsmsFailure.Unreachable, $"The ISMS API is unavailable ({status}).", status, RetryAfterOf(response)),
                    _ => new IsmsException(IsmsFailure.BadResponse, $"The ISMS API answered an unexpected status ({status}).", status),
                };
            }

            try
            {
                var body = await response.Content.ReadFromJsonAsync<T>(IsmsClient.Json, ct);
                return body ?? throw new JsonException("Empty body.");
            }
            catch (Exception ex) when (ex is JsonException or NotSupportedException)
            {
                logger.LogWarning("ISMS response from {Path} could not be parsed: {ErrorType}", pathForMessages, ex.GetType().Name);
                throw new IsmsException(IsmsFailure.BadResponse, "The ISMS API sent a response the LMS could not read.", status, inner: ex);
            }
        }
    }

    private static TimeSpan? RetryAfterOf(HttpResponseMessage response)
    {
        var retryAfter = response.Headers.RetryAfter;
        if (retryAfter?.Delta is { } delta) return delta;
        if (retryAfter?.Date is { } date) return date - DateTimeOffset.UtcNow;
        return null;
    }

    public static bool IsNetworkFailure(Exception ex, CancellationToken callerToken) =>
        ex is HttpRequestException or TimeoutException
        || (ex is OperationCanceledException && !callerToken.IsCancellationRequested);
}
