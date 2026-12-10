using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Domain;
namespace PortalOportunidades.Api.Data;
public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options) {
    public DbSet<AppUser> Users => Set<AppUser>(); public DbSet<Client> Clients => Set<Client>(); public DbSet<Contact> Contacts => Set<Contact>(); public DbSet<Visit> Visits => Set<Visit>(); public DbSet<VisitTask> VisitTasks => Set<VisitTask>(); public DbSet<Notification> Notifications => Set<Notification>(); public DbSet<EmailOutbox> EmailOutbox => Set<EmailOutbox>(); public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    protected override void OnModelCreating(ModelBuilder m) {
        m.HasDefaultSchema("commercial");
        m.Entity<AppUser>(e => { e.ToTable("users"); e.HasIndex(x => x.EntraObjectId).IsUnique(); e.HasIndex(x => x.Email).IsUnique(); });
        m.Entity<Client>(e => { e.ToTable("clients"); e.HasIndex(x => x.TaxId).IsUnique(); e.HasIndex(x => x.BusinessName); });
        m.Entity<Contact>(e => { e.ToTable("contacts"); e.HasIndex(x => x.ClientId); e.HasIndex(x => x.Email); e.HasOne(x => x.Client).WithMany(x => x.Contacts).HasForeignKey(x => x.ClientId).OnDelete(DeleteBehavior.Restrict); });
        m.Entity<Visit>(e => { e.ToTable("visits"); e.Property(x => x.Status).IsConcurrencyToken(); e.Property(x => x.SubmittedAt).IsConcurrencyToken(); e.HasIndex(x => x.ClientId); e.HasIndex(x => x.ContactId); e.HasIndex(x => x.SellerId); e.HasIndex(x => new { x.Status, x.StartsAt }); e.HasOne(x => x.Client).WithMany().HasForeignKey(x => x.ClientId).OnDelete(DeleteBehavior.Restrict); e.HasOne(x => x.Contact).WithMany().HasForeignKey(x => x.ContactId).OnDelete(DeleteBehavior.SetNull); });
        m.Entity<VisitTask>(e => { e.ToTable("visit_tasks"); e.HasIndex(x => x.VisitId); e.HasIndex(x => x.AssigneeId); e.HasIndex(x => new { x.Status, x.DueAt }); e.HasOne(x => x.Visit).WithMany(x => x.Tasks).HasForeignKey(x => x.VisitId).OnDelete(DeleteBehavior.Cascade); });
        m.Entity<Notification>(e => { e.ToTable("notifications"); e.HasIndex(x => new { x.RecipientUserId, x.ReadAt, x.CreatedAt }); e.HasIndex(x => new { x.RecipientRole, x.ReadAt, x.CreatedAt }); });
        m.Entity<EmailOutbox>(e => { e.ToTable("email_outbox"); e.HasIndex(x => new { x.Status, x.NextAttemptAt }); e.HasIndex(x => x.RecipientUserId); });
        m.Entity<AuditLog>(e => { e.ToTable("audit_logs"); e.HasIndex(x => new { x.EntityType, x.EntityId, x.CreatedAt }); e.HasIndex(x => new { x.ActorId, x.CreatedAt }); });
    }
}

