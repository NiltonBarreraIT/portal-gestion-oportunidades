using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddQuoteStatusSynchronization : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "QuoteRemoteChangedAt",
                schema: "commercial",
                table: "opportunities",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "QuoteRemoteVersion",
                schema: "commercial",
                table: "opportunities",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "QuoteStatusReason",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "QuoteUrl",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "quote_status_sync_events",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    OpportunityId = table.Column<long>(type: "bigint", nullable: false),
                    EventId = table.Column<string>(type: "text", nullable: false),
                    RemoteVersion = table.Column<long>(type: "bigint", nullable: false),
                    PreviousStatus = table.Column<string>(type: "text", nullable: true),
                    NewStatus = table.Column<string>(type: "text", nullable: false),
                    SourceStatus = table.Column<string>(type: "text", nullable: false),
                    Reason = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    RemoteChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Source = table.Column<string>(type: "text", nullable: false),
                    Result = table.Column<string>(type: "text", nullable: false),
                    ReceivedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_quote_status_sync_events", x => x.Id);
                    table.ForeignKey(
                        name: "FK_quote_status_sync_events_opportunities_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "commercial",
                        principalTable: "opportunities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_quote_status_sync_events_EventId",
                schema: "commercial",
                table: "quote_status_sync_events",
                column: "EventId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_quote_status_sync_events_OpportunityId_ReceivedAt",
                schema: "commercial",
                table: "quote_status_sync_events",
                columns: new[] { "OpportunityId", "ReceivedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_quote_status_sync_events_OpportunityId_RemoteVersion",
                schema: "commercial",
                table: "quote_status_sync_events",
                columns: new[] { "OpportunityId", "RemoteVersion" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "quote_status_sync_events",
                schema: "commercial");

            migrationBuilder.DropColumn(
                name: "QuoteRemoteChangedAt",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteRemoteVersion",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteStatusReason",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteUrl",
                schema: "commercial",
                table: "opportunities");
        }
    }
}
