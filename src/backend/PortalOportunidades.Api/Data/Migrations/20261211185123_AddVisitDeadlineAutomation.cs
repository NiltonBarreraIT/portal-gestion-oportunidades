using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddVisitDeadlineAutomation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DeduplicationKey",
                schema: "commercial",
                table: "email_outbox",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_email_outbox_DeduplicationKey",
                schema: "commercial",
                table: "email_outbox",
                column: "DeduplicationKey",
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_email_outbox_DeduplicationKey_length",
                schema: "commercial",
                table: "email_outbox",
                sql: "\"DeduplicationKey\" IS NULL OR length(\"DeduplicationKey\") <= 200");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_email_outbox_DeduplicationKey",
                schema: "commercial",
                table: "email_outbox");

            migrationBuilder.DropCheckConstraint(
                name: "CK_email_outbox_DeduplicationKey_length",
                schema: "commercial",
                table: "email_outbox");

            migrationBuilder.DropColumn(
                name: "DeduplicationKey",
                schema: "commercial",
                table: "email_outbox");
        }
    }
}
