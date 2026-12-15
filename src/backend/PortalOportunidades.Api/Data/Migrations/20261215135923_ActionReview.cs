using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ActionReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "State",
                schema: "commercial",
                table: "PlanAssignment",
                type: "text",
                nullable: false,
                defaultValue: "open");

            // Los cierres previos ya eran definitivos.
            migrationBuilder.Sql("""
                UPDATE commercial."PlanAssignment" SET "State" = 'approved' WHERE "Progress" = 100;
                """);

            migrationBuilder.AddColumn<long>(
                name: "ActorId",
                schema: "commercial",
                table: "AssignmentEntry",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PreviousState",
                schema: "commercial",
                table: "AssignmentEntry",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "State",
                schema: "commercial",
                table: "AssignmentEntry",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "State",
                schema: "commercial",
                table: "PlanAssignment");

            migrationBuilder.DropColumn(
                name: "ActorId",
                schema: "commercial",
                table: "AssignmentEntry");

            migrationBuilder.DropColumn(
                name: "PreviousState",
                schema: "commercial",
                table: "AssignmentEntry");

            migrationBuilder.DropColumn(
                name: "State",
                schema: "commercial",
                table: "AssignmentEntry");
        }
    }
}
