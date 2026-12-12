using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Security;

public static class UserRoleMapper
{
    public static bool TryMap(string? source, out UserRole role)
    {
        role = UserRole.Seller;
        return source?.Trim().ToLowerInvariant() switch
        {
            "vendedor" or "seller" => true,
            "gerente_comercial" or "gerente comercial" or "commercialmanager" => (role=UserRole.CommercialManager)==UserRole.CommercialManager,
            "directorio" or "board" => (role=UserRole.Board)==UserRole.Board,
            "admin" or "administrador" or "superadmin" or "superadministrador" or "administrator" => (role=UserRole.Administrator)==UserRole.Administrator,
            _ => false
        };
    }
}
