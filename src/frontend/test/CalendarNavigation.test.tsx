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

test("el calendario de equipo filtra por vendedor y permite volver a ver todas las visitas", async () => {
  vi.spyOn(visitApi, "list").mockResolvedValue([
    { ...visit, sellerId: 1, sellerName: "Ana" },
    { ...visit, id: 8, sellerId: 2, sellerName: "Luis" },
  ]);
  render(<CalendarPage teamView onOpenVisit={vi.fn()} />);
  expect(
    await screen.findByRole("button", { name: /Visita nocturna · Ana/ }),
  ).toBeVisible();
  const filter = screen.getByLabelText("Vendedor");
  await userEvent.selectOptions(filter, "2");
  expect(
    screen.queryByRole("button", { name: /Visita nocturna · Ana/ }),
  ).toBeNull();
  expect(
    screen.getByRole("button", { name: /Visita nocturna · Luis/ }),
  ).toBeVisible();
  await userEvent.selectOptions(filter, "");
  expect(
    screen.getByRole("button", { name: /Visita nocturna · Ana/ }),
  ).toBeVisible();
});

test("el calendario personal identifica las visitas en las que participa como asistente", async () => {
  const invited = { ...visit, isAttendee: true, sellerName: "Ana" };
  vi.spyOn(visitApi, "list").mockResolvedValue([invited]);
  const open = vi.fn();
  render(<CalendarPage onOpenVisit={open} />);
  await userEvent.click(
    await screen.findByRole("button", { name: /Asistente · Ana/ }),
  );
  expect(open).toHaveBeenCalledWith(invited);
  expect(screen.queryByLabelText("Vendedor")).toBeNull();
});

test("el filtro de informes cuenta el periodo y permite abrir la visita pendiente", async () => {
  const pending = { ...visit, id: 8, status: "ReportPending" };
  vi.spyOn(visitApi, "list").mockResolvedValue([visit, pending]);
  const open = vi.fn();
  render(<CalendarPage onOpenVisit={open} />);
  const filter = await screen.findByRole("button", {
    name: "1 informe pendiente",
  });
  await userEvent.click(filter);
  expect(
    screen.queryByRole("button", { name: /Visita nocturna.*Aprobada/ }),
  ).toBeNull();
  await userEvent.click(
    screen.getByRole("button", { name: /Visita nocturna.*Informe pendiente/ }),
  );
  expect(open).toHaveBeenCalledWith(pending);
  await userEvent.click(filter);
  expect(
    screen.getByRole("button", { name: /Visita nocturna.*Aprobada/ }),
  ).toBeVisible();
});

test("la semana muestra la duración y permite elegir el inicio de un espacio libre", async () => {
  const scheduled = {
    ...visit,
    startsAt: "2026-12-31T13:00:00Z",
    endsAt: "2026-12-31T14:30:00Z",
  };
  vi.spyOn(visitApi, "list").mockResolvedValue([scheduled]);
  const create = vi.fn();
  render(<CalendarPage onOpenVisit={vi.fn()} onNewVisit={create} />);
  await screen.findByText("Visita nocturna");
  await userEvent.click(screen.getByRole("button", { name: "Semana" }));
  expect(screen.getByText("10:00–11:30 · 90 min")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: /Libre 11:30–18:00/ }),
  );
  expect(create).toHaveBeenCalledWith("2026-12-31", "11:30");
});

test("diciembre muestra las fechas contiguas sin ofrecer visitas fuera del mes", async () => {
  vi.spyOn(visitApi, "list").mockResolvedValue([]);
  render(<CalendarPage onOpenVisit={vi.fn()} onNewVisit={vi.fn()} />);
  await screen.findByText(/No hay visitas en este periodo/);
  expect(screen.getByLabelText(/30 de noviembre/)).toHaveTextContent("30");
  expect(screen.getByLabelText(/3 de enero/)).toHaveTextContent("3");
  expect(screen.getAllByRole("button", { name: /Planificar el/ })).toHaveLength(
    31,
  );
});
