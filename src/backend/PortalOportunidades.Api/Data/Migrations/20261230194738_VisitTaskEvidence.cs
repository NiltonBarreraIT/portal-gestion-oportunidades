using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class VisitTaskEvidence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "EvidenceId",
                schema: "commercial",
                table: "visit_tasks",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "EvidenceNotApplicable",
                schema: "commercial",
                table: "visit_tasks",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "IX_visit_tasks_EvidenceId",
                schema: "commercial",
                table: "visit_tasks",
                column: "EvidenceId");

            migrationBuilder.AddForeignKey(
                name: "FK_visit_tasks_visit_attachments_EvidenceId",
                schema: "commercial",
                table: "visit_tasks",
                column: "EvidenceId",
                principalSchema: "commercial",
                principalTable: "visit_attachments",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_visit_tasks_visit_attachments_EvidenceId",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropIndex(
                name: "IX_visit_tasks_EvidenceId",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "EvidenceId",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "EvidenceNotApplicable",
                schema: "commercial",
                table: "visit_tasks");
        }
    }
}
