import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { visitApi, type Visit } from "../src/api";
import CalendarPage from "../src/CalendarPage";
import ApprovalsPage from "../src/ApprovalsPage";

const visit = {
  id: 7,
  startsAt: "2027-01-01T01:30:00Z",
  client: { businessName: "Visita nocturna" },
  status: "Approved",
} as Visit;
beforeEach(() => {
  vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
test("usa el día de Chile y conserva la visita nocturna al pasar de mes a semana", async () => {
  vi.spyOn(visitApi, "list").mockResolvedValue([visit]);
  const user = userEvent.setup(),
    create = vi.fn(),
    open = vi.fn();
  render(<CalendarPage onOpenVisit={open} onNewVisit={create} />);
  const button = (name: string | RegExp) =>
    screen.getByRole("button", { name });
  expect(await screen.findByText("Visita nocturna")).toBeVisible();
  await user.click(button("Mes siguiente"));
  expect(screen.queryByText("Visita nocturna")).toBeNull();
  await user.click(button(/Planificar el viernes,? 1 de enero/i));
  expect(create).toHaveBeenCalledWith("2027-01-01");
  await user.click(button("Hoy"));
  await user.click(button("Semana"));
  await user.click(button(/Visita nocturna.*22:30/));
  expect(open).toHaveBeenCalledWith(visit);
  await user.click(button("Semana siguiente"));
  expect(screen.queryByText("Visita nocturna")).toBeNull();
  await user.click(button("Semana anterior"));
  expect(screen.getByText("Visita nocturna")).toBeVisible();
});
test("recupera el calendario sin perder la fecha elegida al reintentar", async () => {
  vi.spyOn(visitApi, "list")
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue([{ ...visit, startsAt: "2027-01-10T15:00:00Z" }]);
  render(<CalendarPage onOpenVisit={vi.fn()} />);
  await screen.findByRole("alert");
  await userEvent.click(screen.getByLabelText("Mes siguiente"));
  await userEvent.click(screen.getByText("Reintentar"));
  expect(await screen.findByText("Visita nocturna")).toBeVisible();
});
test("una falla de carga no se presenta como una bandeja sin aprobaciones", async () => {
  vi.spyOn(visitApi, "list")
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue([]);
  render(<ApprovalsPage onDone={vi.fn()} />);
  await screen.findByRole("alert");
  expect(screen.queryByText(/No quedan visitas/)).toBeNull();
  await userEvent.click(screen.getByText("Reintentar"));
  expect(await screen.findByText(/No quedan visitas/)).toBeVisible();
});
