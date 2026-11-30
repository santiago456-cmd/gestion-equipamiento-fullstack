import { beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../src/config/env.js";

const bullMocks = vi.hoisted(() => {
  const workerInstance = {
    on: vi.fn(),
  };

  const WorkerMock = vi.fn(function WorkerMockConstructor(
    ...args: unknown[]
  ) {
    return workerInstance;
  });

  return {
    workerInstance,
    WorkerMock,
  };
});

const associationMocks = vi.hoisted(() => ({
  setupAssociations: vi.fn(),
}));

const loggerMocks = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("bullmq", () => ({
  Worker: bullMocks.WorkerMock,
}));

vi.mock("../src/models/associations.js", () => ({
  setupAssociations: associationMocks.setupAssociations,
}));

vi.mock("../src/config/logger.js", () => ({
  logger: loggerMocks,
}));

import { createNotificationWorker } from "../src/workers/notificationWorker.js";

describe("ciclo de vida del worker de notificaciones", () => {
  beforeEach(() => {
    bullMocks.WorkerMock.mockClear();
    bullMocks.workerInstance.on.mockClear();

    associationMocks.setupAssociations.mockClear();

    loggerMocks.info.mockClear();
    loggerMocks.error.mockClear();
    loggerMocks.warn.mockClear();
  });

  it("crea el worker con Redis y registra sus eventos", () => {
    const worker = createNotificationWorker();

    expect(associationMocks.setupAssociations).toHaveBeenCalledTimes(1);

    expect(bullMocks.WorkerMock).toHaveBeenCalledWith(
      "notifications",
      expect.any(Function),
      {
        connection: {
          host: env.redis.host,
          port: env.redis.port,
        },
      },
    );

    expect(worker).toBe(bullMocks.workerInstance);

    const registros =
      bullMocks.workerInstance.on.mock.calls as unknown as Array<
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

    callbackCompletado?.({ id: "job-completado" });

    const error = new Error("Fallo simulado");
    callbackFallido?.({ id: "job-fallido" }, error);
    callbackFallido?.(undefined, error);

    expect(loggerMocks.info).toHaveBeenCalledWith(
      "Worker de notificaciones iniciado, esperando trabajos...",
    );

    expect(loggerMocks.info).toHaveBeenCalledWith(
      { jobId: "job-completado" },
      "Notificacion procesada exitosamente",
    );

    expect(loggerMocks.error).toHaveBeenCalledWith(
      { jobId: "job-fallido", err: error },
      "Fallo el procesamiento de la notificacion",
    );

    expect(loggerMocks.error).toHaveBeenCalledWith(
      { jobId: undefined, err: error },
      "Fallo el procesamiento de la notificacion",
    );
  });
});