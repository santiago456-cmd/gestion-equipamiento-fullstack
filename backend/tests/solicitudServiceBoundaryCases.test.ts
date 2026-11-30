import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { AppError } from "../src/errors/AppError.js";
import { NotFoundError } from "../src/errors/NotFoundError.js";
import { ValidationError } from "../src/errors/ValidationError.js";
import { Equipo } from "../src/models/Equipo.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import { solicitudService } from "../src/services/solicitudService.js";

type EstadoSolicitud =
  | "pendiente"
  | "aprobada"
  | "en_prestamo"
  | "rechazada"
  | "cancelada"
  | "devuelta";

describe("casos límite del servicio de solicitudes", () => {
  let usuarioId: number;
  let secuenciaEquipo = 0;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario casos límite",
      email: "usuario_casos_limite_test@test.com",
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

  afterAll(async () => {
    await sequelize.close();
  });

  async function crearEquipo(): Promise<Equipo> {
    secuenciaEquipo += 1;
    const codigoInventario = `EQ-CASO-LIMITE-${secuenciaEquipo}`;

    return Equipo.create({
      codigoInventario,
      nombre: `Equipo ${codigoInventario}`,
      categoria: "Pruebas de casos límite",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });
  }

  async function crearSolicitud(
    equipoId: number,
    estado: EstadoSolicitud = "pendiente",
    fechaRetiro = "2036-01-01",
    fechaDevolucion = "2036-01-05",
  ): Promise<Solicitud> {
    return Solicitud.create({
      equipoId,
      usuarioId,
      fechaRetiro,
      fechaDevolucion,
      motivo: "Solicitud para prueba de casos límite",
      estado,
      autorizadoPor: estado === "pendiente" ? null : usuarioId,
    });
  }

  it("rechaza crear una solicitud para un equipo inexistente", async () => {
    await expect(
      solicitudService.crear(
        {
          equipoId: 999999,
          fechaRetiro: "2036-02-01",
          fechaDevolucion: "2036-02-05",
          motivo: "Equipo inexistente",
        },
        usuarioId,
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("devuelve NotFound al editar una solicitud inexistente", async () => {
    await expect(
      solicitudService.editar(
        999999,
        { motivo: "Motivo actualizado" },
        usuarioId,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rechaza editar una solicitud que ya no está pendiente", async () => {
    const equipo = await crearEquipo();
    const solicitud = await crearSolicitud(
      equipo.id,
      "aprobada",
    );

    await expect(
      solicitudService.editar(
        solicitud.id,
        { motivo: "Intento de edición" },
        usuarioId,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);

    expect(solicitudPersistida?.estado).toBe("aprobada");
    expect(solicitudPersistida?.motivo).toBe(
      "Solicitud para prueba de casos límite",
    );
  });

  it("rechaza editar una solicitud cuyo nuevo rango se superpone con una aprobada", async () => {
    const equipo = await crearEquipo();

    await crearSolicitud(
      equipo.id,
      "aprobada",
      "2036-03-10",
      "2036-03-15",
    );

    const solicitudPendiente = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2036-03-01",
      "2036-03-05",
    );

    await expect(
      solicitudService.editar(
        solicitudPendiente.id,
        {
          fechaRetiro: "2036-03-12",
          fechaDevolucion: "2036-03-14",
        },
        usuarioId,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(
      solicitudPendiente.id,
    );

    expect(solicitudPersistida?.estado).toBe("pendiente");
    expect(solicitudPersistida?.fechaRetiro).toBe("2036-03-01");
    expect(solicitudPersistida?.fechaDevolucion).toBe("2036-03-05");
  });

  it("devuelve un error interno no operativo si falta el equipo asociado al editar", async () => {
    const equipo = await crearEquipo();
    const solicitud = await crearSolicitud(equipo.id);

    const buscarEquipo = vi
      .spyOn(Equipo, "findByPk")
      .mockResolvedValue(null);

    await expect(
      solicitudService.editar(
        solicitud.id,
        { motivo: "Edición ante inconsistencia" },
        usuarioId,
      ),
    ).rejects.toMatchObject({
      statusCode: 500,
      isOperational: false,
    });

    expect(buscarEquipo).toHaveBeenCalledTimes(1);
  });

  it("devuelve NotFound al aprobar una solicitud inexistente", async () => {
    await expect(
      solicitudService.aprobar(999999, usuarioId, "admin"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("devuelve NotFound al iniciar un préstamo inexistente", async () => {
    await expect(
      solicitudService.iniciarPrestamo(999999, usuarioId),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rechaza iniciar un préstamo si la solicitud todavía no fue aprobada", async () => {
    const equipo = await crearEquipo();
    const solicitud = await crearSolicitud(equipo.id, "pendiente");

    await expect(
      solicitudService.iniciarPrestamo(solicitud.id, usuarioId),
    ).rejects.toBeInstanceOf(ValidationError);

    const solicitudPersistida = await Solicitud.findByPk(solicitud.id);
    const equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("pendiente");
    expect(equipoPersistido?.estado).toBe("disponible");
  });

  it("devuelve NotFound al cancelar una solicitud inexistente", async () => {
    await expect(
      solicitudService.cancelar(999999, usuarioId),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("devuelve NotFound al rechazar una solicitud inexistente", async () => {
    await expect(
      solicitudService.rechazar(999999, usuarioId),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("devuelve NotFound al consultar el historial de una solicitud inexistente", async () => {
    await expect(
      solicitudService.obtenerHistorial(999999),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});