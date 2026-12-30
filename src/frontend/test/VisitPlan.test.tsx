import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, test, expect, vi } from "vitest";
import VisitModal from "../src/VisitModal";
import { AccountKey } from "../src/accountKey";
import { clientApi, directoryApi, visitApi, type Visit } from "../src/api";

beforeEach(() => {
  vi.spyOn(visitApi,"actions").mockResolvedValue([]);
  vi.spyOn(clientApi, "list").mockResolvedValue([
    {
      id: 4,
      businessName: "Empresa Norte",
      taxId: "456",
      isActive: true,
      contacts: [{ id: 9, fullName: "Ana Contacto", isActive: true }],
    },
  ]);
  vi.spyOn(directoryApi, "list").mockResolvedValue([]);
});
afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const form = (
  <VisitModal initialDate="2026-07-10" onClose={vi.fn()} onSaved={vi.fn()} />
);
const button = (name: string) => screen.getByRole("button", { name });
const change = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
async function schedule(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("combobox", { name: "Cliente" }));
  await user.click(
    await screen.findByRole("option", { name: /Empresa Norte/ }),
  );
  await user.selectOptions(screen.getByLabelText("Contacto", { exact: true }), "9");
  await user.click(button("Continuar"));
  change("Desde", "09:00");
  change("Hasta", "10:00");
  change("Lugar o modalidad", "Santiago");
}
test("exige una acción al elegir un plan y la incluye en el borrador",async()=>{
  const user=userEvent.setup()
  vi.mocked(visitApi.actions).mockResolvedValue([{assignmentId:8,planId:3,planName:"Zona Norte",title:"Mapear",progress:0,deliverable:"Listado"}])
  const create=vi.spyOn(visitApi,"create").mockResolvedValue({id:8} as Visit)
  render(form)
  await schedule(user)
  await user.click(button("Continuar"))
  change("Objetivo de la visita","Verificar equipos")
  await user.selectOptions(await screen.findByLabelText("Plan de acción (opcional)"),"3")
  await user.click(button("Guardar borrador"))
  expect(create).not.toHaveBeenCalled()
  await user.click(screen.getByRole("checkbox",{name:/Mapear/}))
  await user.click(button("Guardar borrador"))
  expect(create).toHaveBeenCalledWith(expect.objectContaining({assignmentIds:[8]}),expect.any(String))
})
test("guía la corrección del horario, conserva el objetivo y evita un envío implícito", async () => {
  const user = userEvent.setup();
  const create = vi
    .spyOn(visitApi, "create")
    .mockResolvedValue({ id: 12 } as Visit);
  const send = vi.spyOn(visitApi, "send");
  render(form);
  await user.click(button("Continuar"));
  expect(screen.getByRole("alert")).toHaveTextContent("Busca al cliente");
  await schedule(user);
  change("Hasta", "08:00");
  await user.click(button("Continuar"));
  expect(screen.getByRole("alert")).toHaveTextContent("posterior");
  change("Hasta", "10:00");
  await user.click(button("Continuar"));
  await user.click(screen.getByText("Agregar detalles opcionales"));
  expect(screen.queryByText("Actividades planificadas")).not.toBeInTheDocument();
  change("Objetivo de la visita", "Presentar propuesta");
  await user.click(button("Atrás"));
  expect(screen.getByLabelText("Desde")).toHaveValue("09:00");
  await user.click(button("Continuar"));
  expect(screen.getByLabelText("Objetivo de la visita")).toHaveValue(
    "Presentar propuesta",
  );
  expect(create).not.toHaveBeenCalled();
  await user.click(button("Guardar borrador"));
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      startsAt: "2026-07-10T13:00:00.000Z",
      objective: "Presentar propuesta",
      plannedActivities: "",
    }),
    expect.any(String),
  );
  expect(send).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});
test("recupera solo el avance de la cuenta activa", async () => {
  const user = userEvent.setup();
  const view = render(
    <AccountKey.Provider value="uno">{form}</AccountKey.Provider>,
  );
  await schedule(user);
  view.unmount();
  const other = render(
    <AccountKey.Provider value="dos">{form}</AccountKey.Provider>,
  );
  expect(screen.queryByText("Retomar visita")).toBeNull();
  other.unmount();
  render(<AccountKey.Provider value="uno">{form}</AccountKey.Provider>);
  await user.click(button("Retomar visita"));
  expect(screen.getByLabelText("Lugar o modalidad")).toHaveValue("Santiago");
});
test("reintenta con la misma clave y protege frente al doble clic", async () => {
  const user = userEvent.setup();
  let finish!: (v: Visit) => void;
  const create = vi
    .spyOn(visitApi, "create")
    .mockRejectedValueOnce(new Error())
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
  const send = vi
    .spyOn(visitApi, "send")
    .mockResolvedValue({ id: 12 } as Visit);
  render(form);
  await schedule(user);
  await user.click(button("Continuar"));
  change("Objetivo de la visita", "Visita técnica");
  await user.click(button("Enviar para aprobación"));
  expect(await screen.findByRole("alert")).toHaveTextContent("guardado");
  await user.dblClick(button("Enviar para aprobación"));
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[0][1]).toBe(create.mock.calls[1][1]);
  finish({ id: 12 } as Visit);
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
});

test("exige un contacto antes de pasar a fecha y lugar", async () => {
  const user = userEvent.setup();
  render(form);
  await user.click(screen.getByRole("combobox", { name: "Cliente" }));
  await user.click(await screen.findByRole("option", { name: /Empresa Norte/ }));
  await user.click(button("Continuar"));
  expect(screen.getByRole("alert")).toHaveTextContent("Selecciona un contacto activo");
  expect(screen.getByLabelText("Contacto", { exact: true })).toHaveFocus();
  await user.selectOptions(screen.getByLabelText("Contacto", { exact: true }), "9");
  await user.click(button("Continuar"));
  expect(screen.getByLabelText("Desde")).toBeVisible();
});
