using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddVisitClosure : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "FollowUpTaskId",
                schema: "commercial",
                table: "visit_tasks",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResolutionNote",
                schema: "commercial",
                table: "visit_tasks",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ResolvedAt",
                schema: "commercial",
                table: "visit_tasks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ResolvedById",
                schema: "commercial",
                table: "visit_tasks",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_visit_tasks_FollowUpTaskId",
                schema: "commercial",
                table: "visit_tasks",
                column: "FollowUpTaskId");

            migrationBuilder.CreateIndex(
                name: "IX_visit_tasks_ResolvedById",
                schema: "commercial",
                table: "visit_tasks",
                column: "ResolvedById");

            migrationBuilder.AddCheckConstraint(
                name: "CK_visit_tasks_ResolutionNote_length",
                schema: "commercial",
                table: "visit_tasks",
                sql: "\"ResolutionNote\" IS NULL OR length(\"ResolutionNote\") <= 2000");

            migrationBuilder.AddForeignKey(
                name: "FK_visit_tasks_users_ResolvedById",
                schema: "commercial",
                table: "visit_tasks",
                column: "ResolvedById",
                principalSchema: "commercial",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_visit_tasks_visit_tasks_FollowUpTaskId",
                schema: "commercial",
                table: "visit_tasks",
                column: "FollowUpTaskId",
                principalSchema: "commercial",
                principalTable: "visit_tasks",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_visit_tasks_users_ResolvedById",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropForeignKey(
                name: "FK_visit_tasks_visit_tasks_FollowUpTaskId",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropIndex(
                name: "IX_visit_tasks_FollowUpTaskId",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropIndex(
                name: "IX_visit_tasks_ResolvedById",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropCheckConstraint(
                name: "CK_visit_tasks_ResolutionNote_length",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "FollowUpTaskId",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "ResolutionNote",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "ResolvedAt",
                schema: "commercial",
                table: "visit_tasks");

            migrationBuilder.DropColumn(
                name: "ResolvedById",
                schema: "commercial",
                table: "visit_tasks");
        }
    }
}
