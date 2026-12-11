using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddVisitAttachments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "visit_attachments",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    UploadedById = table.Column<long>(type: "bigint", nullable: false),
                    StoredName = table.Column<string>(type: "text", nullable: false),
                    OriginalName = table.Column<string>(type: "text", nullable: false),
                    ContentType = table.Column<string>(type: "text", nullable: false),
                    SizeBytes = table.Column<long>(type: "bigint", nullable: false),
                    Sha256 = table.Column<string>(type: "text", nullable: false),
                    Description = table.Column<string>(type: "text", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_visit_attachments", x => x.Id);
                    table.CheckConstraint("CK_visit_attachments_ContentType_length", "length(\"ContentType\") <= 100");
                    table.CheckConstraint("CK_visit_attachments_Description_length", "\"Description\" IS NULL OR length(\"Description\") <= 500");
                    table.CheckConstraint("CK_visit_attachments_OriginalName_length", "length(\"OriginalName\") <= 255");
                    table.CheckConstraint("CK_visit_attachments_Sha256_length", "length(\"Sha256\") = 64");
                    table.CheckConstraint("CK_visit_attachments_Size", "\"SizeBytes\" > 0 AND \"SizeBytes\" <= 10485760");
                    table.CheckConstraint("CK_visit_attachments_StoredName_length", "length(\"StoredName\") <= 100");
                    table.ForeignKey(
                        name: "FK_visit_attachments_users_UploadedById",
                        column: x => x.UploadedById,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_visit_attachments_visits_VisitId",
                        column: x => x.VisitId,
                        principalSchema: "commercial",
                        principalTable: "visits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_visit_attachments_StoredName",
                schema: "commercial",
                table: "visit_attachments",
                column: "StoredName",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_visit_attachments_UploadedById",
                schema: "commercial",
                table: "visit_attachments",
                column: "UploadedById");

            migrationBuilder.CreateIndex(
                name: "IX_visit_attachments_VisitId_CreatedAt",
                schema: "commercial",
                table: "visit_attachments",
                columns: new[] { "VisitId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "visit_attachments",
                schema: "commercial");
        }
    }
}
