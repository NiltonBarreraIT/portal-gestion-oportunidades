using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class PlanClientPortfolio : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "ClientId",
                schema: "commercial",
                table: "PlanAction",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_PlanAction_ClientId",
                schema: "commercial",
                table: "PlanAction",
                column: "ClientId");

            migrationBuilder.AddForeignKey(
                name: "FK_PlanAction_clients_ClientId",
                schema: "commercial",
                table: "PlanAction",
                column: "ClientId",
                principalSchema: "commercial",
                principalTable: "clients",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PlanAction_clients_ClientId",
                schema: "commercial",
                table: "PlanAction");

            migrationBuilder.DropIndex(
                name: "IX_PlanAction_ClientId",
                schema: "commercial",
                table: "PlanAction");

            migrationBuilder.DropColumn(
                name: "ClientId",
                schema: "commercial",
                table: "PlanAction");
        }
    }
}
