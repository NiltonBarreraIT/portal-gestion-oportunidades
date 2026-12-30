import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import Home from "../src/Home";
import { homeApi, type HomeGroup } from "../src/api";

afterEach(() => vi.restoreAllMocks());

const group = (key: HomeGroup["key"]): HomeGroup => ({
  key,
  total: 1,
  page: 0,
  rows: [
    {
      id: 21,
      title: "Presentación",
      client: "Empresa Norte",
      date: "2026-12-10T02:00:00Z",
    },
  ],
});

test.each([
  ["Seller", "correct", "Corregir"],
  ["CommercialManager", "review", "Revisar"],
  ["Board", "created", "Ver oportunidad"],
  ["Administrator", "errors", "Ver oportunidad"],
] as const)(
  "el inicio de %s abre el registro seleccionado",
  async (role, key, action) => {
    vi.spyOn(homeApi, "load").mockResolvedValue({ groups: [group(key)] });
    const open = vi.fn();
    render(<Home role={role} refresh="" review={vi.fn()} open={open} />);
    await userEvent.click(await screen.findByRole("button", { name: action }));
    expect(open).toHaveBeenCalledWith(key, 21);
  },
);

test("distingue una carga fallida de una agenda vacía", async () => {
  vi.spyOn(homeApi, "load")
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue({
      groups: [{ key: "agenda", total: 0, page: 0, rows: [] }],
    });
  render(<Home role="Seller" refresh="" review={vi.fn()} open={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Reintentar" }),
  );
  expect(await screen.findByText(/No tienes visitas próximas/)).toBeVisible();
});

test("al cambiar de perfil descarta la consulta anterior", async () => {
  const load = vi
    .spyOn(homeApi, "load")
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValue({ groups: [group("errors")] });
  const props = { refresh: "", review: vi.fn(), open: vi.fn() };
  const view = render(<Home key="Seller" role="Seller" {...props} />);
  view.rerender(<Home key="Administrator" role="Administrator" {...props} />);
  expect(load.mock.calls[0][1].aborted).toBe(true);
  expect(await screen.findByText("Últimos registros")).toBeVisible();
});

test("Inicio muestra el avance de las acciones y permite abrir los planes", async () => {
  const plans = group("plans");
  plans.total = 6;
  Object.assign(plans.rows[0], { planName: "Zona Sur", progress: 40, overdue: true });
  vi.spyOn(homeApi, "load").mockResolvedValue({
    groups: [plans, { key: "agenda", total: 0, page: 0, rows: [] }],
  });
  const openPlans = vi.fn();
  render(<Home role="Seller" refresh="" review={vi.fn()} open={vi.fn()} openPlans={openPlans} />);
  expect(await screen.findByText(/Zona Sur/)).toBeVisible();
  expect(screen.getByText(/Vencida/)).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveValue(40);
  expect(screen.queryByText("Siguiente")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Ver todos los planes" }));
  expect(openPlans).toHaveBeenCalledOnce();
});

test("Inicio calcula el atraso por día de Santiago y usa fechas breves en los planes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-30T03:10:00Z"));
  try {
    const tasks = group("tasks");
    tasks.rows[0].date = "2026-12-17T02:30:00Z";
    tasks.rows[0].overdue = true;
    const plans = group("plans");
    plans.rows[0].planName = "Iniciativas 2027";
    plans.rows[0].date = "2027-03-15T15:00:00Z";
    vi.spyOn(homeApi, "load").mockResolvedValue({
      groups: [tasks, plans, { key: "correct", total: 0, page: 0, rows: [] }],
    });
    render(<Home role="Seller" refresh="" review={vi.fn()} open={vi.fn()} />);
    expect(await screen.findByText(/Vencida hace 14 días/)).toBeVisible();
    expect(screen.getByText(/15 mar 2027/)).toBeVisible();
    expect(screen.getByText("Sin visitas con observaciones")).toBeVisible();
    expect(screen.getByRole("heading", { name: /Acciones pendientes/ })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test("agrupa tareas del mismo cliente y día sin perder el acceso individual", async () => {
  const tasks = group("tasks");
  tasks.size = 7;
  tasks.total = 7;
  tasks.rows = Array.from({ length: 7 }, (_, i) => ({
    ...tasks.rows[0],
    taskId: i + 1,
    title: "Tarea " + (i + 1),
    date: i < 4 ? "2026-12-16T21:00:00Z" : "2026-12-23T19:00:00Z",
    overdue: true,
  }));
  vi.spyOn(homeApi, "load").mockResolvedValue({ groups: [tasks] });
  const open = vi.fn();
  render(<Home role="Seller" refresh="" review={vi.fn()} open={open} />);
  await userEvent.click(await screen.findByRole("button", { name: "Ver tarea: Tarea 7" }));
  expect(open).toHaveBeenCalledWith("tasks", 21, 7);
  expect(screen.getAllByText(/Empresa Norte/)).toHaveLength(2);
  expect(screen.getAllByText("18:00")).toHaveLength(4);
  expect(screen.queryByText("Siguiente")).toBeNull();
});
