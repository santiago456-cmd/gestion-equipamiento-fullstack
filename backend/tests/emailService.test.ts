import { beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../src/config/env.js";

const nodemailerMocks = vi.hoisted(() => {
  const sendMail = vi.fn(async (_message: unknown) => undefined);
  const createTransport = vi.fn(() => ({ sendMail }));

  return { sendMail, createTransport };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: nodemailerMocks.createTransport,
  },
}));

import {
  sendConfirmationEmail,
  sendEmailChangeConfirmation,
  sendPasswordResetEmail,
  sendReportEmail,
  sendWelcomeEmail,
} from "../src/services/EmailService.js";

describe("EmailService", () => {
  beforeEach(() => {
    nodemailerMocks.sendMail.mockClear();
  });

  it("envía el correo de bienvenida y escapa el nombre en HTML", async () => {
    const nombreMalicioso = `<img src=x onerror="alert('x')">&`;

    await sendWelcomeEmail("usuario@test.com", nombreMalicioso);

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: env.smtp.from,
        to: "usuario@test.com",
        subject: "Bienvenido a la plataforma de gestion de equipamiento",
      }),
    );

    const mensaje = nodemailerMocks.sendMail.mock.calls[0]?.[0] as {
      html: string;
    };

    expect(mensaje.html).toContain(
      "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;",
    );
    expect(mensaje.html).not.toContain("<img");
  });

  it("incluye el enlace de confirmación de cuenta", async () => {
    await sendConfirmationEmail(
      "usuario@test.com",
      "Nombre",
      "token-confirmacion",
    );

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: env.smtp.from,
        to: "usuario@test.com",
        subject: "Confirma tu cuenta",
        html: expect.stringContaining(
          `${env.corsOrigin}/confirmar-cuenta?token=token-confirmacion`,
        ),
      }),
    );
  });

  it("incluye el enlace de restablecimiento de contraseña", async () => {
    await sendPasswordResetEmail(
      "usuario@test.com",
      "Nombre",
      "token-restablecimiento",
    );

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: env.smtp.from,
        to: "usuario@test.com",
        subject: "Recuperacion de contrasena",
        html: expect.stringContaining(
          `${env.corsOrigin}/restablecer-contrasena?token=token-restablecimiento`,
        ),
      }),
    );
  });

  it("incluye el enlace de confirmación del nuevo correo", async () => {
    await sendEmailChangeConfirmation(
      "usuario@test.com",
      "Nombre",
      "token-cambio-email",
    );

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: env.smtp.from,
        to: "usuario@test.com",
        subject: "Confirma tu nuevo correo electronico",
        html: expect.stringContaining(
          `${env.corsOrigin}/confirmar-cambio-email?token=token-cambio-email`,
        ),
      }),
    );
  });

  it("envía el reporte con el PDF adjunto y escapa el nombre", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.7 contenido de prueba");
    const nombreMalicioso = "<script>alert('x')</script>";

    await sendReportEmail(
      "admin@test.com",
      nombreMalicioso,
      "Reporte mensual",
      "<p>Resumen del reporte</p>",
      pdfBuffer,
      "reporte.pdf",
    );

    expect(nodemailerMocks.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: env.smtp.from,
        to: "admin@test.com",
        subject: "Reporte mensual",
        html: expect.stringContaining(
          "&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;",
        ),
        attachments: [
          {
            filename: "reporte.pdf",
            content: pdfBuffer,
            contentType: "application/pdf",
          },
        ],
      }),
    );
  });
});