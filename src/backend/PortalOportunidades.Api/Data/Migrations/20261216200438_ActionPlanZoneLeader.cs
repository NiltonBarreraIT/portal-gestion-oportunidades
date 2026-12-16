using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ActionPlanZoneLeader : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "ZoneLeaderId",
                schema: "commercial",
                table: "PlanAction",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_PlanAction_ZoneLeaderId",
                schema: "commercial",
                table: "PlanAction",
                column: "ZoneLeaderId");

            migrationBuilder.AddForeignKey(
                name: "FK_PlanAction_users_ZoneLeaderId",
                schema: "commercial",
                table: "PlanAction",
                column: "ZoneLeaderId",
                principalSchema: "commercial",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PlanAction_users_ZoneLeaderId",
                schema: "commercial",
                table: "PlanAction");

            migrationBuilder.DropIndex(
                name: "IX_PlanAction_ZoneLeaderId",
                schema: "commercial",
                table: "PlanAction");

            migrationBuilder.DropColumn(
                name: "ZoneLeaderId",
                schema: "commercial",
                table: "PlanAction");
        }
    }
}
