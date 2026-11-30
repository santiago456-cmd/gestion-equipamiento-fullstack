import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import SolicitudAcciones from "./SolicitudAcciones";
import type { Solicitud } from "../../types/solicitud";

const solicitudPendiente: Solicitud = {
  id: 1,
  estado: "pendiente",
  solicitante: { id: 2, nombre: "Lucas Fernández" },
};

const solicitudAprobada: Solicitud = {
  ...solicitudPendiente,
  estado: "aprobada",
};

const solicitudEnPrestamo: Solicitud = {
  ...solicitudPendiente,
  estado: "en_prestamo",
};

function renderAcciones(
  props: Partial<React.ComponentProps<typeof SolicitudAcciones>> = {},
) {
  return render(
    <MemoryRouter>
      <SolicitudAcciones
        id={1}
        solicitud={solicitudPendiente}
        isAdmin={false}
        isEncargado={false}
        isOwner={false}
        onAprobar={vi.fn()}
        onRetirar={vi.fn()}
        onRechazar={vi.fn()}
        onCancelar={vi.fn()}
        onDevolver={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("SolicitudAcciones", () => {
  it("no renderiza acciones si el usuario no tiene permisos para ellas", () => {
    const { container } = renderAcciones({
      isOwner: false,
      isAdmin: false,
      isEncargado: false,
      solicitud: solicitudAprobada,
    });

    expect(container.firstChild).toBeNull();
  });

  it("el dueño puede editar y cancelar su solicitud pendiente", () => {
    renderAcciones({ isOwner: true, solicitud: solicitudPendiente });

    expect(screen.getByRole("button", { name: /Editar/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Cancelar Solicitud/ }),
    ).toBeInTheDocument();
  });

  it("admin ve aprobar y rechazar una solicitud pendiente", () => {
    renderAcciones({ isAdmin: true, solicitud: solicitudPendiente });

    expect(screen.getByRole("button", { name: /Aprobar/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Rechazar/ })).toBeInTheDocument();
  });

  it("encargado puede aprobar, pero no rechazar, una solicitud pendiente", () => {
    renderAcciones({ isEncargado: true, solicitud: solicitudPendiente });

    expect(screen.getByRole("button", { name: /Aprobar/ })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Rechazar/ }),
    ).not.toBeInTheDocument();
  });

  it("admin y encargado pueden registrar la entrega de una solicitud aprobada", () => {
    const { rerender } = renderAcciones({
      isAdmin: true,
      solicitud: solicitudAprobada,
    });

    expect(
      screen.getByRole("button", { name: /Registrar Entrega/ }),
    ).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <SolicitudAcciones
          id={1}
          solicitud={solicitudAprobada}
          isAdmin={false}
          isEncargado
          isOwner={false}
          onAprobar={vi.fn()}
          onRetirar={vi.fn()}
          onRechazar={vi.fn()}
          onCancelar={vi.fn()}
          onDevolver={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("button", { name: /Registrar Entrega/ }),
    ).toBeInTheDocument();
  });

  it("el dueño no puede registrar la entrega ni la devolución de una reserva aprobada", () => {
    renderAcciones({ isOwner: true, solicitud: solicitudAprobada });

    expect(
      screen.queryByRole("button", { name: /Registrar Entrega/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Registrar Devolución/ }),
    ).not.toBeInTheDocument();
  });

  it("el dueño ve Registrar Devolución cuando la solicitud está en préstamo", () => {
    renderAcciones({ isOwner: true, solicitud: solicitudEnPrestamo });

    expect(
      screen.getByRole("button", { name: /Registrar Devolución/ }),
    ).toBeInTheDocument();
  });

  it("llama a onRetirar al registrar la entrega", async () => {
    const user = userEvent.setup();
    const onRetirar = vi.fn();

    renderAcciones({
      isAdmin: true,
      solicitud: solicitudAprobada,
      onRetirar,
    });

    await user.click(screen.getByRole("button", { name: /Registrar Entrega/ }));

    expect(onRetirar).toHaveBeenCalledTimes(1);
  });

  it("llama a onCancelar al cancelar la solicitud", async () => {
    const user = userEvent.setup();
    const onCancelar = vi.fn();

    renderAcciones({
      isOwner: true,
      solicitud: solicitudPendiente,
      onCancelar,
    });

    await user.click(
      screen.getByRole("button", { name: /Cancelar Solicitud/ }),
    );

    expect(onCancelar).toHaveBeenCalledTimes(1);
  });

  it("llama a onAprobar al aprobar la solicitud", async () => {
    const user = userEvent.setup();
    const onAprobar = vi.fn();

    renderAcciones({
      isAdmin: true,
      solicitud: solicitudPendiente,
      onAprobar,
    });

    await user.click(screen.getByRole("button", { name: /Aprobar/ }));

    expect(onAprobar).toHaveBeenCalledTimes(1);
  });

  it("valida el motivo de rechazo antes de confirmar", async () => {
    const user = userEvent.setup();
    const onRechazar = vi.fn().mockResolvedValue(undefined);

    renderAcciones({
      isAdmin: true,
      solicitud: solicitudPendiente,
      onRechazar,
    });

    await user.click(screen.getByRole("button", { name: /Rechazar/ }));
    await user.click(screen.getByRole("button", { name: "Confirmar Rechazo" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onRechazar).not.toHaveBeenCalled();

    await user.type(
      screen.getByLabelText("Motivo del rechazo"),
      "No cumple los requisitos",
    );
    await user.click(screen.getByRole("button", { name: "Confirmar Rechazo" }));

    expect(onRechazar).toHaveBeenCalledTimes(1);
  });

  it("el encargado no puede registrar entregas de solicitudes ya en préstamo", () => {
    renderAcciones({ isEncargado: true, solicitud: solicitudEnPrestamo });

    expect(
      screen.queryByRole("button", { name: /Registrar Entrega/ }),
    ).not.toBeInTheDocument();
  });
});