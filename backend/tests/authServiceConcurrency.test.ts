import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { sequelize } from "../src/config/dataBase.js";
import { env } from "../src/config/env.js";
import { ValidationError } from "../src/errors/ValidationError.js";
import { Usuario } from "../src/models/Usuario.js";

const queueMocks = vi.hoisted(() => ({
  enqueueWelcomeEmail: vi.fn(
    async (_data: unknown): Promise<void> => {},
  ),
  enqueueConfirmationEmail: vi.fn(
    async (_data: unknown): Promise<void> => {},
  ),
  enqueuePasswordResetEmail: vi.fn(
    async (_data: unknown): Promise<void> => {},
  ),
}));

vi.mock("../src/queues/notificationsQueue.js", () => ({
  enqueueWelcomeEmail: queueMocks.enqueueWelcomeEmail,
  enqueueConfirmationEmail: queueMocks.enqueueConfirmationEmail,
  enqueuePasswordResetEmail: queueMocks.enqueuePasswordResetEmail,
}));

import { authService } from "../src/services/authService.js";

describe("Concurrencia del restablecimiento de contraseña", () => {
  let usuarioId: number;

  const passwordInicial = "PasswordInicial123";
  const passwordIntentoA = "NuevaPasswordIntentoA123";
  const passwordIntentoB = "NuevaPasswordIntentoB123";

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash(passwordInicial, 4);

    const usuario = await Usuario.create({
      nombre: "Usuario Reset Concurrente",
      email: "auth_service_reset_concurrente@test.com",
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
      sessionVersion: 0,
    });

    usuarioId = usuario.id;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("permite un solo restablecimiento cuando se usa simultáneamente el mismo token", async () => {
    const token = jwt.sign(
      {
        id: usuarioId,
        type: "password-reset",
        sessionVersion: 0,
      },
      env.jwtEmailSecret,
      { expiresIn: "30m" },
    );

    let hashesIniciados = 0;
    let liberarHash!: () => void;
    let avisarAmbosHashesIniciados!: () => void;

    const barreraHash = new Promise<void>((resolve) => {
      liberarHash = resolve;
    });

    const ambosHashesIniciados = new Promise<void>((resolve) => {
      avisarAmbosHashesIniciados = resolve;
    });

    const hashOriginal = bcrypt.hash.bind(bcrypt);
    const hashSpy = vi
      .spyOn(bcrypt, "hash")
      .mockImplementation(async (password, salt) => {
        hashesIniciados += 1;

        if (hashesIniciados === 2) {
          avisarAmbosHashesIniciados();
        }

        await barreraHash;
        return hashOriginal(password, salt);
      });

    try {
      const intentos = Promise.allSettled([
        authService.restablecerContrasena(
          token,
          passwordIntentoA,
        ),
        authService.restablecerContrasena(
          token,
          passwordIntentoB,
        ),
      ]);

      // Ambos completaron la validación inicial del token y la versión
      // antes de que cualquiera pueda comenzar su transacción.
      await ambosHashesIniciados;
      liberarHash();

      const resultados = await intentos;
      const exitosos = resultados.filter(
        (resultado) => resultado.status === "fulfilled",
      );
      const fallidos = resultados.filter(
        (resultado) => resultado.status === "rejected",
      );

      expect(exitosos).toHaveLength(1);
      expect(fallidos).toHaveLength(1);

      const fallo = resultados.find(
        (resultado) => resultado.status === "rejected",
      );

      expect(fallo?.status).toBe("rejected");

      if (fallo?.status === "rejected") {
        expect(fallo.reason).toBeInstanceOf(ValidationError);
      }

      const usuarioActualizado = await Usuario.findByPk(usuarioId);

      expect(usuarioActualizado).not.toBeNull();
      expect(usuarioActualizado!.sessionVersion).toBe(1);

      const claveAValida = await bcrypt.compare(
        passwordIntentoA,
        usuarioActualizado!.passwordHash,
      );
      const claveBValida = await bcrypt.compare(
        passwordIntentoB,
        usuarioActualizado!.passwordHash,
      );

      expect([claveAValida, claveBValida].filter(Boolean)).toHaveLength(1);
    } finally {
      liberarHash();
      hashSpy.mockRestore();
    }
  });
});