using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class UserPlanObjectives : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "UserPlanObjectives",
                schema: "commercial",
                columns: table => new
                {
                    DirectoryUserId = table.Column<long>(type: "bigint", nullable: false),
                    Year = table.Column<int>(type: "integer", nullable: false),
                    Strategies = table.Column<string>(type: "text", nullable: false),
                    Metrics = table.Column<string>(type: "text", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserPlanObjectives", x => new { x.DirectoryUserId, x.Year });
                    table.ForeignKey(
                        name: "FK_UserPlanObjectives_directory_users_DirectoryUserId",
                        column: x => x.DirectoryUserId,
                        principalSchema: "commercial",
                        principalTable: "directory_users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "UserPlanObjectives",
                schema: "commercial");
        }
    }
}
