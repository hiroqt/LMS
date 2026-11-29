using System.Buffers.Binary;
using System.Text;

namespace Lms.Api.Tests;

/// <summary>
/// Builds old Office files (.doc, .xls, .ppt) for the tests: a compound file (MS-CFB, version 3,
/// 512-byte sectors) with the streams each format starts with (D-078). Streams under 4,096 bytes go
/// in the mini stream, like real files, so both of the reader's paths are used. Fictional content.
/// </summary>
internal static class OldOfficeFiles
{
    private const uint Free = 0xFFFFFFFF, EndOfChain = 0xFFFFFFFE, FatSector = 0xFFFFFFFD, NoStream = 0xFFFFFFFF;

    /// <summary>A Word 97–2003 document. <paramref name="ident"/> 0xA5DC is Word 6 and 95.</summary>
    public static byte[] Doc(bool password = false, bool macros = false, ushort ident = 0xA5EC)
    {
        var fib = new byte[1472];
        BinaryPrimitives.WriteUInt16LittleEndian(fib, ident);
        BinaryPrimitives.WriteUInt16LittleEndian(fib.AsSpan(2), 0x00C1);
        BinaryPrimitives.WriteUInt16LittleEndian(fib.AsSpan(0x0A), (ushort)(password ? 0x0100 : 0));
        var entries = new List<(string, byte[]?)> { ("WordDocument", fib), ("1Table", new byte[600]) };
        if (macros) entries.AddRange([("Macros", null), ("VBA", null), ("dir", new byte[40])]);
        return Build([.. entries]);
    }

    /// <param name="sheetType">The first sheet's type: 0 a worksheet, 1 Excel 4.0 macros, 6 a VBA module.</param>
    /// <param name="vba">A VBA project storage beside the workbook.</param>
    public static byte[] Xls(bool password = false, byte sheetType = 0, bool vba = false, bool big = true)
    {
        using var book = new MemoryStream();
        void Record(ushort type, byte[] data)
        {
            Span<byte> header = stackalloc byte[4];
            BinaryPrimitives.WriteUInt16LittleEndian(header, type);
            BinaryPrimitives.WriteUInt16LittleEndian(header[2..], (ushort)data.Length);
            book.Write(header);
            book.Write(data);
        }
        Record(0x0809, new byte[16]); // BOF
        if (password) Record(0x002F, new byte[6]); // FILEPASS
        Record(0x0085, [0, 0, 0, 0, 0, sheetType, 6, 0, (byte)'S', (byte)'h', (byte)'e', (byte)'e', (byte)'t', (byte)'1']); // BOUNDSHEET
        Record(0x000A, []); // EOF of the workbook globals
        // A worksheet substream, big enough that the stream lives in regular sectors.
        Record(0x0809, new byte[16]);
        if (big) for (var i = 0; i < 3; i++) Record(0x00FC, new byte[2000]);
        Record(0x000A, []);
        var entries = new List<(string, byte[]?)> { ("Workbook", book.ToArray()) };
        if (vba) entries.AddRange([("_VBA_PROJECT_CUR", null), ("PROJECT", new byte[20])]);
        return Build([.. entries]);
    }

    /// <param name="vba">A VBAInfo container whose atom says the file has macros, as a macro-enabled .ppt has.</param>
    /// <param name="vbaInfoWithoutMacros">A VBAInfo container that says there are none, as LibreOffice writes.</param>
    /// <param name="password">A CryptSession10 container, as an encrypted .ppt has.</param>
    public static byte[] Ppt(bool vba = false, bool password = false, bool vbaInfoWithoutMacros = false)
    {
        static byte[] Record(ushort version, ushort type, byte[] data)
        {
            var bytes = new byte[8 + data.Length];
            BinaryPrimitives.WriteUInt16LittleEndian(bytes, version);
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(2), type);
            BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4), (uint)data.Length);
            data.CopyTo(bytes, 8);
            return bytes;
        }
        var children = new List<byte> { };
        children.AddRange(Record(0x0001, 0x03E9, new byte[40])); // DocumentAtom
        // VBAInfo container and atom: a reference to the VBA storage, fHasMacros, and version 2.
        static byte[] VbaInfo(uint hasMacros)
        {
            var atom = new byte[12];
            BinaryPrimitives.WriteUInt32LittleEndian(atom, 1);
            BinaryPrimitives.WriteUInt32LittleEndian(atom.AsSpan(4), hasMacros);
            BinaryPrimitives.WriteUInt32LittleEndian(atom.AsSpan(8), 2);
            return Record(0x000F, 0x03FF, Record(0x0002, 0x0400, atom));
        }
        if (vba) children.AddRange(VbaInfo(1));
        if (vbaInfoWithoutMacros) children.AddRange(VbaInfo(0));
        var document = Record(0x000F, 0x03E8, [.. children]); // DocumentContainer
        var stream = new List<byte>(document);
        if (password) stream.AddRange(Record(0x000F, 0x2F14, Record(0x0000, 0x0FFF, new byte[16])));
        stream.AddRange(Record(0x0000, 0x0FF5, new byte[20])); // UserEditAtom
        return Build(("PowerPoint Document", [.. stream]), ("Current User", new byte[40]));
    }

    /// <summary>A password-protected .docx: Office stores it as a compound file.</summary>
    public static byte[] EncryptedDocx() => Build(("EncryptionInfo", new byte[200]), ("EncryptedPackage", new byte[5000]));

    /// <summary>A compound file that is no Office document (an Outlook message).</summary>
    public static byte[] OutlookMessage() => Build(("__substg1.0_0037001F", Encoding.Unicode.GetBytes("Hello")), ("__properties_version1.0", new byte[32]));

    /// <summary>A valid header whose FAT sends the directory chain round in a loop.</summary>
    public static byte[] LoopingChain()
    {
        var bytes = Doc();
        // Sector 0 is the FAT; sector 1 the directory. Point the directory's next sector back at itself.
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(512 + 1 * 4), 1);
        return bytes;
    }

    /// <summary>
    /// A version 3 compound file. A null stream is a storage. Every entry hangs off the root in a
    /// chain of right siblings; the reader looks at names, not at the tree.
    /// </summary>
    public static byte[] Build(params (string Name, byte[]? Data)[] entries)
    {
        const int sector = 512;
        // The mini stream: streams under 4,096 bytes, each in 64-byte mini sectors.
        var mini = new MemoryStream();
        var miniFat = new List<uint>();
        var starts = new uint[entries.Length];
        foreach (var (entry, i) in entries.Select((e, i) => (e, i)))
        {
            if (entry.Data is not { Length: > 0 and < 4096 } data) continue;
            starts[i] = (uint)miniFat.Count;
            var count = (data.Length + 63) / 64;
            for (var k = 0; k < count; k++) miniFat.Add(k == count - 1 ? EndOfChain : (uint)(miniFat.Count + 1));
            mini.Write(data);
            mini.Write(new byte[count * 64 - data.Length]);
        }

        var directorySectors = (entries.Length + 1 + 3) / 4;
        var miniFatSectors = (miniFat.Count * 4 + sector - 1) / sector;
        var miniStreamSectors = (int)((mini.Length + sector - 1) / sector);
        var bigSectors = entries.Select(e => e.Data is { Length: >= 4096 } d ? (d.Length + sector - 1) / sector : 0).ToArray();
        var rest = directorySectors + miniFatSectors + miniStreamSectors + bigSectors.Sum();
        var fatSectors = 1;
        while (fatSectors * (sector / 4) < fatSectors + rest) fatSectors++;

        var fat = Enumerable.Repeat(Free, fatSectors * (sector / 4)).ToArray();
        var next = 0u;
        uint Chain(int count)
        {
            if (count == 0) return EndOfChain;
            var first = next;
            for (var k = 0; k < count; k++, next++) fat[next] = k == count - 1 ? EndOfChain : next + 1;
            return first;
        }
        for (var k = 0; k < fatSectors; k++) fat[next++] = FatSector;
        var directoryStart = Chain(directorySectors);
        var miniFatStart = Chain(miniFatSectors);
        var miniStreamStart = Chain(miniStreamSectors);
        for (var i = 0; i < entries.Length; i++) if (bigSectors[i] > 0) starts[i] = Chain(bigSectors[i]);

        var file = new byte[sector * (1 + next)];
        var header = file.AsSpan(0, sector);
        new byte[] { 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1 }.CopyTo(header);
        BinaryPrimitives.WriteUInt16LittleEndian(header[24..], 0x003E);
        BinaryPrimitives.WriteUInt16LittleEndian(header[26..], 3);
        BinaryPrimitives.WriteUInt16LittleEndian(header[28..], 0xFFFE);
        BinaryPrimitives.WriteUInt16LittleEndian(header[30..], 9);
        BinaryPrimitives.WriteUInt16LittleEndian(header[32..], 6);
        BinaryPrimitives.WriteUInt32LittleEndian(header[44..], (uint)fatSectors);
        BinaryPrimitives.WriteUInt32LittleEndian(header[48..], directoryStart);
        BinaryPrimitives.WriteUInt32LittleEndian(header[56..], 4096);
        BinaryPrimitives.WriteUInt32LittleEndian(header[60..], miniFatSectors > 0 ? miniFatStart : EndOfChain);
        BinaryPrimitives.WriteUInt32LittleEndian(header[64..], (uint)miniFatSectors);
        BinaryPrimitives.WriteUInt32LittleEndian(header[68..], EndOfChain);
        for (var k = 0; k < 109; k++) BinaryPrimitives.WriteUInt32LittleEndian(header[(76 + k * 4)..], k < fatSectors ? (uint)k : Free);

        Span<byte> Sector(uint n) => file.AsSpan((int)((n + 1) * sector), sector);
        for (var k = 0; k < fatSectors; k++)
            for (var e = 0; e < sector / 4; e++) BinaryPrimitives.WriteUInt32LittleEndian(Sector((uint)k)[(e * 4)..], fat[k * (sector / 4) + e]);
        void Write(uint start, ReadOnlySpan<byte> data)
        {
            for (var (s, at) = (start, 0); at < data.Length; s = fat[s], at += sector)
                data[at..Math.Min(data.Length, at + sector)].CopyTo(Sector(s));
        }
        var miniFatBytes = new byte[miniFatSectors * sector];
        for (var k = 0; k < miniFat.Count; k++) BinaryPrimitives.WriteUInt32LittleEndian(miniFatBytes.AsSpan(k * 4), miniFat[k]);
        for (var k = miniFat.Count; k < miniFatBytes.Length / 4; k++) BinaryPrimitives.WriteUInt32LittleEndian(miniFatBytes.AsSpan(k * 4), Free);
        if (miniFatSectors > 0) Write(miniFatStart, miniFatBytes);
        if (miniStreamSectors > 0) Write(miniStreamStart, mini.ToArray());
        for (var i = 0; i < entries.Length; i++) if (bigSectors[i] > 0) Write(starts[i], entries[i].Data);

        var directory = new byte[directorySectors * sector];
        void Entry(int index, string name, byte type, uint child, uint right, uint start, long size)
        {
            var raw = directory.AsSpan(index * 128, 128);
            var nameBytes = Encoding.Unicode.GetBytes(name + "\0");
            nameBytes.CopyTo(raw);
            BinaryPrimitives.WriteUInt16LittleEndian(raw[64..], (ushort)nameBytes.Length);
            raw[66] = type;
            raw[67] = 1;
            BinaryPrimitives.WriteUInt32LittleEndian(raw[68..], NoStream);
            BinaryPrimitives.WriteUInt32LittleEndian(raw[72..], right);
            BinaryPrimitives.WriteUInt32LittleEndian(raw[76..], child);
            BinaryPrimitives.WriteUInt32LittleEndian(raw[116..], start);
            BinaryPrimitives.WriteUInt32LittleEndian(raw[120..], (uint)size);
        }
        Entry(0, "Root Entry", 5, entries.Length > 0 ? 1u : NoStream, NoStream, miniStreamSectors > 0 ? miniStreamStart : EndOfChain, mini.Length);
        for (var i = 0; i < entries.Length; i++)
        {
            var (name, data) = entries[i];
            Entry(i + 1, name, data is null ? (byte)1 : (byte)2, NoStream, i + 1 < entries.Length ? (uint)(i + 2) : NoStream,
                data is { Length: > 0 } ? starts[i] : EndOfChain, data?.Length ?? 0);
        }
        Write(directoryStart, directory);
        return file;
    }
}
