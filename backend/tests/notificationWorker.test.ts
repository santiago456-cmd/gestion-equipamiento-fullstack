import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "bullmq";

import { requestContext } from "../src/middlewares/requestContext.js";
import type { NotificationJobData } from "../src/queues/notificationsQueue.js";

const emailMocks = vi.hoisted(() => ({
  sendWelcomeEmail: vi.fn(
    async (_to: string, _nombre: string): Promise<void> => {},
  ),
  sendConfirmationEmail: vi.fn(
    async (
      _to: string,
      _nombre: string,
      _token: string,
    ): Promise<void> => {},
  ),
  sendPasswordResetEmail: vi.fn(
    async (
      _to: string,
      _nombre: string,
      _token: string,
    ): Promise<void> => {},
  ),
  sendEmailChangeConfirmation: vi.fn(
    async (
      _to: string,
      _nombre: string,
      _token: string,
    ): Promise<void> => {},
  ),
}));

vi.mock("../src/services/EmailService.js", () => ({
  sendWelcomeEmail: emailMocks.sendWelcomeEmail,
  sendConfirmationEmail: emailMocks.sendConfirmationEmail,
  sendPasswordResetEmail: emailMocks.sendPasswordResetEmail,
  sendEmailChangeConfirmation: emailMocks.sendEmailChangeConfirmation,
}));

import { processNotificationJob } from "../src/workers/notificationWorker.js";

function crearJob(
  data: NotificationJobData,
  id = "job-test",
): Job<NotificationJobData> {
  return {
    id,
    name: data.type,
    data,
  } as unknown as Job<NotificationJobData>;
}

describe("processNotificationJob", () => {
  beforeEach(() => {
    emailMocks.sendWelcomeEmail.mockClear();
    emailMocks.sendConfirmationEmail.mockClear();
    emailMocks.sendPasswordResetEmail.mockClear();
    emailMocks.sendEmailChangeConfirmation.mockClear();
  });

  it("procesa trabajos de bienvenida y propaga requestId al contexto", async () => {
    let requestIdDentroDelEnvio: string | undefined;

    emailMocks.sendWelcomeEmail.mockImplementationOnce(async () => {
      requestIdDentroDelEnvio = requestContext.getStore()?.requestId;
    });

    const job = crearJob(
      {
        type: "welcome-email",
        to: "usuario@test.com",
        nombre: "Usuario",
        requestId: "request-bienvenida",
      },
      "bienvenida-1",
    );

    await processNotificationJob(job);

    expect(emailMocks.sendWelcomeEmail).toHaveBeenCalledWith(
      "usuario@test.com",
      "Usuario",
    );
    expect(requestIdDentroDelEnvio).toBe("request-bienvenida");
  });

  it("usa el ID del trabajo como requestId de respaldo", async () => {
    let requestIdDentroDelEnvio: string | undefined;

    emailMocks.sendWelcomeEmail.mockImplementationOnce(async () => {
      requestIdDentroDelEnvio = requestContext.getStore()?.requestId;
    });

    const job = crearJob(
      {
        type: "welcome-email",
        to: "usuario@test.com",
        nombre: "Usuario",
      },
      "bienvenida-sin-request",
    );

    await processNotificationJob(job);

    expect(requestIdDentroDelEnvio).toBe("job-bienvenida-sin-request");
  });

  it("procesa trabajos de confirmación de cuenta", async () => {
    const job = crearJob({
      type: "confirmation-email",
      to: "usuario@test.com",
      nombre: "Usuario",
      token: "token-confirmacion",
    });

    await processNotificationJob(job);

    expect(emailMocks.sendConfirmationEmail).toHaveBeenCalledWith(
      "usuario@test.com",
      "Usuario",
      "token-confirmacion",
    );
  });

  it("procesa trabajos de restablecimiento de contraseña", async () => {
    const job = crearJob({
      type: "password-reset-email",
      to: "usuario@test.com",
      nombre: "Usuario",
      token: "token-restablecimiento",
    });

    await processNotificationJob(job);

    expect(emailMocks.sendPasswordResetEmail).toHaveBeenCalledWith(
      "usuario@test.com",
      "Usuario",
      "token-restablecimiento",
    );
  });

  it("procesa trabajos de confirmación de cambio de correo", async () => {
    const job = crearJob({
      type: "email-change-confirmation",
      to: "usuario@test.com",
      nombre: "Usuario",
      token: "token-cambio-email",
    });

    await processNotificationJob(job);

    expect(emailMocks.sendEmailChangeConfirmation).toHaveBeenCalledWith(
      "usuario@test.com",
      "Usuario",
      "token-cambio-email",
    );
  });

  it("no envía correo para un tipo de trabajo desconocido", async () => {
    const jobDesconocido = {
      id: "job-desconocido",
      name: "tipo-desconocido",
      data: {
        type: "tipo-desconocido",
        to: "usuario@test.com",
        nombre: "Usuario",
      },
    } as unknown as Job<NotificationJobData>;

    await expect(
      processNotificationJob(jobDesconocido),
    ).resolves.toBeUndefined();

    expect(emailMocks.sendWelcomeEmail).not.toHaveBeenCalled();
    expect(emailMocks.sendConfirmationEmail).not.toHaveBeenCalled();
    expect(emailMocks.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(
      emailMocks.sendEmailChangeConfirmation,
    ).not.toHaveBeenCalled();
  });
});