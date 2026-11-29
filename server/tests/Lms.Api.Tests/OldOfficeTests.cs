using Lms.Api.Files;

namespace Lms.Api.Tests;

/// <summary>Old Office files for class materials (D-078): what they are, and what refuses them.</summary>
public sealed class OldOfficeTests
{
    private static Sniffed Material(byte[] bytes, string name) => FileSniffer.Detect(new MemoryStream(bytes), name, CancellationToken.None, oldOffice: true);

    [Fact]
    public void Word_Excel_and_PowerPoint_97_2003_files_are_what_they_say()
    {
        Assert.Equal(FileKind.Doc, Material(OldOfficeFiles.Doc(), "notes.doc").Kind);
        Assert.Equal(FileKind.Doc, Material(OldOfficeFiles.Doc(ident: 0xA5DC), "old-notes.doc").Kind);
        Assert.Equal(FileKind.Xls, Material(OldOfficeFiles.Xls(), "grades.xls").Kind);
        Assert.Equal(FileKind.Xls, Material(OldOfficeFiles.Xls(big: false), "small.xls").Kind);
        Assert.Equal(FileKind.Ppt, Material(OldOfficeFiles.Ppt(), "lecture.ppt").Kind);
        // A VBAInfo record whose flag says "no macros" is not refused: a macro-free .ppt saved by
        // LibreOffice was refused in CI when any VBAInfo record counted as macros.
        Assert.Equal(FileKind.Ppt, Material(OldOfficeFiles.Ppt(vbaInfoWithoutMacros: true), "lecture.ppt").Kind);
        Assert.Equal("word", FileKind.TypeOf("application/msword"));
        Assert.Equal("excel", FileKind.TypeOf("application/vnd.ms-excel"));
        Assert.Equal("powerpoint", FileKind.TypeOf("application/vnd.ms-powerpoint"));
    }

    [Fact]
    public void Macros_of_every_kind_are_refused()
    {
        Assert.Equal(FileSniffer.Macros, Material(OldOfficeFiles.Doc(macros: true), "notes.doc").Refusal);
        Assert.Equal(FileSniffer.Macros, Material(OldOfficeFiles.Xls(vba: true), "grades.xls").Refusal);
        Assert.Equal(FileSniffer.Macros, Material(OldOfficeFiles.Xls(sheetType: 1), "grades.xls").Refusal); // Excel 4.0 macro sheet
        Assert.Equal(FileSniffer.Macros, Material(OldOfficeFiles.Xls(sheetType: 6), "grades.xls").Refusal); // VBA module sheet
        Assert.Equal(FileSniffer.Macros, Material(OldOfficeFiles.Ppt(vba: true), "lecture.ppt").Refusal);
    }

    [Fact]
    public void Password_protected_files_are_refused_since_nothing_inside_can_be_checked()
    {
        Assert.Equal(FileSniffer.PasswordProtected, Material(OldOfficeFiles.Doc(password: true), "notes.doc").Refusal);
        Assert.Equal(FileSniffer.PasswordProtected, Material(OldOfficeFiles.Xls(password: true), "grades.xls").Refusal);
        Assert.Equal(FileSniffer.PasswordProtected, Material(OldOfficeFiles.Ppt(password: true), "lecture.ppt").Refusal);
        Assert.Equal(FileSniffer.PasswordProtected, Material(OldOfficeFiles.EncryptedDocx(), "notes.docx").Refusal);
    }

    [Fact]
    public void Other_compound_files_damaged_ones_and_wrong_names_are_refused()
    {
        Assert.Equal(FileSniffer.NotAcceptedForMaterials, Material(OldOfficeFiles.OutlookMessage(), "mail.doc").Refusal);
        Assert.Equal(FileSniffer.Damaged, Material(TestFiles.OldOffice(), "notes.doc").Refusal); // a header and nothing else
        Assert.Equal(FileSniffer.Damaged, Material(OldOfficeFiles.LoopingChain(), "notes.doc").Refusal);
        var cut = OldOfficeFiles.Xls();
        Assert.Equal(FileSniffer.Damaged, Material(cut[..(cut.Length - 1500)], "grades.xls").Refusal);
        Assert.Equal("This file is an Excel 97–2003 workbook, but its name ends in \".doc\". Rename it to end in .xls and add it again.", Material(OldOfficeFiles.Xls(), "grades.doc").Refusal);
    }

    [Fact]
    public void Assignments_still_refuse_old_Office_files()
    {
        Assert.Equal(FileSniffer.OldOffice, FileSniffer.Detect(new MemoryStream(OldOfficeFiles.Doc()), "notes.doc", CancellationToken.None).Refusal);
        Assert.Equal(FileSniffer.NotAccepted, FileSniffer.Detect(new MemoryStream(TestFiles.Program()), "notes.pdf", CancellationToken.None).Refusal);
        Assert.Equal(FileSniffer.NotAcceptedForMaterials, Material(TestFiles.Program(), "notes.pdf").Refusal);
    }

    [Fact]
    public void Random_bytes_after_the_signature_never_throw()
    {
        var random = new Random(78);
        for (var i = 0; i < 300; i++)
        {
            var bytes = OldOfficeFiles.Doc();
            // Damage a few bytes anywhere in the file, header included.
            for (var k = 0; k < 6; k++) bytes[8 + random.Next(bytes.Length - 8)] = (byte)random.Next(256);
            var sniffed = Material(bytes, "notes.doc");
            Assert.True(sniffed.Kind == FileKind.Doc || sniffed.Refusal is not null);
        }
    }
}
