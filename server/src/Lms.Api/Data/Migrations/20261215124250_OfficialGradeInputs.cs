using System;
using Microsoft.EntityFrameworkCore.Migrations;
using MySql.EntityFrameworkCore.Metadata;

#nullable disable

namespace Lms.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class OfficialGradeInputs : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "student_no",
                table: "isms_class_students",
                type: "varchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "grade_component",
                table: "coursework",
                type: "varchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "grading_period",
                table: "coursework",
                type: "varchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "grading_period",
                table: "attendance_months",
                type: "varchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "character_scores",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("MySQL:ValueGenerationStrategy", MySQLValueGenerationStrategy.IdentityColumn),
                    class_id = table.Column<string>(type: "varchar(200)", maxLength: 200, nullable: false),
                    student_id = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: false),
                    grading_period = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false),
                    score = table.Column<decimal>(type: "decimal(5,2)", precision: 5, scale: 2, nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    created_by = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    updated_by = table.Column<string>(type: "varchar(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_character_scores", x => x.id);
                    table.ForeignKey(
                        name: "FK_character_scores_isms_classes_class_id",
                        column: x => x.class_id,
                        principalTable: "isms_classes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                })
                .Annotation("MySQL:Charset", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "IX_attendance_months_class_id_year_month_grading_period",
                table: "attendance_months",
                columns: new[] { "class_id", "year", "month", "grading_period" },
                unique: true);

            // After the new index, never before it: the class foreign key needs an index that starts
            // with class_id, so MySQL refuses to drop the only one (error 1553).
            migrationBuilder.DropIndex(
                name: "IX_attendance_months_class_id_year_month",
                table: "attendance_months");

            migrationBuilder.CreateIndex(
                name: "IX_character_scores_class_id_student_id_grading_period",
                table: "character_scores",
                columns: new[] { "class_id", "student_id", "grading_period" },
                unique: true);

            // The component existing work most likely belongs to, by the rule of GradeComponent.Suggest.
            // Other labels, and every grading period, are left for the instructor.
            migrationBuilder.Sql("UPDATE coursework SET grade_component = 'output' WHERE type = 'assignment';");
            migrationBuilder.Sql("UPDATE coursework SET grade_component = 'quiz' WHERE type = 'exam' AND LOWER(TRIM(category)) IN ('quiz', 'long quiz');");
            migrationBuilder.Sql("UPDATE coursework SET grade_component = 'term_exam' WHERE type = 'exam' AND LOWER(TRIM(category)) = 'exam';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "character_scores");

            // Fails while a month has both a Midterm and a Finals record: merge those by hand first.
            migrationBuilder.CreateIndex(
                name: "IX_attendance_months_class_id_year_month",
                table: "attendance_months",
                columns: new[] { "class_id", "year", "month" },
                unique: true);

            migrationBuilder.DropIndex(
                name: "IX_attendance_months_class_id_year_month_grading_period",
                table: "attendance_months");

            migrationBuilder.DropColumn(
                name: "student_no",
                table: "isms_class_students");

            migrationBuilder.DropColumn(
                name: "grade_component",
                table: "coursework");

            migrationBuilder.DropColumn(
                name: "grading_period",
                table: "coursework");

            migrationBuilder.DropColumn(
                name: "grading_period",
                table: "attendance_months");
        }
    }
}
