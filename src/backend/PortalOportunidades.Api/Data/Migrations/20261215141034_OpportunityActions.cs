using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class OpportunityActions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "OpportunityActionLink",
                schema: "commercial",
                columns: table => new
                {
                    OpportunityId = table.Column<long>(type: "bigint", nullable: false),
                    AssignmentId = table.Column<long>(type: "bigint", nullable: false),
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    LinkedById = table.Column<long>(type: "bigint", nullable: false),
                    LinkedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OpportunityActionLink", x => new { x.OpportunityId, x.AssignmentId });
                    table.ForeignKey(
                        name: "FK_OpportunityActionLink_VisitActionLink_VisitId_AssignmentId",
                        columns: x => new { x.VisitId, x.AssignmentId },
                        principalSchema: "commercial",
                        principalTable: "VisitActionLink",
                        principalColumns: new[] { "VisitId", "AssignmentId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OpportunityActionLink_opportunities_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "commercial",
                        principalTable: "opportunities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_OpportunityActionLink_AssignmentId",
                schema: "commercial",
                table: "OpportunityActionLink",
                column: "AssignmentId");

            migrationBuilder.CreateIndex(
                name: "IX_OpportunityActionLink_VisitId_AssignmentId",
                schema: "commercial",
                table: "OpportunityActionLink",
                columns: new[] { "VisitId", "AssignmentId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OpportunityActionLink",
                schema: "commercial");
        }
    }
}
