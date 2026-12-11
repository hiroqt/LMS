using System.Text.RegularExpressions;

namespace Lms.Api.Content;

/// <summary>
/// The YouTube links a material takes (D-101). The client's <c>shared/lib/youtube.ts</c> applies
/// the same rule, so the form refuses what the server would.
/// </summary>
public static partial class YouTube
{
    /// <summary>The longest link accepted before it is read.</summary>
    public const int LinkMax = 2_000;

    public const string Refusal = "Paste a link to one YouTube video.";

    // \z, not $: in .NET, $ also matches before a final newline.
    [GeneratedRegex(@"^[A-Za-z0-9_-]{11}\z")]
    private static partial Regex VideoId();

    /// <summary>A playlist's and a channel live stream's embed names, 11 characters like an ID.</summary>
    private static readonly string[] NotVideos = ["videoseries", "live_stream"];

    /// <summary>
    /// The 11-character video ID of a link to one YouTube video, or null. Takes <c>watch?v=</c>,
    /// <c>youtu.be/</c>, <c>shorts/</c>, <c>live/</c>, <c>embed/</c>, and
    /// <c>youtube-nocookie.com/embed/</c>, over http or https, with or without <c>www.</c> or <c>m.</c>.
    /// </summary>
    public static string? IdOf(string? link)
    {
        var text = link?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > LinkMax) return null;
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http")) return null;
        if (!uri.IsDefaultPort || !string.IsNullOrEmpty(uri.UserInfo)) return null;

        var host = uri.Host.ToLowerInvariant();
        var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        string? id = host switch
        {
            "youtu.be" => segments.Length == 1 ? segments[0] : null,
            "youtube.com" or "www.youtube.com" or "m.youtube.com" => segments switch
            {
                ["watch"] => QueryValue(uri.Query, "v"),
                ["shorts" or "live" or "embed", var value] => value,
                _ => null,
            },
            "youtube-nocookie.com" or "www.youtube-nocookie.com" => segments is ["embed", var value] ? value : null,
            _ => null,
        };
        return id is not null && VideoId().IsMatch(id) && !NotVideos.Contains(id) ? id : null;
    }

    /// <summary>The stored form of a link: <c>https://www.youtube.com/watch?v=&lt;id&gt;</c>, or null when it isn't one.</summary>
    public static string? Canonical(string? link) => IdOf(link) is { } id ? WatchUrl(id) : null;

    public static string WatchUrl(string id) => $"https://www.youtube.com/watch?v={id}";

    private static string? QueryValue(string query, string name)
    {
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var at = pair.IndexOf('=');
            if (at > 0 && pair[..at] == name) return Uri.UnescapeDataString(pair[(at + 1)..]);
        }
        return null;
    }
}
