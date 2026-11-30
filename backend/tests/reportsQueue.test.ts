import { beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../src/config/env.js";

const queueMocks = vi.hoisted(() => {
  const upsertJobScheduler = vi.fn(
    async (
      _schedulerId: string,
      _repeatOptions: unknown,
      _jobTemplate: unknown,
    ): Promise<void> => {},
  );

  const queueInstance = { upsertJobScheduler };

  const QueueMock = vi.fn(function QueueMockConstructor(
    ..._args: unknown[]
  ) {
    return queueInstance;
  });

  return {
    QueueMock,
    queueInstance,
    upsertJobScheduler,
  };
});

vi.mock("bullmq", () => ({
  Queue: queueMocks.QueueMock,
}));

import {
  reportsQueue,
  scheduleMonthlyReports,
} from "../src/queues/reportsQueue.js";

describe("reportsQueue", () => {
  beforeEach(() => {
    queueMocks.upsertJobScheduler.mockClear();
    queueMocks.upsertJobScheduler.mockResolvedValue(undefined);
  });

  it("crea la cola con la configuración de Redis", () => {
    expect(queueMocks.QueueMock).toHaveBeenCalledWith(
      "reports",
      expect.objectContaining({
        connection: expect.objectContaining({
          host: env.redis.host,
          port: env.redis.port,
          retryStrategy: expect.any(Function),
        }),
      }),
    );

    expect(reportsQueue).toBe(queueMocks.queueInstance);
  });

  it("reintenta la conexión a Redis hasta el límite configurado", () => {
    const llamadaConstructor = queueMocks.QueueMock.mock.calls[0] as unknown as [
      string,
      {
        connection: {
          retryStrategy: (times: number) => number | null;
        };
      },
    ];

    const retryStrategy = llamadaConstructor[1].connection.retryStrategy;

    expect(retryStrategy(1)).toBe(200);
    expect(retryStrategy(2)).toBe(400);
    expect(retryStrategy(3)).toBe(600);
    expect(retryStrategy(4)).toBeNull();
  });

  it("configura el scheduler mensual con zona horaria y trabajo estables", async () => {
    await scheduleMonthlyReports();

    expect(
      queueMocks.upsertJobScheduler,
    ).toHaveBeenCalledWith(
      "monthly-reports-scheduler",
      {
        pattern: "0 6 1 * *",
        tz: "America/Argentina/Buenos_Aires",
      },
      {
        name: "scheduler-monthly-reports",
        data: {
          type: "scheduler-monthly-reports",
        },
      },
    );
  });

  it("propaga errores de BullMQ al programar los reportes", async () => {
    const errorBullMQ = new Error("Fallo simulado de BullMQ");
    queueMocks.upsertJobScheduler.mockRejectedValueOnce(errorBullMQ);

    await expect(scheduleMonthlyReports()).rejects.toBe(errorBullMQ);
  });
});