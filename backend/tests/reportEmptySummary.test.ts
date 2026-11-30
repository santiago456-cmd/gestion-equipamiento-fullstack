import {
  afterAll,
  describe,
  expect,
  it,
} from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { generarReporteResumenAdmin } from "../src/services/ReportService.js";

describe("ReportService con datos vacíos", () => {
  afterAll(async () => {
    await sequelize.close();
  });

  it("genera el PDF de resumen cuando no hay solicitudes ni equipos", async () => {
    const reporte = await generarReporteResumenAdmin();

    expect(Buffer.isBuffer(reporte)).toBe(true);
    expect(reporte.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(reporte.length).toBeGreaterThan(100);
  });
});