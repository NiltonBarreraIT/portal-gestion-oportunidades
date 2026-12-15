using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class VisitPlanActions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "VisitId",
                schema: "commercial",
                table: "AssignmentEntry",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "VisitActionLink",
                schema: "commercial",
                columns: table => new
                {
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    AssignmentId = table.Column<long>(type: "bigint", nullable: false),
                    Progress = table.Column<int>(type: "integer", nullable: true),
                    Comment = table.Column<string>(type: "text", nullable: true),
                    AttachmentId = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VisitActionLink", x => new { x.VisitId, x.AssignmentId });
                    table.ForeignKey(
                        name: "FK_VisitActionLink_PlanAssignment_AssignmentId",
                        column: x => x.AssignmentId,
                        principalSchema: "commercial",
                        principalTable: "PlanAssignment",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_VisitActionLink_visit_attachments_AttachmentId",
                        column: x => x.AttachmentId,
                        principalSchema: "commercial",
                        principalTable: "visit_attachments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_VisitActionLink_visits_VisitId",
                        column: x => x.VisitId,
                        principalSchema: "commercial",
                        principalTable: "visits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_VisitActionLink_AssignmentId",
                schema: "commercial",
                table: "VisitActionLink",
                column: "AssignmentId");

            migrationBuilder.CreateIndex(
                name: "IX_VisitActionLink_AttachmentId",
                schema: "commercial",
                table: "VisitActionLink",
                column: "AttachmentId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "VisitActionLink",
                schema: "commercial");

            migrationBuilder.DropColumn(
                name: "VisitId",
                schema: "commercial",
                table: "AssignmentEntry");
        }
    }
}
