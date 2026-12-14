using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Lms.Api.Isms.Gateway;

/// <summary>
/// <see cref="IIsmsAuthClient"/> for the gateway's <c>POST api/auth/login</c> (scope auth.login).
/// <list type="bullet">
/// <item>Never retried: a sign-in is sent once, and the password is never logged.</item>
/// <item>Takes its turn in <see cref="IsmsThrottle"/> like every gateway request, but a 429 on a
/// sign-in does not hold back the sync: the gateway limits sign-ins separately (60 per minute).</item>
/// <item>The gateway answers its login errors with a problem whose <c>title</c> is a sentence, not a
/// code, so a wrong password (401) is told apart from a rejected LMS key (also 401) by that title.
/// Any other 401 or 403 is the LMS server's configuration, never the person's fault.</item>
/// </list>
/// </summary>
internal sealed class GatewayAuthClient(HttpClient http, IsmsThrottle throttle, ILogger<GatewayAuthClient> logger) : IIsmsAuthClient
{
    private const string LoginPath = "api/auth/login";

    // The gateway's titles for its three login errors (Isms.Api, Services/AuthService.cs).
    internal const string InvalidCredentialsTitle = "Invalid email or password.";
    internal const string AccountInactiveTitle = "The account is inactive.";

    public async Task<IsmsLoginResult> LoginAsync(string email, string password, CancellationToken ct = default)
    {
        var wait = throttle.Reserve();
        if (wait > TimeSpan.FromSeconds(IsmsThrottle.MaxWaitSeconds))
            throw new IsmsException(IsmsFailure.RateLimited, "The LMS is holding back its ISMS requests to stay within the rate limit.", 429, wait);
        if (wait > TimeSpan.Zero) await Task.Delay(wait, ct);

        HttpResponseMessage response;
        try
        {
            response = await http.PostAsJsonAsync(LoginPath, new LoginRequest(email, password), ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TimeoutException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("ISMS sign-in request failed: {ErrorType}", ex.GetType().Name);
            throw new IsmsException(IsmsFailure.Unreachable, "The ISMS API could not be reached or did not respond in time.", inner: ex);
        }

        using (response)
        {
            var status = (int)response.StatusCode;
            if (response.IsSuccessStatusCode) return await AccountsOf(response, status, ct);

            var title = await TitleOf(response, ct);
            switch (response.StatusCode)
            {
                case HttpStatusCode.BadRequest:
                    return IsmsLoginResult.Refused(IsmsLoginFailure.InvalidRequest);
                case HttpStatusCode.Unauthorized when title == InvalidCredentialsTitle:
                    return IsmsLoginResult.Refused(IsmsLoginFailure.InvalidCredentials);
                case HttpStatusCode.Forbidden when title == AccountInactiveTitle:
                    return IsmsLoginResult.Refused(IsmsLoginFailure.AccountInactive);
            }

            logger.LogWarning("ISMS sign-in answered {StatusCode}", status);
            throw response.StatusCode switch
            {
                HttpStatusCode.Unauthorized => new IsmsException(IsmsFailure.Unauthorized, "The ISMS API rejected the LMS's API key (401).", status),
                HttpStatusCode.Forbidden => new IsmsException(IsmsFailure.Forbidden, "The LMS's ISMS key lacks the auth.login scope (403).", status),
                HttpStatusCode.TooManyRequests => new IsmsException(IsmsFailure.RateLimited, "The ISMS API is limiting sign-ins (429).", status,
                    response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(60)),
                _ when status >= 500 => new IsmsException(IsmsFailure.Unreachable, $"The ISMS API is unavailable ({status}).", status),
                _ => new IsmsException(IsmsFailure.BadResponse, $"The ISMS API answered an unexpected status ({status}).", status),
            };
        }
    }

    private async Task<IsmsLoginResult> AccountsOf(HttpResponseMessage response, int status, CancellationToken ct)
    {
        LoginResponse? body;
        try
        {
            body = await response.Content.ReadFromJsonAsync<LoginResponse>(IsmsClient.Json, ct);
        }
        catch (Exception ex) when (ex is JsonException or NotSupportedException)
        {
            logger.LogWarning("ISMS sign-in response could not be parsed: {ErrorType}", ex.GetType().Name);
            throw new IsmsException(IsmsFailure.BadResponse, "The ISMS API sent a sign-in response the LMS could not read.", status, inner: ex);
        }

        var accounts = (body?.Accounts ?? [])
            .Where(a => !string.IsNullOrWhiteSpace(a.UserId) && a.UserId.Trim().Length <= 64)
            .Select(a => new IsmsAccount(a.UserId!.Trim(), a.UserName?.Trim() ?? "", a.FirstName?.Trim() ?? "", a.UserType))
            .ToList();
        if (accounts.Count == 0)
            throw new IsmsException(IsmsFailure.BadResponse, "The ISMS API accepted the sign-in but sent no usable account.", status);
        return new IsmsLoginResult(accounts, null);
    }

    private static async Task<string?> TitleOf(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            var problem = await response.Content.ReadFromJsonAsync<Problem>(IsmsClient.Json, ct);
            return problem?.Title?.Trim();
        }
        catch (Exception ex) when (ex is JsonException or NotSupportedException)
        {
            return null;
        }
    }

    private sealed record LoginRequest(
        [property: JsonPropertyName("email")] string Email,
        [property: JsonPropertyName("password")] string Password);

    private sealed record LoginResponse(string? Email, List<LoginAccount>? Accounts);
    private sealed record LoginAccount(string? UserId, string? UserName, string? FirstName, int UserType);
    private sealed record Problem(string? Title);
}
