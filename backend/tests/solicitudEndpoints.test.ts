import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import type { Express } from "express";
import type { Server } from "http";

import { createApp } from "../src/app.js";
import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { HistorialSolicitud } from "../src/models/HistorialSolicitudes.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";

const PASSWORD = "Password123";

describe("Endpoints de solicitudes", () => {
  let app: Express;
  let server: Server;
  let usuarioAgent: ReturnType<typeof request.agent>;
  let adminAgent: ReturnType<typeof request.agent>;
  let usuarioId: number;
  let adminId: number;

  beforeAll(async () => {
    app = createApp();
    server = app.listen(0);

    const passwordHash = await bcrypt.hash(PASSWORD, 10);

    const usuario = await Usuario.create({
      nombre: "Usuario Endpoints",
      email: "usuario_endpoints_test@test.com",
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    const admin = await Usuario.create({
      nombre: "Admin Endpoints",
      email: "admin_endpoints_test@test.com",
      passwordHash,
      rol: "admin",
      activo: true,
      emailVerificado: true,
    });

    usuarioId = usuario.id;
    adminId = admin.id;

    usuarioAgent = request.agent(app);
    adminAgent = request.agent(app);

    const loginUsuario = await usuarioAgent
      .post("/api/auth/login")
      .send({
        email: "usuario_endpoints_test@test.com",
        password: PASSWORD,
      });

    const loginAdmin = await adminAgent
      .post("/api/auth/login")
      .send({
        email: "admin_endpoints_test@test.com",
        password: PASSWORD,
      });

    expect(loginUsuario.status).toBe(200);
    expect(loginAdmin.status).toBe(200);
  });

  afterAll(async () => {
    await sequelize.close();

    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  });

  async function crearEquipo(codigo: string): Promise<Equipo> {
    return Equipo.create({
      codigoInventario: codigo,
      nombre: `Equipo ${codigo}`,
      categoria: "Prueba endpoints",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });
  }

  async function crearSolicitud(
    equipoId: number,
    estado: "pendiente" | "aprobada" | "en_prestamo" = "pendiente",
  ): Promise<Solicitud> {
    return Solicitud.create({
      equipoId,
      usuarioId,
      fechaRetiro: "2030-10-01",
      fechaDevolucion: "2030-10-05",
      motivo: "Solicitud para prueba de endpoints",
      estado,
      autorizadoPor: estado === "pendiente" ? null : adminId,
    });
  }

  it("lista solicitudes aplicando filtros y paginación", async () => {
    const equipo = await crearEquipo("EQ-ENDPOINT-LISTADO");
    const solicitud = await crearSolicitud(equipo.id);

    const respuesta = await usuarioAgent.get(
      `/api/solicitudes?equipoId=${equipo.id}&page=1&limit=10`,
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.ok).toBe(true);
    expect(respuesta.body.totalItems).toBe(1);
    expect(respuesta.body.page).toBe(1);
    expect(respuesta.body.limit).toBe(10);
    expect(respuesta.body.data).toHaveLength(1);
    expect(respuesta.body.data[0].id).toBe(solicitud.id);
  });

  it("devuelve el historial de una solicitud en orden cronológico", async () => {
    const equipo = await crearEquipo("EQ-ENDPOINT-HISTORIAL");
    const solicitud = await crearSolicitud(equipo.id);

    await HistorialSolicitud.create({
      solicitudId: solicitud.id,
      usuarioId,
      accion: "creacion",
      fechaHora: new Date("2030-01-01T10:00:00.000Z"),
      valorAnterior: null,
      valorNuevo: "pendiente",
    });

    await HistorialSolicitud.create({
      solicitudId: solicitud.id,
      usuarioId: adminId,
      accion: "aprobacion",
      fechaHora: new Date("2030-01-02T10:00:00.000Z"),
      valorAnterior: "pendiente",
      valorNuevo: "aprobada",
    });

    const respuesta = await usuarioAgent.get(
      `/api/solicitudes/${solicitud.id}/historial`,
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.ok).toBe(true);
    expect(respuesta.body.data).toHaveLength(2);
    expect(
      respuesta.body.data.map(
        (registro: { accion: string }) => registro.accion,
      ),
    ).toEqual(["creacion", "aprobacion"]);
  });

  it("permite el resumen del dashboard a admin y lo deniega a usuario", async () => {
    const respuestaUsuario = await usuarioAgent.get(
      "/api/solicitudes/dashboard/resumen",
    );

    expect(respuestaUsuario.status).toBe(403);

    const respuestaAdmin = await adminAgent.get(
      "/api/solicitudes/dashboard/resumen",
    );

    expect(respuestaAdmin.status).toBe(200);
    expect(respuestaAdmin.body.ok).toBe(true);
    expect(respuestaAdmin.body.data).toHaveProperty("pendientes");
    expect(respuestaAdmin.body.data).toHaveProperty("aprobadas");
    expect(respuestaAdmin.body.data).toHaveProperty("vencidas");
    expect(respuestaAdmin.body.data).toHaveProperty("equiposDisponibles");
    expect(respuestaAdmin.body.data).toHaveProperty("solicitudesRecientes");
  });

  it("permite editar y cancelar una solicitud propia pendiente", async () => {
    const equipo = await crearEquipo("EQ-ENDPOINT-EDITAR-CANCELAR");
    const solicitudParaEditar = await crearSolicitud(equipo.id);

    const respuestaEdicion = await usuarioAgent
      .put(`/api/solicitudes/${solicitudParaEditar.id}`)
      .send({
        fechaRetiro: "2030-10-02",
        fechaDevolucion: "2030-10-06",
        motivo: "Motivo actualizado para la prueba",
      });

    expect(respuestaEdicion.status).toBe(200);
    expect(respuestaEdicion.body.ok).toBe(true);
    expect(respuestaEdicion.body.data.motivo).toBe(
      "Motivo actualizado para la prueba",
    );

    const solicitudParaCancelar = await crearSolicitud(equipo.id);

    const respuestaCancelacion = await usuarioAgent.patch(
      `/api/solicitudes/${solicitudParaCancelar.id}/cancelar`,
    );

    expect(respuestaCancelacion.status).toBe(200);
    expect(respuestaCancelacion.body.ok).toBe(true);
    expect(respuestaCancelacion.body.data.estado).toBe("cancelada");
  });

  it("permite que admin rechace una solicitud pendiente", async () => {
    const equipo = await crearEquipo("EQ-ENDPOINT-RECHAZAR");
    const solicitud = await crearSolicitud(equipo.id);

    const respuesta = await adminAgent.patch(
      `/api/solicitudes/${solicitud.id}/rechazar`,
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.ok).toBe(true);
    expect(respuesta.body.data.estado).toBe("rechazada");
  });

  it("registra aprobación, entrega y devolución mediante los endpoints", async () => {
    const equipo = await crearEquipo("EQ-ENDPOINT-CICLO");
    const solicitud = await crearSolicitud(equipo.id);

    const respuestaAprobacion = await adminAgent.patch(
      `/api/solicitudes/${solicitud.id}/aprobar`,
    );

    expect(respuestaAprobacion.status).toBe(200);
    expect(respuestaAprobacion.body.data.estado).toBe("aprobada");

    const respuestaEntrega = await adminAgent.patch(
      `/api/solicitudes/${solicitud.id}/retirar`,
    );

    expect(respuestaEntrega.status).toBe(200);
    expect(respuestaEntrega.body.data.estado).toBe("en_prestamo");

    const equipoPrestado = await Equipo.findByPk(equipo.id);
    expect(equipoPrestado?.estado).toBe("prestado");

    const respuestaDevolucion = await usuarioAgent.patch(
      `/api/solicitudes/${solicitud.id}/devolver`,
    );

    expect(respuestaDevolucion.status).toBe(200);
    expect(respuestaDevolucion.body.data.estado).toBe("devuelta");

    const equipoDevuelto = await Equipo.findByPk(equipo.id);
    expect(equipoDevuelto?.estado).toBe("disponible");
  });
});