import { beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../src/config/env.js";
import type { ReportJobData } from "../src/queues/reportsQueue.js";
import type {
  ReportsProcessorJob,
  ReportUser,
} from "../src/workers/reportsProcessor.js";

const bullMocks = vi.hoisted(() => {
  let processor: unknown;

  const workerInstance = {
    on: vi.fn(),
  };

  const WorkerMock = vi.fn(function WorkerMockConstructor(
    ...args: unknown[]
  ) {
    processor = args[1];
    return workerInstance;
  });

  return {
    workerInstance,
    WorkerMock,
    getProcessor: () => processor,
    resetProcessor: () => {
      processor = undefined;
    },
  };
});

const associationMocks = vi.hoisted(() => ({
  setupAssociations: vi.fn(),
}));

const queueMocks = vi.hoisted(() => ({
  add: vi.fn(async (_name: string, _data: unknown) => undefined),
}));

const repositoryMocks = vi.hoisted(() => {
  const findAll = vi.fn(async (_options: unknown): Promise<ReportUser[]> => []);
  const findById = vi.fn(
    async (_id: number): Promise<ReportUser | null> => null,
  );
  const repositoryInstance = { findAll, findById };

  const UsuarioRepositoryMock = vi.fn(
    function UsuarioRepositoryMockConstructor() {
      return repositoryInstance;
    },
  );

  return {
    findAll,
    findById,
    UsuarioRepositoryMock,
  };
});

const reportServiceMocks = vi.hoisted(() => ({
  generarReporteHistorialUsuario: vi.fn(
    async (
      _usuarioId: number,
      _desde: string,
      _hasta: string,
    ): Promise<Buffer> => Buffer.from("%PDF-1.7 historial"),
  ),
  generarReporteResumenAdmin: vi.fn(
    async (): Promise<Buffer> => Buffer.from("%PDF-1.7 resumen"),
  ),
}));

const emailServiceMocks = vi.hoisted(() => ({
  sendReportEmail: vi.fn(
    async (
      _to: string,
      _nombre: string,
      _asunto: string,
      _cuerpoHtml: string,
      _pdfBuffer: Buffer,
      _nombreArchivo: string,
    ): Promise<void> => {},
  ),
}));

vi.mock("bullmq", () => ({
  Worker: bullMocks.WorkerMock,
}));

vi.mock("../src/models/associations.js", () => ({
  setupAssociations: associationMocks.setupAssociations,
}));

vi.mock("../src/queues/reportsQueue.js", () => ({
  reportsQueue: {
    add: queueMocks.add,
  },
}));

vi.mock("../src/repositories/UsuarioRepository.js", () => ({
  UsuarioRepository: repositoryMocks.UsuarioRepositoryMock,
}));

vi.mock("../src/services/ReportService.js", () => ({
  generarReporteHistorialUsuario:
    reportServiceMocks.generarReporteHistorialUsuario,
  generarReporteResumenAdmin:
    reportServiceMocks.generarReporteResumenAdmin,
}));

vi.mock("../src/services/EmailService.js", () => ({
  sendReportEmail: emailServiceMocks.sendReportEmail,
}));

import { createReportsWorker } from "../src/workers/reportsWorker.js";

const PDF_DE_PRUEBA = Buffer.from("%PDF-1.7 reporte de prueba");

const usuarioPrueba: ReportUser = {
  id: 41,
  email: "usuario_reportes_worker@test.com",
  nombre: "Usuario Reportes",
};

const adminPrueba: ReportUser = {
  id: 42,
  email: "admin_reportes_worker@test.com",
  nombre: "Admin Reportes",
};

function crearJob(
  data: ReportJobData,
  id = "job-test",
): ReportsProcessorJob {
  return {
    id,
    name: data.type,
    data,
  };
}

function crearWorkerYObtenerProcessor(): (
  job: ReportsProcessorJob,
) => Promise<void> {
  createReportsWorker();

  const processor = bullMocks.getProcessor();

  if (typeof processor !== "function") {
    throw new Error("El worker no registró su función procesadora.");
  }

  return processor as (job: ReportsProcessorJob) => Promise<void>;
}

describe("reportsWorker", () => {
  beforeEach(() => {
    bullMocks.WorkerMock.mockClear();
    bullMocks.workerInstance.on.mockClear();
    bullMocks.resetProcessor();

    associationMocks.setupAssociations.mockClear();

    queueMocks.add.mockClear();
    queueMocks.add.mockResolvedValue(undefined);

    repositoryMocks.findAll.mockClear();
    repositoryMocks.findAll.mockResolvedValue([]);
    repositoryMocks.findById.mockClear();
    repositoryMocks.findById.mockResolvedValue(null);

    reportServiceMocks.generarReporteHistorialUsuario.mockClear();
    reportServiceMocks.generarReporteHistorialUsuario.mockResolvedValue(
      PDF_DE_PRUEBA,
    );
    reportServiceMocks.generarReporteResumenAdmin.mockClear();
    reportServiceMocks.generarReporteResumenAdmin.mockResolvedValue(
      PDF_DE_PRUEBA,
    );

    emailServiceMocks.sendReportEmail.mockClear();
    emailServiceMocks.sendReportEmail.mockResolvedValue(undefined);
  });

  it("crea el worker de reportes con Redis y registra eventos", () => {
    const worker = createReportsWorker();

    expect(associationMocks.setupAssociations).toHaveBeenCalledTimes(1);
    expect(bullMocks.WorkerMock).toHaveBeenCalledWith(
      "reports",
      expect.any(Function),
      {
        connection: {
          host: env.redis.host,
          port: env.redis.port,
        },
      },
    );
    expect(worker).toBe(bullMocks.workerInstance);

    const registros = bullMocks.workerInstance.on.mock.calls as unknown as Array<
      [string, (...args: unknown[]) => void]
    >;

    expect(registros.map(([evento]) => evento)).toEqual([
      "completed",
      "failed",
    ]);

    const callbackCompletado = registros.find(
      ([evento]) => evento === "completed",
    )?.[1];
    const callbackFallido = registros.find(
      ([evento]) => evento === "failed",
    )?.[1];

    expect(callbackCompletado).toBeDefined();
    expect(callbackFallido).toBeDefined();

    expect(() =>
      callbackCompletado?.({ id: "job-completado" }),
    ).not.toThrow();

    expect(() =>
      callbackFallido?.(
        { id: "job-fallido" },
        new Error("Fallo simulado"),
      ),
    ).not.toThrow();
  });

  it("conecta el trabajo mensual con los filtros del repositorio y la cola", async () => {
    repositoryMocks.findAll
      .mockResolvedValueOnce([usuarioPrueba])
      .mockResolvedValueOnce([adminPrueba]);

    const processor = crearWorkerYObtenerProcessor();

    await processor(
      crearJob(
        { type: "scheduler-monthly-reports" },
        "scheduler-integracion",
      ),
    );

    expect(repositoryMocks.findAll).toHaveBeenNthCalledWith(1, {
      where: {
        activo: true,
        emailVerificado: true,
      },
    });

    expect(repositoryMocks.findAll).toHaveBeenNthCalledWith(2, {
      where: {
        rol: "admin",
        activo: true,
      },
    });

    expect(queueMocks.add).toHaveBeenCalledTimes(2);
    expect(queueMocks.add).toHaveBeenCalledWith(
      "user-history-report",
      expect.objectContaining({
        type: "user-history-report",
        usuarioId: usuarioPrueba.id,
        desde: expect.any(String),
        hasta: expect.any(String),
      }),
    );
    expect(queueMocks.add).toHaveBeenCalledWith(
      "dashboard-summary-report",
      {
        type: "dashboard-summary-report",
        adminEmail: adminPrueba.email,
        adminNombre: adminPrueba.nombre,
      },
    );
  });

  it("no genera ni envía historial cuando el usuario no existe", async () => {
    repositoryMocks.findById.mockResolvedValue(null);

    const processor = crearWorkerYObtenerProcessor();

    await processor(
      crearJob({
        type: "user-history-report",
        usuarioId: 999999,
        desde: "2026-04-01",
        hasta: "2026-04-30",
      }),
    );

    expect(repositoryMocks.findById).toHaveBeenCalledWith(999999);
    expect(
      reportServiceMocks.generarReporteHistorialUsuario,
    ).not.toHaveBeenCalled();
    expect(emailServiceMocks.sendReportEmail).not.toHaveBeenCalled();
  });

  it("conecta el historial con el usuario, el PDF y el correo", async () => {
    repositoryMocks.findById.mockResolvedValue(usuarioPrueba);
    reportServiceMocks.generarReporteHistorialUsuario.mockResolvedValue(
      PDF_DE_PRUEBA,
    );

    const processor = crearWorkerYObtenerProcessor();

    await processor(
      crearJob({
        type: "user-history-report",
        usuarioId: usuarioPrueba.id,
        desde: "2026-04-01",
        hasta: "2026-04-30",
      }),
    );

    expect(repositoryMocks.findById).toHaveBeenCalledWith(
      usuarioPrueba.id,
    );
    expect(
      reportServiceMocks.generarReporteHistorialUsuario,
    ).toHaveBeenCalledWith(
      usuarioPrueba.id,
      "2026-04-01",
      "2026-04-30",
    );
    expect(emailServiceMocks.sendReportEmail).toHaveBeenCalledWith(
      usuarioPrueba.email,
      usuarioPrueba.nombre,
      "Tu historial mensual de solicitudes",
      "<p>Adjuntamos tu historial de solicitudes del último mes.</p>",
      PDF_DE_PRUEBA,
      "historial-2026-04-01.pdf",
    );
  });

  it("conecta el resumen administrativo con el PDF y el correo", async () => {
    reportServiceMocks.generarReporteResumenAdmin.mockResolvedValue(
      PDF_DE_PRUEBA,
    );

    const processor = crearWorkerYObtenerProcessor();

    await processor(
      crearJob({
        type: "dashboard-summary-report",
        adminEmail: adminPrueba.email,
        adminNombre: adminPrueba.nombre,
      }),
    );

    expect(
      reportServiceMocks.generarReporteResumenAdmin,
    ).toHaveBeenCalledTimes(1);
    expect(emailServiceMocks.sendReportEmail).toHaveBeenCalledWith(
      adminPrueba.email,
      adminPrueba.nombre,
      "Resumen mensual del sistema",
      "<p>Adjuntamos el resumen general del sistema correspondiente a este mes.</p>",
      PDF_DE_PRUEBA,
      expect.stringMatching(/^resumen-admin-\d{4}-\d{2}-\d{2}\.pdf$/),
    );
  });

  it("propaga el error del envío para que BullMQ pueda reintentar el trabajo", async () => {
    const errorEnvio = new Error("Fallo simulado del SMTP");

    repositoryMocks.findById.mockResolvedValue(usuarioPrueba);
    emailServiceMocks.sendReportEmail.mockRejectedValueOnce(errorEnvio);

    const processor = crearWorkerYObtenerProcessor();

    await expect(
      processor(
        crearJob({
          type: "user-history-report",
          usuarioId: usuarioPrueba.id,
          desde: "2026-04-01",
          hasta: "2026-04-30",
        }),
      ),
    ).rejects.toBe(errorEnvio);
  });
});