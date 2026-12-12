using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOpportunityQuoteRequest : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "QuoteCorrelationId",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "QuoteNumber",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "QuoteRequestId",
                schema: "commercial",
                table: "opportunities",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "QuoteRequestedAt",
                schema: "commercial",
                table: "opportunities",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "QuoteStatus",
                schema: "commercial",
                table: "opportunities",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "QuoteCorrelationId",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteNumber",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteRequestId",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteRequestedAt",
                schema: "commercial",
                table: "opportunities");

            migrationBuilder.DropColumn(
                name: "QuoteStatus",
                schema: "commercial",
                table: "opportunities");
        }
    }
}
