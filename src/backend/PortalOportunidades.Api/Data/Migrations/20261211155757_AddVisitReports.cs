using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddVisitReports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "visit_reports",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    Summary = table.Column<string>(type: "text", nullable: false),
                    ActivitiesPerformed = table.Column<string>(type: "text", nullable: false),
                    Needs = table.Column<string>(type: "text", nullable: false),
                    Agreements = table.Column<string>(type: "text", nullable: false),
                    NextSteps = table.Column<string>(type: "text", nullable: false),
                    Observations = table.Column<string>(type: "text", nullable: false),
                    UpdatedById = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_visit_reports", x => x.Id);
                    table.CheckConstraint("CK_visit_reports_Activities_length", "length(\"ActivitiesPerformed\") <= 8000");
                    table.CheckConstraint("CK_visit_reports_Agreements_length", "length(\"Agreements\") <= 8000");
                    table.CheckConstraint("CK_visit_reports_Needs_length", "length(\"Needs\") <= 8000");
                    table.CheckConstraint("CK_visit_reports_NextSteps_length", "length(\"NextSteps\") <= 4000");
                    table.CheckConstraint("CK_visit_reports_Observations_length", "length(\"Observations\") <= 4000");
                    table.CheckConstraint("CK_visit_reports_Summary_length", "length(\"Summary\") <= 4000");
                    table.ForeignKey(
                        name: "FK_visit_reports_users_UpdatedById",
                        column: x => x.UpdatedById,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_visit_reports_visits_VisitId",
                        column: x => x.VisitId,
                        principalSchema: "commercial",
                        principalTable: "visits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_visit_reports_UpdatedById",
                schema: "commercial",
                table: "visit_reports",
                column: "UpdatedById");

            migrationBuilder.CreateIndex(
                name: "IX_visit_reports_VisitId",
                schema: "commercial",
                table: "visit_reports",
                column: "VisitId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "visit_reports",
                schema: "commercial");
        }
    }
}
