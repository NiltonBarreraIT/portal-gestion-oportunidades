using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace PortalOportunidades.Api.Security;

public sealed class DevelopmentAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string AuthenticationScheme = "Development";
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var role = Request.Headers["X-Demo-Role"].FirstOrDefault() ?? "Seller";
        var demoId = role switch
        {
            "Seller" => "1",
            "CommercialManager" => "2",
            "Board" => "3",
            "Administrator" => "99",
            _ => null
        };
        if (demoId is null) return Task.FromResult(AuthenticateResult.Fail("Rol de desarrollo inválido."));
        var externalId = Request.Headers["X-Demo-ObjectId"].FirstOrDefault() ?? demoId;
        var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, externalId), new(ClaimTypes.Name, "Usuario de demostración"), new(ClaimTypes.Email, "demo@local"), new(ClaimTypes.Role, role) };
        var authenticationType = AuthenticationScheme;
        if (Request.Headers.ContainsKey("X-Demo-ObjectId"))
        {
            claims.Add(new Claim("oid", externalId));
            authenticationType = "Bearer";
        }
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, authenticationType));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, AuthenticationScheme)));
    }
}
