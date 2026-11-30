import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import { solicitudService } from "../src/services/solicitudService.js";

describe("ramas opcionales del servicio de solicitudes", () => {
  let usuarioId: number;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario ramas opcionales",
      email: "usuario_ramas_opcionales_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    usuarioId = usuario.id;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  async function crearEquipo(
    codigoInventario: string,
    estado: "disponible" | "mantenimiento",
  ): Promise<Equipo> {
    return Equipo.create({
      codigoInventario,
      nombre: `Equipo ${codigoInventario}`,
      categoria: "Pruebas de ramas opcionales",
      estado,
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });
  }

  async function crearSolicitud(
    equipoId: number,
    estado: "pendiente" | "en_prestamo",
  ): Promise<Solicitud> {
    return Solicitud.create({
      equipoId,
      usuarioId,
      fechaRetiro: "2038-06-01",
      fechaDevolucion: "2038-06-05",
      motivo: "Motivo original",
      estado,
      autorizadoPor: estado === "pendiente" ? null : usuarioId,
    });
  }

  it("conserva las fechas si al editar solo se actualiza el motivo", async () => {
    const equipo = await crearEquipo(
      "EQ-EDITAR-SOLO-MOTIVO",
      "disponible",
    );
    const solicitud = await crearSolicitud(equipo.id, "pendiente");

    const actualizada = await solicitudService.editar(
      solicitud.id,
      { motivo: "Motivo actualizado" },
      usuarioId,
    );

    expect(actualizada.fechaRetiro).toBe("2038-06-01");
    expect(actualizada.fechaDevolucion).toBe("2038-06-05");
    expect(actualizada.motivo).toBe("Motivo actualizado");
  });

  it("marca la solicitud como devuelta y conserva el equipo en mantenimiento", async () => {
    const equipo = await crearEquipo(
      "EQ-DEVOLVER-MANTENIMIENTO",
      "mantenimiento",
    );
    const solicitud = await crearSolicitud(equipo.id, "en_prestamo");

    const devuelta = await solicitudService.devolver(
      solicitud.id,
      usuarioId,
      "usuario",
    );

    const equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(devuelta.estado).toBe("devuelta");
    expect(equipoPersistido?.estado).toBe("mantenimiento");
  });
});