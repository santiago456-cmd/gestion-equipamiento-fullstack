import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SolicitudFilters from "./SolicitudFilters";
import type { SolicitudFiltersState } from "./SolicitudFilters";

const baseFilters: SolicitudFiltersState = {
  estado: "",
  equipoId: "",
  categoria: "",
  desde: "",
  hasta: "",
};

describe("SolicitudFilters", () => {
  it("renderiza los campos de filtro y el botón", () => {
    render(
      <SolicitudFilters
        filters={baseFilters}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Estado")).toBeInTheDocument();
    expect(screen.getByLabelText("ID Equipo")).toBeInTheDocument();
    expect(screen.getByLabelText("Categoría")).toBeInTheDocument();
    expect(screen.getByLabelText("Desde")).toBeInTheDocument();
    expect(screen.getByLabelText("Hasta")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Filtrar/ }),
    ).toBeInTheDocument();
  });

  it("llama a onChange con la clave y valor correctos al escribir", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SolicitudFilters
        filters={baseFilters}
        onChange={onChange}
        onSubmit={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("ID Equipo"), "4");

    expect(onChange).toHaveBeenCalledWith("equipoId", "4");
  });

  it("permite filtrar por solicitudes en préstamo", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SolicitudFilters
        filters={baseFilters}
        onChange={onChange}
        onSubmit={vi.fn()}
      />,
    );

    await user.selectOptions(
      screen.getByLabelText("Estado"),
      "en_prestamo",
    );

    expect(onChange).toHaveBeenCalledWith("estado", "en_prestamo");
  });

  it("dispara onSubmit al enviar el formulario", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: React.FormEvent) =>
      event.preventDefault(),
    );

    render(
      <SolicitudFilters
        filters={baseFilters}
        onChange={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Filtrar/ }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});