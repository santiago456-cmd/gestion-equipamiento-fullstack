import { beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../src/config/env.js";
import { requestContext } from "../src/middlewares/requestContext.js";

const queueMocks = vi.hoisted(() => {
  const add = vi.fn(
    async (
      _name: string,
      _data: unknown,
      _options: unknown,
    ): Promise<void> => {},
  );

  const queueInstance = { add };

  const QueueMock = vi.fn(function QueueMockConstructor(
    ..._args: unknown[]
  ) {
    return queueInstance;
  });

  return {
    add,
    queueInstance,
    QueueMock,
  };
});

vi.mock("bullmq", () => ({
  Queue: queueMocks.QueueMock,
}));

import {
  enqueueConfirmationEmail,
  enqueueEmailChangeConfirmation,
  enqueuePasswordResetEmail,
  enqueueWelcomeEmail,
  notificationQueue,
} from "../src/queues/notificationsQueue.js";

const OPCIONES_TRABAJO = {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 2000,
  },
};

describe("notificationsQueue", () => {
  beforeEach(() => {
    queueMocks.add.mockClear();
    queueMocks.add.mockResolvedValue(undefined);
  });

  it("crea la cola con Redis y la política de reintentos configurada", () => {
    expect(queueMocks.QueueMock).toHaveBeenCalledWith(
      "notifications",
      expect.objectContaining({
        connection: expect.objectContaining({
          host: env.redis.host,
          port: env.redis.port,
          retryStrategy: expect.any(Function),
        }),
      }),
    );

    expect(notificationQueue).toBe(queueMocks.queueInstance);

    const llamadaConstructor = queueMocks.QueueMock.mock.calls[0] as unknown as [
      string,
      {
        connection: {
          retryStrategy: (times: number) => number | null;
        };
      },
    ];

    const retryStrategy =
      llamadaConstructor[1].connection.retryStrategy;

    expect(retryStrategy(1)).toBe(200);
    expect(retryStrategy(3)).toBe(600);
    expect(retryStrategy(4)).toBeNull();
  });

  it("encola un correo de bienvenida con el tipo y las opciones esperadas", async () => {
    await enqueueWelcomeEmail({
      to: "usuario@test.com",
      nombre: "Usuario",
    });

    expect(queueMocks.add).toHaveBeenCalledWith(
      "welcome-email",
      {
        type: "welcome-email",
        to: "usuario@test.com",
        nombre: "Usuario",
        requestId: undefined,
      },
      OPCIONES_TRABAJO,
    );
  });

  it("propaga el requestId del contexto al correo de confirmación", async () => {
    await requestContext.run(
      { requestId: "request-confirmacion-123" },
      async () => {
        await enqueueConfirmationEmail({
          to: "usuario@test.com",
          nombre: "Usuario",
          token: "token-confirmacion",
        });
      },
    );

    expect(queueMocks.add).toHaveBeenCalledWith(
      "confirmation-email",
      {
        type: "confirmation-email",
        to: "usuario@test.com",
        nombre: "Usuario",
        token: "token-confirmacion",
        requestId: "request-confirmacion-123",
      },
      OPCIONES_TRABAJO,
    );
  });

  it("encola el correo de restablecimiento de contraseña", async () => {
    await enqueuePasswordResetEmail({
      to: "usuario@test.com",
      nombre: "Usuario",
      token: "token-restablecimiento",
    });

    expect(queueMocks.add).toHaveBeenCalledWith(
      "password-reset-email",
      {
        type: "password-reset-email",
        to: "usuario@test.com",
        nombre: "Usuario",
        token: "token-restablecimiento",
        requestId: undefined,
      },
      OPCIONES_TRABAJO,
    );
  });

  it("encola la confirmación del cambio de correo", async () => {
    await enqueueEmailChangeConfirmation({
      to: "nuevo@test.com",
      nombre: "Usuario",
      token: "token-cambio-email",
    });

    expect(queueMocks.add).toHaveBeenCalledWith(
      "email-change-confirmation",
      {
        type: "email-change-confirmation",
        to: "nuevo@test.com",
        nombre: "Usuario",
        token: "token-cambio-email",
        requestId: undefined,
      },
      OPCIONES_TRABAJO,
    );
  });

  it("propaga el error de BullMQ al fallar el enqueue", async () => {
    const errorBullMQ = new Error("Fallo simulado de BullMQ");
    queueMocks.add.mockRejectedValueOnce(errorBullMQ);

    await expect(
      enqueueWelcomeEmail({
        to: "usuario@test.com",
        nombre: "Usuario",
      }),
    ).rejects.toBe(errorBullMQ);
  });
});