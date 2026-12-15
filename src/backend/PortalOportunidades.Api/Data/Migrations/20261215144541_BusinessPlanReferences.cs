using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class BusinessPlanReferences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "BusinessReferences",
                schema: "commercial",
                table: "Plans",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BusinessReferences",
                schema: "commercial",
                table: "Plans");
        }
    }
}
