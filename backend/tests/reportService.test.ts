import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import {
  generarReporteHistorialUsuario,
  generarReporteResumenAdmin,
} from "../src/services/ReportService.js";

describe("ReportService", () => {
  let usuarioId: number;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario Reportes",
      email: "usuario_reportes_test@test.com",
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
    estado: "disponible" | "prestado" = "disponible",
  ): Promise<Equipo> {
    return Equipo.create({
      codigoInventario,
      nombre: `Equipo ${codigoInventario}`,
      categoria: "Reportes automatizados",
      estado,
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });
  }

  function verificarPDF(buffer: Buffer): void {
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(100);
  }

  it("genera un PDF de historial aunque no exista el usuario ni haya solicitudes", async () => {
    const reporte = await generarReporteHistorialUsuario(
      999999,
      "2030-01-01",
      "2030-12-31",
    );

    verificarPDF(reporte);
  });

  it("genera un PDF de historial con solicitudes del usuario en el rango", async () => {
    const equipo = await crearEquipo("EQ-REPORTE-HISTORIAL");

    await Solicitud.create({
      equipoId: equipo.id,
      usuarioId,
      fechaRetiro: "2030-04-01",
      fechaDevolucion: "2030-04-05",
      motivo: "Prueba de generación del reporte de historial",
      estado: "devuelta",
      autorizadoPor: usuarioId,
    });

    const reporte = await generarReporteHistorialUsuario(
      usuarioId,
      "2030-01-01",
      "2030-12-31",
    );

    verificarPDF(reporte);
  });

  it("genera un PDF de resumen administrativo con categorías y préstamos vencidos", async () => {
    const equipo = await crearEquipo(
      "EQ-REPORTE-VENCIDO",
      "prestado",
    );

    await Solicitud.create({
      equipoId: equipo.id,
      usuarioId,
      fechaRetiro: "2020-01-01",
      fechaDevolucion: "2020-01-05",
      motivo: "Prueba de solicitud vencida en el reporte",
      estado: "en_prestamo",
      autorizadoPor: usuarioId,
    });

    const reporte = await generarReporteResumenAdmin();

    verificarPDF(reporte);
  });
});