import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "bullmq";

import type { ReportJobData } from "../src/queues/reportsQueue.js";
import { requestContext } from "../src/middlewares/requestContext.js";
import {
  createReportsProcessor,
  type ReportsProcessorDependencies,
  type ReportsProcessorJob,
  type ReportUser,
} from "../src/workers/reportsProcessor.js";

const FECHA_REFERENCIA = new Date("2026-05-20T12:00:00.000Z");
const PDF_DE_PRUEBA = Buffer.from("%PDF-1.7 reporte de prueba");

function crearDependencies(
  overrides: Partial<ReportsProcessorDependencies> = {},
): ReportsProcessorDependencies {
  return {
    findActiveVerifiedUsers: vi.fn(async () => []),
    findActiveAdmins: vi.fn(async () => []),
    findUserById: vi.fn(async () => null),
    addJob: vi.fn(async () => undefined),
    generateHistoryReport: vi.fn(async () => PDF_DE_PRUEBA),
    generateAdminReport: vi.fn(async () => PDF_DE_PRUEBA),
    sendReportEmail: vi.fn(async () => undefined),
    now: vi.fn(() => FECHA_REFERENCIA),
    ...overrides,
  };
}

function crearJob(
  data: ReportJobData,
  id = "job-test",
): ReportsProcessorJob {
  return {
    id,
    name: data.type,
    data,
  } as Job<ReportJobData>;
}

describe("reportsProcessor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("encola reportes de historial y resumen para el mes anterior", async () => {
    const usuario: ReportUser = {
      id: 21,
      email: "usuario@test.com",
      nombre: "Usuario",
    };
    const admin: ReportUser = {
      id: 22,
      email: "admin@test.com",
      nombre: "Administrador",
    };

    let requestIdDuranteConsulta: string | undefined;

    const dependencies = crearDependencies({
      findActiveVerifiedUsers: vi.fn(async () => {
        requestIdDuranteConsulta =
          requestContext.getStore()?.requestId;
        return [usuario];
      }),
      findActiveAdmins: vi.fn(async () => [admin]),
    });

    const processor = createReportsProcessor(dependencies);

    await processor(
      crearJob(
        { type: "scheduler-monthly-reports" },
        "scheduler-1",
      ),
    );

    expect(requestIdDuranteConsulta).toBe("job-scheduler-1");

    expect(
      dependencies.findActiveVerifiedUsers,
    ).toHaveBeenCalledTimes(1);
    expect(dependencies.findActiveAdmins).toHaveBeenCalledTimes(1);

    expect(dependencies.addJob).toHaveBeenNthCalledWith(
      1,
      "user-history-report",
      {
        type: "user-history-report",
        usuarioId: usuario.id,
        desde: "2026-04-01",
        hasta: "2026-04-30",
      },
    );

    expect(dependencies.addJob).toHaveBeenNthCalledWith(
      2,
      "dashboard-summary-report",
      {
        type: "dashboard-summary-report",
        adminEmail: admin.email,
        adminNombre: admin.nombre,
      },
    );
  });

  it("no genera ni envía un historial si el usuario no existe", async () => {
    const dependencies = crearDependencies();
    const processor = createReportsProcessor(dependencies);

    await processor(
      crearJob({
        type: "user-history-report",
        usuarioId: 999,
        desde: "2026-04-01",
        hasta: "2026-04-30",
      }),
    );

    expect(dependencies.findUserById).toHaveBeenCalledWith(999);
    expect(
      dependencies.generateHistoryReport,
    ).not.toHaveBeenCalled();
    expect(dependencies.sendReportEmail).not.toHaveBeenCalled();
  });

  it("genera y envía el historial del usuario encontrado", async () => {
    const usuario: ReportUser = {
      id: 31,
      email: "historial@test.com",
      nombre: "Usuario Historial",
    };

    const dependencies = crearDependencies({
      findUserById: vi.fn(async () => usuario),
    });
    const processor = createReportsProcessor(dependencies);

    await processor(
      crearJob({
        type: "user-history-report",
        usuarioId: usuario.id,
        desde: "2026-04-01",
        hasta: "2026-04-30",
      }),
    );

    expect(dependencies.generateHistoryReport).toHaveBeenCalledWith(
      usuario.id,
      "2026-04-01",
      "2026-04-30",
    );

    expect(dependencies.sendReportEmail).toHaveBeenCalledWith(
      usuario.email,
      usuario.nombre,
      "Tu historial mensual de solicitudes",
      "<p>Adjuntamos tu historial de solicitudes del último mes.</p>",
      PDF_DE_PRUEBA,
      "historial-2026-04-01.pdf",
    );
  });

  it("genera y envía el resumen administrativo", async () => {
    const dependencies = crearDependencies();
    const processor = createReportsProcessor(dependencies);

    await processor(
      crearJob({
        type: "dashboard-summary-report",
        adminEmail: "admin@test.com",
        adminNombre: "Admin",
      }),
    );

    expect(
      dependencies.generateAdminReport,
    ).toHaveBeenCalledTimes(1);

    expect(dependencies.sendReportEmail).toHaveBeenCalledWith(
      "admin@test.com",
      "Admin",
      "Resumen mensual del sistema",
      "<p>Adjuntamos el resumen general del sistema correspondiente a este mes.</p>",
      PDF_DE_PRUEBA,
      "resumen-admin-2026-05-20.pdf",
    );
  });

  it("propaga errores del envío para permitir reintentos de BullMQ", async () => {
    const errorEnvio = new Error("Fallo simulado al enviar el correo");

    const dependencies = crearDependencies({
      findUserById: vi.fn(async () => ({
        id: 41,
        email: "fallo@test.com",
        nombre: "Usuario con fallo",
      })),
      sendReportEmail: vi.fn(async () => {
        throw errorEnvio;
      }),
    });
    const processor = createReportsProcessor(dependencies);

    await expect(
      processor(
        crearJob({
          type: "user-history-report",
          usuarioId: 41,
          desde: "2026-04-01",
          hasta: "2026-04-30",
        }),
      ),
    ).rejects.toBe(errorEnvio);
  });

  it("ignora con seguridad un tipo de trabajo desconocido", async () => {
    const dependencies = crearDependencies();
    const processor = createReportsProcessor(dependencies);
    const jobDesconocido = {
      id: "job-unknown",
      name: "unknown-report",
      data: { type: "unknown-report" },
    } as unknown as Job<ReportJobData>;

    await expect(
      processor(jobDesconocido),
    ).resolves.toBeUndefined();

    expect(dependencies.addJob).not.toHaveBeenCalled();
    expect(dependencies.sendReportEmail).not.toHaveBeenCalled();
  });
});