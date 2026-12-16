using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ActionPlanHorizon : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "HorizonDays",
                schema: "commercial",
                table: "PlanAction",
                type: "integer",
                nullable: false,
                defaultValue: 30);

            migrationBuilder.AddCheckConstraint(
                name: "CK_PlanAction_HorizonDays",
                schema: "commercial",
                table: "PlanAction",
                sql: "\"HorizonDays\" IN (30, 60, 90)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_PlanAction_HorizonDays",
                schema: "commercial",
                table: "PlanAction");

            migrationBuilder.DropColumn(
                name: "HorizonDays",
                schema: "commercial",
                table: "PlanAction");
        }
    }
}
