using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddIntegrationOutbox : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "QuoteLastError",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "integration_outbox",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    OpportunityId = table.Column<long>(type: "bigint", nullable: false),
                    PayloadJson = table.Column<string>(type: "text", nullable: false),
                    IdempotencyKey = table.Column<string>(type: "text", nullable: false),
                    CorrelationId = table.Column<string>(type: "text", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Attempts = table.Column<int>(type: "integer", nullable: false),
                    NextAttemptAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LastErrorCode = table.Column<string>(type: "text", nullable: true),
                    LastError = table.Column<string>(type: "text", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_integration_outbox", x => x.Id);
                    table.CheckConstraint("CK_integration_outbox_CorrelationId_length", "length(\"CorrelationId\") BETWEEN 1 AND 100");
                    table.CheckConstraint("CK_integration_outbox_IdempotencyKey_length", "length(\"IdempotencyKey\") BETWEEN 1 AND 200");
                    table.ForeignKey(
                        name: "FK_integration_outbox_opportunities_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "commercial",
                        principalTable: "opportunities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_integration_outbox_IdempotencyKey",
                schema: "commercial",
                table: "integration_outbox",
                column: "IdempotencyKey",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_integration_outbox_OpportunityId",
                schema: "commercial",
                table: "integration_outbox",
                column: "OpportunityId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_integration_outbox_Status_NextAttemptAt",
                schema: "commercial",
                table: "integration_outbox",
                columns: new[] { "Status", "NextAttemptAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "integration_outbox",
                schema: "commercial");

            migrationBuilder.DropColumn(
                name: "QuoteLastError",
                schema: "commercial",
                table: "opportunities");
        }
    }
}
