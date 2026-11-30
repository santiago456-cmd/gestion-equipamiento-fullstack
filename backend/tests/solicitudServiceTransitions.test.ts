import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { HistorialSolicitud } from "../src/models/HistorialSolicitudes.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import { ForbiddenError } from "../src/errors/ForbiddenError.js";
import { ValidationError } from "../src/errors/ValidationError.js";
import { solicitudService } from "../src/services/solicitudService.js";

type EstadoEquipo =
  | "disponible"
  | "prestado"
  | "mantenimiento"
  | "baja";

type EstadoSolicitud =
  | "pendiente"
  | "aprobada"
  | "en_prestamo"
  | "rechazada"
  | "cancelada"
  | "devuelta";

describe("Transiciones y atomicidad del servicio de solicitudes", () => {
  let usuarioId: number;
  let secuencia = 0;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario transiciones",
      email: "usuario_transiciones_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    usuarioId = usuario.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function siguienteCodigo(): string {
    secuencia += 1;
    return `EQ-TRANSICIONES-${secuencia}`;
  }

  async function crearEquipo(
    estado: EstadoEquipo = "disponible",
    requiereAutorizacion = false,
  ): Promise<Equipo> {
    const codigoInventario = siguienteCodigo();

    return Equipo.create({
      codigoInventario,
      nombre: `Equipo ${codigoInventario}`,
      categoria: "Prueba de transiciones",
      estado,
      requiereAutorizacion,
      ubicacion: "Laboratorio de pruebas",
    });
  }

  async function crearSolicitud(
    equipoId: number,
    estado: EstadoSolicitud,
  ): Promise<Solicitud> {
    return Solicitud.create({
      equipoId,
      usuarioId,
      fechaRetiro: "2035-07-01",
      fechaDevolucion: "2035-07-05",
      motivo: "Prueba automatizada de transiciones",
      estado,
      autorizadoPor: estado === "pendiente" ? null : usuarioId,
    });
  }

  it.each(["mantenimiento", "baja"] as const)(
    "impide crear una solicitud para un equipo en estado %s",
    async (estadoEquipo) => {
      const equipo = await crearEquipo(estadoEquipo);

      await expect(
        solicitudService.crear(
          {
            equipoId: equipo.id,
            fechaRetiro: "2035-07-01",
            fechaDevolucion: "2035-07-05",
            motivo: "Solicitud que debe rechazarse",
          },
          usuarioId,
        ),
      ).rejects.toBeInstanceOf(ValidationError);

      await expect(
        Solicitud.count({ where: { equipoId: equipo.id } }),
      ).resolves.toBe(0);
    },
  );

  it("exige un rol autorizado para aprobar equipos que requieren autorización", async () => {
    const equipo = await crearEquipo("disponible", true);
    const solicitud = await crearSolicitud(equipo.id, "pendiente");

    await expect(
      solicitudService.aprobar(solicitud.id, usuarioId, "usuario"),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);

    expect(solicitudPersistida?.estado).toBe("pendiente");
  });

  it("no inicia un préstamo si el equipo ya no está disponible", async () => {
    const equipo = await crearEquipo("mantenimiento");
    const solicitud = await crearSolicitud(equipo.id, "aprobada");

    await expect(
      solicitudService.iniciarPrestamo(solicitud.id, usuarioId),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);
    const equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("aprobada");
    expect(equipoPersistido?.estado).toBe("mantenimiento");
  });

  it("no aprueba una solicitud que ya salió del estado pendiente", async () => {
    const equipo = await crearEquipo();
    const solicitud = await crearSolicitud(equipo.id, "aprobada");

    await expect(
      solicitudService.aprobar(solicitud.id, usuarioId, "admin"),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);

    expect(solicitudPersistida?.estado).toBe("aprobada");
  });

  it("revierte la solicitud y el equipo si falla el historial al entregar el equipo", async () => {
    const equipo = await crearEquipo();
    const solicitud = await crearSolicitud(equipo.id, "aprobada");

    vi.spyOn(HistorialSolicitud, "create").mockRejectedValueOnce(
      new Error("Error simulado al registrar el historial"),
    );

    await expect(
      solicitudService.iniciarPrestamo(solicitud.id, usuarioId),
    ).rejects.toThrow("Error simulado al registrar el historial");

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);
    const equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("aprobada");
    expect(equipoPersistido?.estado).toBe("disponible");
  });

  it("revierte la solicitud y el equipo si falla el historial al devolver el equipo", async () => {
    const equipo = await crearEquipo("prestado");
    const solicitud = await crearSolicitud(equipo.id, "en_prestamo");

    vi.spyOn(HistorialSolicitud, "create").mockRejectedValueOnce(
      new Error("Error simulado al registrar el historial"),
    );

    await expect(
      solicitudService.devolver(solicitud.id, usuarioId, "usuario"),
    ).rejects.toThrow("Error simulado al registrar el historial");

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);
    const equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("en_prestamo");
    expect(equipoPersistido?.estado).toBe("prestado");
  });

  it("no cancela un préstamo que ya fue entregado", async () => {
    const equipo = await crearEquipo("prestado");
    const solicitud = await crearSolicitud(equipo.id, "en_prestamo");

    await expect(
      solicitudService.cancelar(solicitud.id, usuarioId),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);
    const equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("en_prestamo");
    expect(equipoPersistido?.estado).toBe("prestado");
  });

  it("no rechaza una solicitud que ya fue aprobada", async () => {
    const equipo = await crearEquipo();
    const solicitud = await crearSolicitud(equipo.id, "aprobada");

    await expect(
      solicitudService.rechazar(solicitud.id, usuarioId),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);

    expect(solicitudPersistida?.estado).toBe("aprobada");
  });

  it("no deja registros parciales si falla el historial al crear una solicitud", async () => {
    const equipo = await crearEquipo();

    vi.spyOn(HistorialSolicitud, "create").mockRejectedValueOnce(
      new Error("Error simulado al registrar el historial"),
    );

    await expect(
      solicitudService.crear(
        {
          equipoId: equipo.id,
          fechaRetiro: "2035-07-01",
          fechaDevolucion: "2035-07-05",
          motivo: "Creación con fallo de historial",
        },
        usuarioId,
      ),
    ).rejects.toThrow("Error simulado al registrar el historial");

    await expect(
      Solicitud.count({ where: { equipoId: equipo.id } }),
    ).resolves.toBe(0);

    await expect(
      HistorialSolicitud.count(),
    ).resolves.toBe(0);
  });
});