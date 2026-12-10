using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PortalOportunidades.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class BackfillVisitAuditHistory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE commercial.audit_logs AS audit
                SET "VisitId" = CAST(audit."EntityId" AS bigint)
                WHERE audit."VisitId" IS NULL
                  AND audit."EntityType" = 'Visit'
                  AND audit."EntityId" ~ '^[0-9]+$'
                  AND EXISTS (
                      SELECT 1 FROM commercial.visits AS visit
                      WHERE visit."Id" = CAST(audit."EntityId" AS bigint)
                  );
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {

        }
    }
}
