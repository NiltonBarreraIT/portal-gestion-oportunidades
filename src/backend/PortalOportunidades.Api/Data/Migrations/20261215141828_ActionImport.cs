using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ActionImport : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ImportCode",
                schema: "commercial",
                table: "Plans",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ImportDigest",
                schema: "commercial",
                table: "Plans",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SourceKey",
                schema: "commercial",
                table: "PlanAction",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Plans_ImportCode",
                schema: "commercial",
                table: "Plans",
                column: "ImportCode",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Plans_ImportCode",
                schema: "commercial",
                table: "Plans");

            migrationBuilder.DropColumn(
                name: "ImportCode",
                schema: "commercial",
                table: "Plans");

            migrationBuilder.DropColumn(
                name: "ImportDigest",
                schema: "commercial",
                table: "Plans");

            migrationBuilder.DropColumn(
                name: "SourceKey",
                schema: "commercial",
                table: "PlanAction");
        }
    }
}
