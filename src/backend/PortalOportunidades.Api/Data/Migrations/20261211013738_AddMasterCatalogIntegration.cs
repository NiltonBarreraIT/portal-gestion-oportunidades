using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMasterCatalogIntegration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "ExternalId",
                schema: "commercial",
                table: "contacts",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ExternalId",
                schema: "commercial",
                table: "clients",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "client_portfolios",
                schema: "commercial",
                columns: table => new
                {
                    ClientId = table.Column<long>(type: "bigint", nullable: false),
                    SellerId = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_client_portfolios", x => new { x.ClientId, x.SellerId });
                    table.ForeignKey(
                        name: "FK_client_portfolios_clients_ClientId",
                        column: x => x.ClientId,
                        principalSchema: "commercial",
                        principalTable: "clients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_client_portfolios_users_SellerId",
                        column: x => x.SellerId,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_contacts_ExternalId",
                schema: "commercial",
                table: "contacts",
                column: "ExternalId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_clients_ExternalId",
                schema: "commercial",
                table: "clients",
                column: "ExternalId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_client_portfolios_SellerId",
                schema: "commercial",
                table: "client_portfolios",
                column: "SellerId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "client_portfolios",
                schema: "commercial");

            migrationBuilder.DropIndex(
                name: "IX_contacts_ExternalId",
                schema: "commercial",
                table: "contacts");

            migrationBuilder.DropIndex(
                name: "IX_clients_ExternalId",
                schema: "commercial",
                table: "clients");

            migrationBuilder.DropColumn(
                name: "ExternalId",
                schema: "commercial",
                table: "contacts");

            migrationBuilder.DropColumn(
                name: "ExternalId",
                schema: "commercial",
                table: "clients");
        }
    }
}
