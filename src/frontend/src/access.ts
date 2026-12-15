const appRoles = ["Seller", "CommercialManager", "Administrator", "Board"] as const;
export type AppRole = (typeof appRoles)[number];

const managerPages = [
  "Inicio",
  "Calendario",
  "Clientes",
  "Aprobaciones",
  "Tareas", "Planes de acción",
  "Oportunidades",
] as const;
export type AppPage = (typeof managerPages)[number];

const menus: Record<AppRole, readonly AppPage[]> = {
  Seller: ["Inicio", "Calendario", "Tareas", "Planes de acción", "Clientes", "Oportunidades"],
  CommercialManager: ["Inicio", "Aprobaciones", "Tareas", "Planes de acción", "Calendario", "Oportunidades", "Clientes"],
  Board: ["Inicio", "Oportunidades", "Clientes", "Calendario", "Tareas", "Planes de acción", "Aprobaciones"],
  Administrator: ["Inicio", "Clientes", "Aprobaciones", "Oportunidades", "Calendario", "Tareas", "Planes de acción"],
};
const landingPages: readonly AppPage[] = ["Inicio"];

export function isAppRole(role: unknown): role is AppRole {
  return appRoles.some((appRole) => role === appRole);
}

export function pagesForRole(role: unknown): readonly AppPage[] {
  if (!isAppRole(role)) return landingPages;
  return menus[role];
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

export const visitNotEditableMessage = "Esta visita ya no puede editarse.";
