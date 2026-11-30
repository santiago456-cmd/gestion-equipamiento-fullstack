import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import type { Express } from "express";
import type { Server } from "http";

import { createApp } from "../src/app.js";
import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { HistorialSolicitud } from "../src/models/HistorialSolicitudes.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import { solicitudService } from "../src/services/solicitudService.js";

const JWT_EMAIL_SECRET =
  process.env.JWT_EMAIL_SECRET || "secreto_email_para_pruebas_456";

describe("Pruebas del Dominio de Solicitudes y Equipos", () => {
  let app: Express;
  let server: Server;
  let agent: ReturnType<typeof request.agent>;
  let usuarioId: number;
  let otroUsuarioId: number;
  let adminId: number;

  beforeAll(async () => {
    app = createApp();
    server = app.listen(0);

    const registro = await request(app).post("/api/auth/register").send({
      email: "alumno_test@test.com",
      password: "Password123",
      nombre: "Alumno Test",
      rol: "usuario",
    });

    usuarioId = registro.body.data.id;

    const confirmationToken = jwt.sign(
      { id: usuarioId, type: "email-confirmation" },
      JWT_EMAIL_SECRET,
      { expiresIn: "24h" },
    );

    await request(app).get(`/api/auth/confirmar/${confirmationToken}`);

    const otroUsuario = await Usuario.create({
      nombre: "Otro Usuario Test",
      email: "otro_usuario_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });
    otroUsuarioId = otroUsuario.id;

    const admin = await Usuario.create({
      nombre: "Admin Test",
      email: "admin_solicitudes_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "admin",
      activo: true,
      emailVerificado: true,
    });
    adminId = admin.id;

    agent = request.agent(app);
    await agent.post("/api/auth/login").send({
      email: "alumno_test@test.com",
      password: "Password123",
    });
  });

  afterAll(async () => {
    await sequelize.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function crearEquipo(
    codigoInventario: string,
    estado: "disponible" | "prestado" | "mantenimiento" | "baja" =
      "disponible",
  ): Promise<Equipo> {
    return Equipo.create({
      codigoInventario,
      nombre: `Equipo ${codigoInventario}`,
      categoria: "Prueba",
      estado,
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de Pruebas",
    });
  }

  async function crearSolicitud(
    equipoId: number,
    estado: "pendiente" | "aprobada" | "en_prestamo" = "pendiente",
    fechaRetiro = "2030-07-01",
    fechaDevolucion = "2030-07-05",
    solicitanteId = usuarioId,
  ): Promise<Solicitud> {
    return Solicitud.create({
      equipoId,
      usuarioId: solicitanteId,
      fechaRetiro,
      fechaDevolucion,
      motivo: "Prueba automatizada",
      estado,
      autorizadoPor: estado === "pendiente" ? null : usuarioId,
    });
  }

  it("rechaza aprobar solicitudes sin autenticación (401)", async () => {
    const res = await request(app)
      .patch("/api/solicitudes/1/aprobar")
      .send();

    expect(res.status).toBe(401);
  });

  it("rechaza aprobar solicitudes con rol de usuario (403)", async () => {
    const res = await agent.patch("/api/solicitudes/1/aprobar").send();

    expect(res.status).toBe(403);
  });

  it("lista las solicitudes aplicando filtros opcionales (200)", async () => {
    const res = await agent.get("/api/solicitudes?estado=pendiente&limit=10");

    expect(res.status).toBe(200);
    expect(res.body).toBeDefined();
  });

  it("devuelve error al buscar una solicitud inexistente (404)", async () => {
    const res = await agent.get("/api/solicitudes/99999");

    expect(res.status).toBe(404);
  });

  it("rechaza crear solicitudes con fechas inconsistentes (400)", async () => {
    const equipo = await crearEquipo("EQ-TEST-FECHAS");

    const res = await agent.post("/api/solicitudes").send({
      equipoId: equipo.id,
      fechaRetiro: "2030-06-25",
      fechaDevolucion: "2030-06-20",
      motivo: "Práctica de laboratorio",
    });

    expect(res.status).toBe(400);
  });

  it("devuelve 404 al operar sobre una solicitud inexistente", async () => {
    const res = await agent.patch("/api/solicitudes/999/devolver").send();

    expect(res.status).toBe(404);
  });

  it("crea correctamente una solicitud válida (201)", async () => {
    const equipo = await crearEquipo("EQ-TEST-CREACION");

    const res = await agent.post("/api/solicitudes").send({
      equipoId: equipo.id,
      fechaRetiro: "2030-07-01",
      fechaDevolucion: "2030-07-05",
      motivo: "Prueba automatizada",
    });

    expect(res.status).toBe(201);
  });

  it("obtiene el detalle de una solicitud existente (200)", async () => {
    const equipo = await crearEquipo("EQ-TEST-DETALLE");
    const solicitud = await crearSolicitud(equipo.id);

    const res = await agent.get(`/api/solicitudes/${solicitud.id}`);

    expect(res.status).toBe(200);
  });

  it("rechaza una solicitud si existe una aprobada con fechas superpuestas (400)", async () => {
    const equipo = await crearEquipo("EQ-TEST-SOLAPAMIENTO");

    await crearSolicitud(
      equipo.id,
      "aprobada",
      "2030-08-01",
      "2030-08-10",
    );

    const res = await agent.post("/api/solicitudes").send({
      equipoId: equipo.id,
      fechaRetiro: "2030-08-05",
      fechaDevolucion: "2030-08-15",
      motivo: "Solicitud superpuesta",
    });

    expect(res.status).toBe(400);
  });

  it("impide devolver una solicitud que no está en préstamo (400)", async () => {
    const equipo = await crearEquipo("EQ-TEST-DEVOLUCION");
    const solicitud = await crearSolicitud(equipo.id);

    const res = await agent
      .patch(`/api/solicitudes/${solicitud.id}/devolver`)
      .send();

    expect(res.status).toBe(400);
  });

  it("bloquea editar y cancelar solicitudes ajenas", async () => {
    const equipo = await crearEquipo("EQ-TEST-PROPIEDAD-PENDIENTE");
    const solicitudAjena = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-08-20",
      "2030-08-25",
      otroUsuarioId,
    );

    const respuestaEdicion = await agent
      .put(`/api/solicitudes/${solicitudAjena.id}`)
      .send({
        fechaRetiro: "2030-08-21",
        fechaDevolucion: "2030-08-26",
        motivo: "Intento de edición ajena",
      });

    const respuestaCancelacion = await agent
      .patch(`/api/solicitudes/${solicitudAjena.id}/cancelar`)
      .send();

    expect(respuestaEdicion.status).toBe(403);
    expect(respuestaCancelacion.status).toBe(403);

    const solicitudPersistida = await Solicitud.findByPk(solicitudAjena.id);

    expect(solicitudPersistida?.estado).toBe("pendiente");
    expect(solicitudPersistida?.fechaRetiro).toBe("2030-08-20");
    expect(solicitudPersistida?.motivo).toBe("Prueba automatizada");
  });

  it("bloquea devoluciones ajenas y permite que un admin las registre", async () => {
    const equipo = await crearEquipo(
      "EQ-TEST-PROPIEDAD-PRESTAMO",
      "prestado",
    );
    const prestamoAjeno = await crearSolicitud(
      equipo.id,
      "en_prestamo",
      "2030-09-01",
      "2030-09-05",
      otroUsuarioId,
    );

    const respuestaDevolucionAjena = await agent
      .patch(`/api/solicitudes/${prestamoAjeno.id}/devolver`)
      .send();

    expect(respuestaDevolucionAjena.status).toBe(403);

    let solicitudPersistida = await Solicitud.findByPk(prestamoAjeno.id);
    let equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("en_prestamo");
    expect(equipoPersistido?.estado).toBe("prestado");

    await solicitudService.devolver(prestamoAjeno.id, adminId, "admin");

    solicitudPersistida = await Solicitud.findByPk(prestamoAjeno.id);
    equipoPersistido = await Equipo.findByPk(equipo.id);

    expect(solicitudPersistida?.estado).toBe("devuelta");
    expect(equipoPersistido?.estado).toBe("disponible");
  });

  it("aprobar reserva el equipo, retirarlo lo presta y devolverlo lo libera", async () => {
    const equipo = await crearEquipo("EQ-TEST-CICLO-PRESTAMO");
    const solicitud = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-12-01",
      "2030-12-05",
    );

    await solicitudService.aprobar(solicitud.id, usuarioId, "admin");

    let solicitudActualizada = await Solicitud.findByPk(solicitud.id);
    let equipoActualizado = await Equipo.findByPk(equipo.id);

    expect(solicitudActualizada?.estado).toBe("aprobada");
    expect(equipoActualizado?.estado).toBe("disponible");

    await solicitudService.iniciarPrestamo(solicitud.id, usuarioId);

    solicitudActualizada = await Solicitud.findByPk(solicitud.id);
    equipoActualizado = await Equipo.findByPk(equipo.id);

    expect(solicitudActualizada?.estado).toBe("en_prestamo");
    expect(equipoActualizado?.estado).toBe("prestado");

    await solicitudService.devolver(
      solicitud.id,
      usuarioId,
      "usuario",
    );

    solicitudActualizada = await Solicitud.findByPk(solicitud.id);
    equipoActualizado = await Equipo.findByPk(equipo.id);

    expect(solicitudActualizada?.estado).toBe("devuelta");
    expect(equipoActualizado?.estado).toBe("disponible");

    const historial = await HistorialSolicitud.findAll({
      where: { solicitudId: solicitud.id },
      order: [["fechaHora", "ASC"]],
    });

    expect(historial.map((registro) => registro.accion)).toEqual([
      "aprobacion",
      "entrega",
      "devolucion",
    ]);
  });

  it("cancelar o rechazar solicitudes pendientes no libera un equipo prestado", async () => {
    const equipo = await crearEquipo(
      "EQ-TEST-PENDIENTES-PRESTADO",
      "prestado",
    );

    await crearSolicitud(
      equipo.id,
      "en_prestamo",
      "2030-09-01",
      "2030-09-05",
    );

    const solicitudPendienteCancelada = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-09-10",
      "2030-09-15",
    );

    const solicitudPendienteRechazada = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-09-20",
      "2030-09-25",
    );

    await solicitudService.cancelar(
      solicitudPendienteCancelada.id,
      usuarioId,
    );
    await solicitudService.rechazar(
      solicitudPendienteRechazada.id,
      usuarioId,
    );

    const equipoActualizado = await Equipo.findByPk(equipo.id);
    const solicitudCanceladaActualizada = await Solicitud.findByPk(
      solicitudPendienteCancelada.id,
    );
    const solicitudRechazadaActualizada = await Solicitud.findByPk(
      solicitudPendienteRechazada.id,
    );

    expect(equipoActualizado?.estado).toBe("prestado");
    expect(solicitudCanceladaActualizada?.estado).toBe("cancelada");
    expect(solicitudRechazadaActualizada?.estado).toBe("rechazada");
  });

  it("no permite aprobar simultáneamente dos solicitudes superpuestas del mismo equipo", async () => {
    const equipo = await crearEquipo("EQ-TEST-APROBACION-CONCURRENTE");
    const solicitudA = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-10-01",
      "2030-10-10",
    );
    const solicitudB = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-10-05",
      "2030-10-15",
    );

    const resultados = await Promise.allSettled([
      solicitudService.aprobar(solicitudA.id, usuarioId, "admin"),
      solicitudService.aprobar(solicitudB.id, usuarioId, "admin"),
    ]);

    expect(
      resultados.filter((resultado) => resultado.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      resultados.filter((resultado) => resultado.status === "rejected"),
    ).toHaveLength(1);

    const solicitudesAprobadas = await Solicitud.count({
      where: { equipoId: equipo.id, estado: "aprobada" },
    });
    const solicitudesPendientes = await Solicitud.count({
      where: { equipoId: equipo.id, estado: "pendiente" },
    });

    expect(solicitudesAprobadas).toBe(1);
    expect(solicitudesPendientes).toBe(1);
  });

  it("revierte la aprobación si falla la escritura del historial", async () => {
    const equipo = await crearEquipo("EQ-TEST-ROLLBACK");
    const solicitud = await crearSolicitud(
      equipo.id,
      "pendiente",
      "2030-11-01",
      "2030-11-05",
    );

    const historialCreateSpy = vi
      .spyOn(HistorialSolicitud, "create")
      .mockRejectedValueOnce(new Error("Fallo simulado al guardar historial"));

    try {
      await expect(
        solicitudService.aprobar(solicitud.id, usuarioId, "admin"),
      ).rejects.toThrow("Fallo simulado al guardar historial");
    } finally {
      historialCreateSpy.mockRestore();
    }

    const solicitudActualizada = await Solicitud.findByPk(solicitud.id);
    const equipoActualizado = await Equipo.findByPk(equipo.id);
    const historialCreado = await HistorialSolicitud.count({
      where: { solicitudId: solicitud.id },
    });

    expect(solicitudActualizada?.estado).toBe("pendiente");
    expect(solicitudActualizada?.autorizadoPor).toBeNull();
    expect(equipoActualizado?.estado).toBe("disponible");
    expect(historialCreado).toBe(0);
  });
});