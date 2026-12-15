import { describe, expect, test } from "vitest";
import { canAccessPage, canCreateVisit, canEditVisit, pagesForRole } from "../src/access";

describe("frontend permissions", () => {
  test("sellers can navigate to their workspace but cannot access approvals", () => {
    expect(pagesForRole("Seller")).toEqual([
      "Inicio", "Calendario", "Tareas", "Planes de acción", "Clientes", "Oportunidades",
    ]);
    expect(canAccessPage("Seller", "Aprobaciones")).toBe(false);
    expect(canCreateVisit("Seller")).toBe(true);
  });

  test.each(["CommercialManager", "Administrator", "Board"] as const)(
    "applies review and planning permissions for %s",
    (role) => {
      expect(pagesForRole(role)).toContain("Aprobaciones");
      expect(canAccessPage(role, "Planes de acción")).toBe(true);
      expect(canAccessPage(role, "Aprobaciones")).toBe(true);
      expect(canCreateVisit(role)).toBe(true);
    },
  );

  test("unknown roles have only a landing page and cannot create visits", () => {
    expect(pagesForRole("Unexpected")).toEqual(["Inicio"]);
    expect(canAccessPage("Unexpected", "Calendario")).toBe(false);
    expect(canAccessPage("Unexpected", "Aprobaciones")).toBe(false);
    expect(canCreateVisit("Unexpected")).toBe(false);
  });
});

describe("visit editing", () => {
  test.each([0, 2, "Draft", "ChangesRequested"])("can edit %s", (status) => {
    expect(canEditVisit(status)).toBe(true);
  });

  test.each([
    1, 3, 4, 5, 6, 7, 8, 99, "PendingApproval", "Approved", "Borrador", "0", "Unknown",
  ])("cannot edit %s", (status) => {
    expect(canEditVisit(status)).toBe(false);
  });
});
