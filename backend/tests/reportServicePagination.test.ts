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
import { generarReporteHistorialUsuario } from "../src/services/ReportService.js";

describe("paginación de reportes de historial", () => {
  let usuarioId: number;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario reporte multipágina",
      email: "usuario_reporte_multipagina_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    usuarioId = usuario.id;

    const equipo = await Equipo.create({
      codigoInventario: "EQ-REPORTE-MULTIPAGINA",
      nombre: "Equipo para reporte multipágina",
      categoria: "Pruebas de reportes",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });

    await Solicitud.bulkCreate(
      Array.from({ length: 50 }, (_, indice) => ({
        equipoId: equipo.id,
        usuarioId,
        fechaRetiro: "2035-04-01",
        fechaDevolucion: "2035-04-05",
        motivo: `Solicitud de prueba número ${indice + 1}`,
        estado: "devuelta" as const,
        autorizadoPor: usuarioId,
      })),
    );
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("genera más de una página cuando el historial supera el espacio disponible", async () => {
    const reporte = await generarReporteHistorialUsuario(
      usuarioId,
      "2035-01-01",
      "2035-12-31",
    );

    expect(Buffer.isBuffer(reporte)).toBe(true);
    expect(reporte.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const contenidoPDF = reporte.toString("latin1");
    const paginas = contenidoPDF.match(/\/Type\s*\/Page\b/g) ?? [];

    expect(paginas.length).toBeGreaterThan(1);
  });
});