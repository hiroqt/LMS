using Lms.Api.Content;

namespace Lms.Api.Tests;

/// <summary>The YouTube links a material takes (D-101). The client's youtube.test.ts checks the same cases.</summary>
public sealed class YouTubeTests
{
    private const string Id = "Ab3dEf6hIj0";

    [Theory]
    [InlineData("https://www.youtube.com/watch?v=Ab3dEf6hIj0")]
    [InlineData("https://youtube.com/watch?v=Ab3dEf6hIj0&t=42s")]
    [InlineData("https://m.youtube.com/watch?feature=share&v=Ab3dEf6hIj0")]
    [InlineData("http://www.youtube.com/watch?v=Ab3dEf6hIj0&list=PL123")]
    [InlineData("https://youtu.be/Ab3dEf6hIj0")]
    [InlineData("https://youtu.be/Ab3dEf6hIj0?t=42")]
    [InlineData("  https://YOUTU.BE/Ab3dEf6hIj0  ")]
    [InlineData("https://www.youtube.com/shorts/Ab3dEf6hIj0")]
    [InlineData("https://www.youtube.com/live/Ab3dEf6hIj0?si=x")]
    [InlineData("https://www.youtube.com/embed/Ab3dEf6hIj0")]
    [InlineData("https://www.youtube-nocookie.com/embed/Ab3dEf6hIj0?rel=0")]
    public void A_link_to_one_video_gives_its_id_and_the_stored_form(string link)
    {
        Assert.Equal(Id, YouTube.IdOf(link));
        Assert.Equal($"https://www.youtube.com/watch?v={Id}", YouTube.Canonical(link));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Ab3dEf6hIj0")]
    [InlineData("youtube.com/watch?v=Ab3dEf6hIj0")]
    [InlineData("https://vimeo.com/123456")]
    [InlineData("https://example.com/watch?v=Ab3dEf6hIj0")]
    [InlineData("https://youtube.com.example.com/watch?v=Ab3dEf6hIj0")]
    [InlineData("https://www.youtube.com/playlist?list=PL123")]
    [InlineData("https://www.youtube.com/watch?list=PL123")]
    [InlineData("https://www.youtube.com/watch?v=short")]
    [InlineData("https://www.youtube.com/watch?v=Ab3dEf6hIj0x")]
    [InlineData("https://www.youtube.com/watch?v=Ab3dEf6h%22j0")]
    [InlineData("https://www.youtube.com/@channel")]
    // A playlist and a channel's live stream, though each name is 11 characters like an ID.
    [InlineData("https://www.youtube.com/embed/videoseries?list=PL123")]
    [InlineData("https://www.youtube-nocookie.com/embed/videoseries?list=PL123")]
    [InlineData("https://www.youtube.com/embed/live_stream?channel=UC123")]
    // An ID followed by a newline: the ID must end the value.
    [InlineData("https://www.youtube.com/watch?v=Ab3dEf6hIj0%0A")]
    [InlineData("https://youtu.be/Ab3dEf6hIj0/extra")]
    [InlineData("https://www.youtube.com:8443/watch?v=Ab3dEf6hIj0")]
    [InlineData("https://user@www.youtube.com/watch?v=Ab3dEf6hIj0")]
    [InlineData("javascript:alert(1)//youtu.be/Ab3dEf6hIj0")]
    [InlineData("ftp://youtu.be/Ab3dEf6hIj0")]
    public void Anything_else_is_refused(string? link)
    {
        Assert.Null(YouTube.IdOf(link));
        Assert.Null(YouTube.Canonical(link));
    }

    [Fact]
    public void A_link_longer_than_the_limit_is_refused_before_it_is_read() =>
        Assert.Null(YouTube.IdOf($"https://youtu.be/{Id}?pad={new string('a', YouTube.LinkMax)}"));
}
