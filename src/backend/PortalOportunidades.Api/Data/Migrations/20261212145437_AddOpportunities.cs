using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOpportunities : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "opportunities",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    ClientId = table.Column<long>(type: "bigint", nullable: false),
                    ContactId = table.Column<long>(type: "bigint", nullable: true),
                    SellerId = table.Column<long>(type: "bigint", nullable: false),
                    CreatedById = table.Column<long>(type: "bigint", nullable: false),
                    Title = table.Column<string>(type: "text", nullable: false),
                    Description = table.Column<string>(type: "text", nullable: false),
                    Needs = table.Column<string>(type: "text", nullable: false),
                    EstimatedAmount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    Priority = table.Column<int>(type: "integer", nullable: false),
                    EstimatedCloseDate = table.Column<DateOnly>(type: "date", nullable: true),
                    Stage = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_opportunities", x => x.Id);
                    table.CheckConstraint("CK_opportunities_Description_length", "length(\"Description\") BETWEEN 1 AND 8000");
                    table.CheckConstraint("CK_opportunities_EstimatedAmount", "\"EstimatedAmount\" IS NULL OR \"EstimatedAmount\" >= 0");
                    table.CheckConstraint("CK_opportunities_Needs_length", "length(\"Needs\") <= 8000");
                    table.CheckConstraint("CK_opportunities_Title_length", "length(\"Title\") BETWEEN 1 AND 200");
                    table.ForeignKey(
                        name: "FK_opportunities_clients_ClientId",
                        column: x => x.ClientId,
                        principalSchema: "commercial",
                        principalTable: "clients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_opportunities_contacts_ContactId",
                        column: x => x.ContactId,
                        principalSchema: "commercial",
                        principalTable: "contacts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_opportunities_users_CreatedById",
                        column: x => x.CreatedById,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_opportunities_users_SellerId",
                        column: x => x.SellerId,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_opportunities_visits_VisitId",
                        column: x => x.VisitId,
                        principalSchema: "commercial",
                        principalTable: "visits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "opportunity_attachments",
                schema: "commercial",
                columns: table => new
                {
                    OpportunityId = table.Column<long>(type: "bigint", nullable: false),
                    VisitAttachmentId = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_opportunity_attachments", x => new { x.OpportunityId, x.VisitAttachmentId });
                    table.ForeignKey(
                        name: "FK_opportunity_attachments_opportunities_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "commercial",
                        principalTable: "opportunities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_opportunity_attachments_visit_attachments_VisitAttachmentId",
                        column: x => x.VisitAttachmentId,
                        principalSchema: "commercial",
                        principalTable: "visit_attachments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_ClientId",
                schema: "commercial",
                table: "opportunities",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_ContactId",
                schema: "commercial",
                table: "opportunities",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_CreatedById",
                schema: "commercial",
                table: "opportunities",
                column: "CreatedById");

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_SellerId",
                schema: "commercial",
                table: "opportunities",
                column: "SellerId");

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_Stage_EstimatedCloseDate",
                schema: "commercial",
                table: "opportunities",
                columns: new[] { "Stage", "EstimatedCloseDate" });

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_VisitId",
                schema: "commercial",
                table: "opportunities",
                column: "VisitId");

            migrationBuilder.CreateIndex(
                name: "IX_opportunity_attachments_VisitAttachmentId",
                schema: "commercial",
                table: "opportunity_attachments",
                column: "VisitAttachmentId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "opportunity_attachments",
                schema: "commercial");

            migrationBuilder.DropTable(
                name: "opportunities",
                schema: "commercial");
        }
    }
}
