using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddVisitAttendees : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "directory_users",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ExternalId = table.Column<long>(type: "bigint", nullable: false),
                    DisplayName = table.Column<string>(type: "text", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    Phone = table.Column<string>(type: "text", nullable: true),
                    Role = table.Column<string>(type: "text", nullable: true),
                    AccessRole = table.Column<string>(type: "text", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    AppUserId = table.Column<long>(type: "bigint", nullable: true),
                    SyncedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_directory_users", x => x.Id);
                    table.ForeignKey(
                        name: "FK_directory_users_users_AppUserId",
                        column: x => x.AppUserId,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "visit_attendees",
                schema: "commercial",
                columns: table => new
                {
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    DirectoryUserId = table.Column<long>(type: "bigint", nullable: false),
                    AddedById = table.Column<long>(type: "bigint", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_visit_attendees", x => new { x.VisitId, x.DirectoryUserId });
                    table.ForeignKey(
                        name: "FK_visit_attendees_directory_users_DirectoryUserId",
                        column: x => x.DirectoryUserId,
                        principalSchema: "commercial",
                        principalTable: "directory_users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_visit_attendees_users_AddedById",
                        column: x => x.AddedById,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_visit_attendees_visits_VisitId",
                        column: x => x.VisitId,
                        principalSchema: "commercial",
                        principalTable: "visits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_directory_users_AppUserId",
                schema: "commercial",
                table: "directory_users",
                column: "AppUserId");

            migrationBuilder.CreateIndex(
                name: "IX_directory_users_Email",
                schema: "commercial",
                table: "directory_users",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "IX_directory_users_ExternalId",
                schema: "commercial",
                table: "directory_users",
                column: "ExternalId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_directory_users_IsActive_DisplayName",
                schema: "commercial",
                table: "directory_users",
                columns: new[] { "IsActive", "DisplayName" });

            migrationBuilder.CreateIndex(
                name: "IX_visit_attendees_AddedById",
                schema: "commercial",
                table: "visit_attendees",
                column: "AddedById");

            migrationBuilder.CreateIndex(
                name: "IX_visit_attendees_DirectoryUserId",
                schema: "commercial",
                table: "visit_attendees",
                column: "DirectoryUserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "visit_attendees",
                schema: "commercial");

            migrationBuilder.DropTable(
                name: "directory_users",
                schema: "commercial");
        }
    }
}
