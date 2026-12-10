using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPhase3VisitExecution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "CreatedById",
                schema: "commercial",
                table: "visits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "Version",
                schema: "commercial",
                table: "visit_tasks",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<string>(
                name: "MetadataJson",
                schema: "commercial",
                table: "audit_logs",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "VisitId",
                schema: "commercial",
                table: "audit_logs",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "idempotency_records",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ActorUserId = table.Column<long>(type: "bigint", nullable: false),
                    Operation = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Key = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    PayloadHash = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    ResourceType = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    ResourceId = table.Column<long>(type: "bigint", nullable: false),
                    ResponseJson = table.Column<string>(type: "text", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_idempotency_records", x => x.Id);
                    table.ForeignKey(
                        name: "FK_idempotency_records_users_ActorUserId",
                        column: x => x.ActorUserId,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "visit_comments",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    VisitId = table.Column<long>(type: "bigint", nullable: false),
                    AuthorUserId = table.Column<long>(type: "bigint", nullable: false),
                    Text = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_visit_comments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_visit_comments_users_AuthorUserId",
                        column: x => x.AuthorUserId,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_visit_comments_visits_VisitId",
                        column: x => x.VisitId,
                        principalSchema: "commercial",
                        principalTable: "visits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "visit_task_comments",
                schema: "commercial",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    VisitTaskId = table.Column<long>(type: "bigint", nullable: false),
                    AuthorUserId = table.Column<long>(type: "bigint", nullable: false),
                    Text = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_visit_task_comments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_visit_task_comments_users_AuthorUserId",
                        column: x => x.AuthorUserId,
                        principalSchema: "commercial",
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_visit_task_comments_visit_tasks_VisitTaskId",
                        column: x => x.VisitTaskId,
                        principalSchema: "commercial",
                        principalTable: "visit_tasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_visits_CreatedById",
                schema: "commercial",
                table: "visits",
                column: "CreatedById");

            migrationBuilder.CreateIndex(
                name: "IX_audit_logs_VisitId_CreatedAt_Id",
                schema: "commercial",
                table: "audit_logs",
                columns: new[] { "VisitId", "CreatedAt", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_idempotency_records_ActorUserId_Operation_Key",
                schema: "commercial",
                table: "idempotency_records",
                columns: new[] { "ActorUserId", "Operation", "Key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_visit_comments_AuthorUserId",
                schema: "commercial",
                table: "visit_comments",
                column: "AuthorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_visit_comments_VisitId_CreatedAt_Id",
                schema: "commercial",
                table: "visit_comments",
                columns: new[] { "VisitId", "CreatedAt", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_visit_task_comments_AuthorUserId",
                schema: "commercial",
                table: "visit_task_comments",
                column: "AuthorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_visit_task_comments_VisitTaskId_CreatedAt_Id",
                schema: "commercial",
                table: "visit_task_comments",
                columns: new[] { "VisitTaskId", "CreatedAt", "Id" });

            migrationBuilder.AddForeignKey(
                name: "FK_audit_logs_visits_VisitId",
                schema: "commercial",
                table: "audit_logs",
                column: "VisitId",
                principalSchema: "commercial",
                principalTable: "visits",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_visits_users_CreatedById",
                schema: "commercial",
                table: "visits",
                column: "CreatedById",
                principalSchema: "commercial",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_audit_logs_visits_VisitId",
                schema: "commercial",
                table: "audit_logs");

            migrationBuilder.DropForeignKey(
                name: "FK_visits_users_CreatedById",
                schema: "commercial",
                table: "visits");

            migrationBuilder.DropTable(
                name: "idempotency_records",
                schema: "commercial");

            migrationBuilder.DropTable(
                name: "visit_comments",
                schema: "commercial");

            migrationBuilder.DropTable(
                name: "visit_task_comments",
                schema: "commercial");

            migrationBuilder.DropIndex(
                name: "IX_visits_CreatedById",
                schema: "commercial",
                table: "visits");

            migrationBuilder.DropIndex(
                name: "IX_audit_logs_VisitId_CreatedAt_Id",
                schema: "commercial",
                table: "audit_logs");

            migrationBuilder.DropColumn(
                name: "CreatedById",
                schema: "commercial",
                table: "visits");

            migrationBuilder.DropColumn(
                name: "Version",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "MetadataJson",
                schema: "commercial",
                table: "audit_logs");

            migrationBuilder.DropColumn(
                name: "VisitId",
                schema: "commercial",
                table: "audit_logs");
        }
    }
}
