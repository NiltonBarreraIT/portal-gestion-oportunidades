import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import OpportunitiesPage from "../src/OpportunitiesPage";
import { opportunityApi } from "../src/api";

afterEach(() => vi.restoreAllMocks());

test("lists opportunities from the current commercial scope", async () => {
  vi.spyOn(opportunityApi, "list").mockResolvedValue([
    {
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
      attachments: [],
    },
  ]);
  render(<OpportunitiesPage />);
  expect(
    await screen.findByRole("heading", { name: "Modernización de bombeo" }),
  ).toBeVisible();
  expect(screen.getByText("AMSA Centinela")).toBeVisible();
  expect(screen.getByText("Contacto cliente: Pedro Leiva")).toBeVisible();
  expect(screen.getByText(/Prioridad Alta/)).toBeVisible();
});

test("explains how to register the first opportunity", async () => {
  vi.spyOn(opportunityApi, "list").mockResolvedValue([]);
  render(<OpportunitiesPage />);
  expect(
    await screen.findByRole("heading", { name: "Aún no hay oportunidades" }),
  ).toBeVisible();
  expect(screen.getByText(/visita cerrada/)).toBeVisible();
});

test("opens the selected opportunity", async () => {
  const item = {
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
    attachments: [],
  };
  vi.spyOn(opportunityApi, "list").mockResolvedValue([item]);
  const open = vi.fn();
  render(<OpportunitiesPage onOpen={open} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Modernización de bombeo" }),
  );
  expect(open).toHaveBeenCalledWith(7);
});
