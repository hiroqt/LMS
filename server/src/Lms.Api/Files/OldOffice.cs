using System.Buffers.Binary;

namespace Lms.Api.Files;

/// <summary>
/// Checks an old Office file (Word 97–2003 .doc, Excel .xls, PowerPoint .ppt) before a class material
/// keeps it (D-078). These formats can carry macros without saying so in their name, so the checks
/// are stricter than for .docx, .xlsx and .pptx: the file must really be a Word, Excel, or PowerPoint
/// document, and it is refused when it holds macros of any kind or is protected with a password
/// (which would also hide macros from the virus scan).
/// </summary>
public static class OldOffice
{
    /// <summary>Streams and storages that hold a VBA project or Word's macros.</summary>
    private static readonly string[] MacroNames = ["Macros", "_VBA_PROJECT_CUR", "_VBA_PROJECT", "VBA"];

    // Excel (BIFF8) records.
    private const ushort XlsFilePass = 0x002F;
    private const ushort XlsEof = 0x000A;
    private const ushort XlsBoundSheet = 0x0085;
    private const ushort XlsBof = 0x0809;

    // PowerPoint records.
    private const ushort PptVbaInfoAtom = 0x0400;
    private const ushort PptCryptSession = 0x2F14;

    /// <param name="content">A compound file (it starts with <see cref="CompoundFile.Signature"/>); read from the start and left open.</param>
    public static Sniffed Inspect(Stream content, CancellationToken ct)
    {
        var file = CompoundFile.Open(content, ct);
        if (file is null) return new(null, FileSniffer.Damaged);
        // A password-protected .docx, .xlsx or .pptx is stored as a compound file too.
        if (file.Has("EncryptionInfo", "EncryptedPackage", "EncryptedSummary")) return new(null, FileSniffer.PasswordProtected);

        if (file.Stream("WordDocument") is { } word) return Word(file, word, ct);
        if ((file.Stream("Workbook") ?? file.Stream("Book")) is { } book) return Excel(file, book, ct);
        if (file.Stream("PowerPoint Document") is { } slides) return PowerPoint(file, slides, ct);
        // Outlook messages, installers, old Works files, and the like.
        return new(null, FileSniffer.NotAcceptedForMaterials);
    }

    private static Sniffed Word(CompoundFile file, CompoundFile.Entry stream, CancellationToken ct)
    {
        if (file.Has(MacroNames)) return new(null, FileSniffer.Macros);
        var bytes = file.Read(stream, FileLimits.MaxFileBytes);
        ct.ThrowIfCancellationRequested();
        // The FIB starts the stream: wIdent (0xA5EC from Word 97, 0xA5DC for Word 6 and 95), then
        // flags at 0x0A where 0x0100 is fEncrypted.
        if (bytes is null || bytes.Length < 32 || BinaryPrimitives.ReadUInt16LittleEndian(bytes) is not (0xA5EC or 0xA5DC)) return new(null, FileSniffer.Damaged);
        if ((BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(0x0A)) & 0x0100) != 0) return new(null, FileSniffer.PasswordProtected);
        return new(FileKind.Doc, null);
    }

    private static Sniffed Excel(CompoundFile file, CompoundFile.Entry stream, CancellationToken ct)
    {
        if (file.Has(MacroNames)) return new(null, FileSniffer.Macros);
        var bytes = file.Read(stream, FileLimits.MaxFileBytes);
        ct.ThrowIfCancellationRequested();
        if (bytes is null || bytes.Length < 4 || BinaryPrimitives.ReadUInt16LittleEndian(bytes) != XlsBof) return new(null, FileSniffer.Damaged);
        // The workbook globals come first and end at the first EOF: a password (FILEPASS) and the
        // list of sheets (BOUNDSHEET) are there. Excel 4.0 macro sheets and VBA module sheets carry
        // macros with no VBA storage at all.
        for (var at = 0; at + 4 <= bytes.Length;)
        {
            var type = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(at));
            var length = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(at + 2));
            var data = at + 4;
            if (data + length > bytes.Length) return new(null, FileSniffer.Damaged);
            if (type == XlsFilePass) return new(null, FileSniffer.PasswordProtected);
            // BOUNDSHEET: position (4 bytes), visibility (1), sheet type (1): 1 = Excel 4.0 macros, 6 = VBA module.
            if (type == XlsBoundSheet && length >= 6 && bytes[data + 5] is 1 or 6) return new(null, FileSniffer.Macros);
            if (type == XlsEof) return new(FileKind.Xls, null);
            at = data + length;
        }
        return new(null, FileSniffer.Damaged);
    }

    private static Sniffed PowerPoint(CompoundFile file, CompoundFile.Entry stream, CancellationToken ct)
    {
        if (file.Has(MacroNames)) return new(null, FileSniffer.Macros);
        var bytes = file.Read(stream, FileLimits.MaxFileBytes);
        ct.ThrowIfCancellationRequested();
        if (bytes is null || bytes.Length < 8) return new(null, FileSniffer.Damaged);
        // Records are an 8-byte header (version and instance, type, length) and their data. A
        // container (version 0xF) holds its children as its data, so stepping into it rather than
        // over it visits every record once. A VBAInfo atom says whether the file holds a VBA project
        // (fHasMacros, after its 4-byte reference): LibreOffice writes one with 0 into files without macros.
        for (var at = 0; at + 8 <= bytes.Length;)
        {
            var version = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(at)) & 0x000F;
            var type = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(at + 2));
            var length = BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(at + 4));
            if (type == PptVbaInfoAtom && version != 0xF && length >= 8 && at + 16 <= bytes.Length
                && BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(at + 12)) != 0) return new(null, FileSniffer.Macros);
            if (type == PptCryptSession) return new(null, FileSniffer.PasswordProtected);
            if (version == 0xF) at += 8;
            else if (length > (uint)(bytes.Length - at - 8)) break; // the rest of the stream is not records
            else at += 8 + (int)length;
        }
        return new(FileKind.Ppt, null);
    }
}
