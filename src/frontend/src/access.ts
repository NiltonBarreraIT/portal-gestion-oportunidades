const appRoles = ["Seller", "CommercialManager", "Administrator"] as const;
export type AppRole = (typeof appRoles)[number];

const managerPages = [
  "Inicio",
  "Calendario",
  "Clientes",
  "Aprobaciones",
  "Tareas",
  "Oportunidades",
] as const;
export type AppPage = (typeof managerPages)[number];

const sellerPages = managerPages.filter((page) => page !== "Aprobaciones");
const landingPages: readonly AppPage[] = ["Inicio"];

export function isAppRole(role: unknown): role is AppRole {
  return appRoles.some((appRole) => role === appRole);
}

export function pagesForRole(role: unknown): readonly AppPage[] {
  if (!isAppRole(role)) return landingPages;
  return role === "Seller" ? sellerPages : managerPages;
}

export function canAccessPage(role: unknown, page: AppPage): boolean {
  return pagesForRole(role).includes(page);
}

export function canCreateVisit(role: unknown): boolean {
  return isAppRole(role);
}

export function canEditVisit(status: unknown): boolean {
  return status === 0 || status === "Draft" || status === 2 || status === "ChangesRequested";
}

export const visitNotEditableMessage = "Esta visita ya no puede editarse. Consulta su detalle.";
