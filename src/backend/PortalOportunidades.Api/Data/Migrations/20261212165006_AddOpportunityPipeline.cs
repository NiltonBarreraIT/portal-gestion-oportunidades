using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOpportunityPipeline : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "FollowUpAt",
                schema: "commercial",
                table: "opportunities",
                type: "timestamp with time zone",
                nullable: false,
                defaultValueSql: "CURRENT_TIMESTAMP + INTERVAL '7 days'");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "FollowUpNotifiedAt",
                schema: "commercial",
                table: "opportunities",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "NextAction",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: false,
                defaultValue: "Definir próximo paso comercial");

            migrationBuilder.AddColumn<string>(
                name: "OutcomeReason",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "UpdatedAt",
                schema: "commercial",
                table: "opportunities",
                type: "timestamp with time zone",
                nullable: false,
                defaultValueSql: "CURRENT_TIMESTAMP");

            migrationBuilder.AddColumn<long>(
                name: "Version",
                schema: "commercial",
                table: "opportunities",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.CreateTable(
                name: "opportunity_stage_history",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    OpportunityId = table.Column<long>(type: "bigint", nullable: false),
                    FromStage = table.Column<int>(type: "integer", nullable: false),
                    ToStage = table.Column<int>(type: "integer", nullable: false),
                    NextAction = table.Column<string>(type: "text", nullable: false),
                    FollowUpAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: true),
                    ChangedById = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_opportunity_stage_history", x => x.Id);
                    table.CheckConstraint("CK_opportunity_stage_history_NextAction_length", "length(\"NextAction\") BETWEEN 1 AND 500");
                    table.CheckConstraint("CK_opportunity_stage_history_Reason_length", "\"Reason\" IS NULL OR length(\"Reason\") <= 2000");
                    table.ForeignKey(
                        name: "FK_opportunity_stage_history_opportunities_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "commercial",
                        principalTable: "opportunities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_opportunity_stage_history_users_ChangedById",
                        column: x => x.ChangedById,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_opportunities_SellerId_Stage_FollowUpAt",
                schema: "commercial",
                table: "opportunities",
                columns: new[] { "SellerId", "Stage", "FollowUpAt" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_opportunities_NextAction_length",
                schema: "commercial",
                table: "opportunities",
                sql: "length(\"NextAction\") BETWEEN 1 AND 500");

            migrationBuilder.AddCheckConstraint(
                name: "CK_opportunities_OutcomeReason_length",
                schema: "commercial",
                table: "opportunities",
                sql: "\"OutcomeReason\" IS NULL OR length(\"OutcomeReason\") <= 2000");

            migrationBuilder.CreateIndex(
                name: "IX_opportunity_stage_history_ChangedById",
                schema: "commercial",
                table: "opportunity_stage_history",
                column: "ChangedById");

            migrationBuilder.CreateIndex(
                name: "IX_opportunity_stage_history_OpportunityId_CreatedAt_Id",
                schema: "commercial",
                table: "opportunity_stage_history",
                columns: new[] { "OpportunityId", "CreatedAt", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "opportunity_stage_history",
                schema: "commercial");

            migrationBuilder.DropIndex(
                name: "IX_opportunities_SellerId_Stage_FollowUpAt",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropCheckConstraint(
                name: "CK_opportunities_NextAction_length",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropCheckConstraint(
                name: "CK_opportunities_OutcomeReason_length",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "FollowUpAt",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "FollowUpNotifiedAt",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "NextAction",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "OutcomeReason",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "UpdatedAt",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "Version",
                schema: "commercial",
                table: "opportunities");
        }
    }
}
