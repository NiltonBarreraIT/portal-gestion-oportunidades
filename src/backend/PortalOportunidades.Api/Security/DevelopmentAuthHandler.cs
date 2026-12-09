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
        var allowed = new[] { "Seller", "CommercialManager", "Board", "Administrator" };
        if (!allowed.Contains(role)) return Task.FromResult(AuthenticateResult.Fail("Rol de desarrollo inválido."));
        var demoId = role == "CommercialManager" ? "2" : role == "Administrator" ? "99" : "1";
        var claims = new[] { new Claim(ClaimTypes.NameIdentifier, demoId), new Claim(ClaimTypes.Name, "Usuario de demostración"), new Claim(ClaimTypes.Email, "demo@local"), new Claim(ClaimTypes.Role, role) };
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, AuthenticationScheme));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, AuthenticationScheme)));
    }
}
