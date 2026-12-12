import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import OpportunityDetail from "../src/OpportunityDetail";
import { opportunityApi } from "../src/api";

afterEach(() => vi.restoreAllMocks());

test("shows the commercial record, source visit and only its linked evidence", async () => {
  vi.spyOn(opportunityApi, "get").mockResolvedValue({
    id: 7,
    visitId: 4,
    clientId: 1,
    clientName: "AMSA Centinela",
    contactId: 2,
    contactName: "Pedro Leiva",
    sellerId: 1,
    sellerName: "Vendedor",
    title: "Modernización de bombeo",
    description: "Preparar solución técnica",
    needs: "Cambio de impulsión",
    estimatedAmount: 12500000,
    priority: 2,
    estimatedCloseDate: "2027-02-15",
    stage: 0,
    createdAt: "2026-12-12T12:00:00Z",
    attachments: [
      {
        id: 9,
        originalName: "placa-equipo.png",
        contentType: "image/png",
        sizeBytes: 120,
        description: "Placa del equipo",
      },
    ],
  });
  render(<OpportunityDetail opportunityId={7} onBack={vi.fn()} />);
  expect(
    await screen.findByRole("heading", { name: "Modernización de bombeo" }),
  ).toBeVisible();
  expect(screen.getByText("Visita #4")).toBeVisible();
  expect(screen.getByText("AMSA Centinela")).toBeVisible();
  expect(screen.getByText("Contacto cliente: Pedro Leiva")).toBeVisible();
  expect(screen.getByText("placa-equipo.png")).toBeVisible();
  expect(screen.getByRole("button", { name: "Ver" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Descargar informe de visita" }),
  ).toBeVisible();
});
