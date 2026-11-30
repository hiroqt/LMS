using System.Buffers.Binary;
using System.Text;

namespace Lms.Api.Files;

/// <summary>
/// Reads the compound file format (MS-CFB) that old Office files (.doc, .xls, .ppt) are stored in:
/// a small file system of storages (folders) and streams (files) inside one file (D-078). Only what
/// the upload checks need: the names of every entry, and the bytes of a stream. The input is
/// untrusted, so every sector number, chain, and size is checked, and a damaged file is null, never
/// an exception.
/// </summary>
public sealed class CompoundFile
{
    public enum EntryType : byte { Storage = 1, Stream = 2, Root = 5 }

    public sealed record Entry(string Name, EntryType Type, uint Start, long Size);

    public static ReadOnlySpan<byte> Signature => [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

    private const uint EndOfChain = 0xFFFFFFFE;
    private const uint MaxRegularSector = 0xFFFFFFFA;
    private const int HeaderDifatCount = 109;
    /// <summary>Uploads are at most 25 MB; anything far bigger is not read.</summary>
    private const long MaxBytes = 64L * 1024 * 1024;
    private const int MaxEntries = 20_000;

    private readonly byte[] _data;
    private readonly int _sectorSize;
    private readonly uint[] _fat;
    private readonly uint[] _miniFat;
    private readonly byte[] _miniStream;
    private readonly uint _miniCutoff;

    public IReadOnlyList<Entry> Entries { get; }

    private CompoundFile(byte[] data, int sectorSize, uint[] fat, uint[] miniFat, byte[] miniStream, uint miniCutoff, List<Entry> entries)
    {
        _data = data;
        _sectorSize = sectorSize;
        _fat = fat;
        _miniFat = miniFat;
        _miniStream = miniStream;
        _miniCutoff = miniCutoff;
        Entries = entries;
    }

    /// <summary>The compound file in <paramref name="content"/>, or null when it is not one or is damaged.</summary>
    /// <param name="content">Seekable; read from the start and left open.</param>
    public static CompoundFile? Open(Stream content, CancellationToken ct)
    {
        if (content.Length is < 512 or > MaxBytes) return null;
        var data = new byte[content.Length];
        content.Position = 0;
        content.ReadExactly(data);
        ct.ThrowIfCancellationRequested();
        try
        {
            return Parse(data);
        }
        catch (Exception e) when (e is ArgumentException or IndexOutOfRangeException or OverflowException)
        {
            return null;
        }
    }

    private static CompoundFile? Parse(byte[] data)
    {
        var header = data.AsSpan(0, 512);
        if (!header.StartsWith(Signature) || U16(header, 28) != 0xFFFE) return null;
        var major = U16(header, 26);
        var shift = U16(header, 30);
        if (!((major == 3 && shift == 9) || (major == 4 && shift == 12)) || U16(header, 32) != 6) return null;
        var sectorSize = 1 << shift;
        var perSector = sectorSize / 4;
        var sectorCount = (data.LongLength - sectorSize + sectorSize - 1) / sectorSize;
        if (sectorCount <= 0) return null;

        // Where the FAT sectors are: 109 in the header, the rest in a chain of DIFAT sectors.
        var fatSectorCount = U32(header, 44);
        if (fatSectorCount == 0 || fatSectorCount > sectorCount) return null;
        var fatSectors = new List<uint>((int)fatSectorCount);
        for (var i = 0; i < HeaderDifatCount && fatSectors.Count < fatSectorCount; i++) fatSectors.Add(U32(header, 76 + i * 4));
        var difat = U32(header, 68);
        for (var hops = 0; fatSectors.Count < fatSectorCount; hops++)
        {
            if (difat > MaxRegularSector || difat >= sectorCount || hops > sectorCount) return null;
            var sector = SectorSpan(data, sectorSize, difat);
            for (var i = 0; i < perSector - 1 && fatSectors.Count < fatSectorCount; i++) fatSectors.Add(U32(sector, i * 4));
            difat = U32(sector, (perSector - 1) * 4);
        }

        var fat = new uint[fatSectors.Count * perSector];
        for (var s = 0; s < fatSectors.Count; s++)
        {
            if (fatSectors[s] >= sectorCount) return null;
            var sector = SectorSpan(data, sectorSize, fatSectors[s]);
            for (var i = 0; i < perSector; i++) fat[s * perSector + i] = U32(sector, i * 4);
        }

        var directory = ReadChain(data, sectorSize, fat, U32(header, 48), sectorCount, long.MaxValue);
        if (directory is null || directory.Length < 128) return null;
        var entries = new List<Entry>();
        for (var at = 0; at + 128 <= directory.Length && entries.Count < MaxEntries; at += 128)
        {
            var raw = directory.AsSpan(at, 128);
            var type = raw[66];
            if (type is not (1 or 2 or 5)) continue;
            var nameBytes = U16(raw, 64);
            if (nameBytes is < 2 or > 64 || nameBytes % 2 != 0) return null;
            var name = Encoding.Unicode.GetString(raw[..(nameBytes - 2)]);
            // Version 3 files keep only the low 32 bits of a size; the high half may hold anything.
            var size = major == 3 ? U32(raw, 120) : (long)BinaryPrimitives.ReadUInt64LittleEndian(raw[120..]);
            if (size < 0 || size > data.LongLength * 8) return null;
            entries.Add(new Entry(name, (EntryType)type, U32(raw, 116), size));
        }
        if (entries.Count == 0 || entries[0].Type != EntryType.Root) return null;

        // Small streams live in the mini stream (the root's own stream), in 64-byte sectors.
        var miniCutoff = U32(header, 56);
        var root = entries[0];
        var miniStream = root.Size == 0 ? [] : ReadChain(data, sectorSize, fat, root.Start, sectorCount, root.Size);
        if (miniStream is null) return null;
        uint[] miniFat = [];
        if (U32(header, 64) > 0)
        {
            var bytes = ReadChain(data, sectorSize, fat, U32(header, 60), sectorCount, long.MaxValue);
            if (bytes is null) return null;
            miniFat = new uint[bytes.Length / 4];
            for (var i = 0; i < miniFat.Length; i++) miniFat[i] = U32(bytes, i * 4);
        }
        return new CompoundFile(data, sectorSize, fat, miniFat, miniStream, miniCutoff, entries);
    }

    /// <summary>The first stream named <paramref name="name"/> (any letter case), or null.</summary>
    public Entry? Stream(string name) =>
        Entries.FirstOrDefault(e => e.Type == EntryType.Stream && string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase));

    /// <summary>Whether any storage or stream has one of these names (any letter case).</summary>
    public bool Has(params string[] names) =>
        Entries.Any(e => names.Contains(e.Name, StringComparer.OrdinalIgnoreCase));

    /// <summary>A stream's bytes, or null when its chain is damaged or it is larger than <paramref name="maxBytes"/>.</summary>
    public byte[]? Read(Entry entry, long maxBytes)
    {
        if (entry.Type != EntryType.Stream || entry.Size > maxBytes) return null;
        if (entry.Size == 0) return [];
        if (entry.Size >= _miniCutoff)
        {
            var sectorCount = (_data.LongLength - _sectorSize + _sectorSize - 1) / _sectorSize;
            return ReadChain(_data, _sectorSize, _fat, entry.Start, sectorCount, entry.Size);
        }
        // A mini stream chain: 64-byte sectors inside the mini stream, linked by the mini FAT.
        var result = new byte[entry.Size];
        var written = 0L;
        var sector = entry.Start;
        for (var hops = 0; written < entry.Size; hops++)
        {
            if (sector >= _miniFat.Length || hops > _miniFat.Length) return null;
            var at = (long)sector * 64;
            var take = (int)Math.Min(64, entry.Size - written);
            if (at + take > _miniStream.LongLength) return null;
            Array.Copy(_miniStream, at, result, written, take);
            written += take;
            sector = _miniFat[sector];
        }
        return result;
    }

    /// <summary>
    /// The bytes of a sector chain, cut to <paramref name="size"/> (long.MaxValue: the whole chain).
    /// Null when the chain points outside the file, loops, or ends before <paramref name="size"/>.
    /// </summary>
    private static byte[]? ReadChain(byte[] data, int sectorSize, uint[] fat, uint start, long sectorCount, long size)
    {
        using var buffer = new MemoryStream();
        var sector = start;
        for (var hops = 0L; sector != EndOfChain; hops++)
        {
            if (sector > MaxRegularSector || sector >= sectorCount || sector >= fat.Length || hops > sectorCount) return null;
            var at = (long)(sector + 1) * sectorSize;
            var take = (int)Math.Min(sectorSize, data.LongLength - at);
            if (take <= 0) return null;
            buffer.Write(data, (int)at, take);
            if (buffer.Length >= size) break;
            sector = fat[sector];
        }
        if (size != long.MaxValue && buffer.Length < size) return null;
        var bytes = buffer.ToArray();
        return size != long.MaxValue && bytes.LongLength > size ? bytes[..(int)size] : bytes;
    }

    private static ReadOnlySpan<byte> SectorSpan(byte[] data, int sectorSize, uint sector)
    {
        var at = (long)(sector + 1) * sectorSize;
        if (at + sectorSize > data.LongLength) throw new ArgumentException("A sector lies past the end of the file.");
        return data.AsSpan((int)at, sectorSize);
    }

    private static ushort U16(ReadOnlySpan<byte> bytes, int at) => BinaryPrimitives.ReadUInt16LittleEndian(bytes[at..]);
    private static uint U32(ReadOnlySpan<byte> bytes, int at) => BinaryPrimitives.ReadUInt32LittleEndian(bytes[at..]);
}
