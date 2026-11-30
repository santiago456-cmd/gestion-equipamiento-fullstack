import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { sequelize } from "../src/config/dataBase.js";
import { env } from "../src/config/env.js";
import { ForbiddenError } from "../src/errors/ForbiddenError.js";
import { NotFoundError } from "../src/errors/NotFoundError.js";
import { UnauthorizedError } from "../src/errors/UnauthorizedError.js";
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

const PASSWORD = "Password123";

describe("AuthService", () => {
  let usuarioVerificado: Usuario;
  let usuarioSinConfirmar: Usuario;
  let usuarioParaResetLegacy: Usuario;

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash(PASSWORD, 4);

    usuarioVerificado = await Usuario.create({
      nombre: "Usuario AuthService",
      email: "auth_service_verificado@test.com",
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    usuarioSinConfirmar = await Usuario.create({
      nombre: "Usuario Sin Confirmar",
      email: "auth_service_sin_confirmar@test.com",
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: false,
    });

    usuarioParaResetLegacy = await Usuario.create({
      nombre: "Usuario Reset Legacy",
      email: "auth_service_reset_legacy@test.com",
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
      sessionVersion: 0,
    });
  });

  beforeEach(() => {
    queueMocks.enqueueWelcomeEmail.mockClear();
    queueMocks.enqueueWelcomeEmail.mockResolvedValue(undefined);

    queueMocks.enqueueConfirmationEmail.mockClear();
    queueMocks.enqueueConfirmationEmail.mockResolvedValue(undefined);

    queueMocks.enqueuePasswordResetEmail.mockClear();
    queueMocks.enqueuePasswordResetEmail.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  function crearTokenEmail(payload: Record<string, unknown>): string {
    return jwt.sign(payload, env.jwtEmailSecret, {
      expiresIn: "30m",
    });
  }

  it("registra al usuario aunque falle el enqueue de confirmación y no expone el hash", async () => {
    queueMocks.enqueueConfirmationEmail.mockRejectedValueOnce(
      new Error("Fallo simulado de la cola"),
    );

    const resultado = await authService.registrar({
      nombre: "Usuario Registro AuthService",
      email: "auth_service_registro@test.com",
      password: "NuevaPassword123",
    });

    expect(resultado).toMatchObject({
      nombre: "Usuario Registro AuthService",
      email: "auth_service_registro@test.com",
      rol: "usuario",
      activo: true,
      emailVerificado: false,
    });
    expect(resultado).not.toHaveProperty("passwordHash");

    expect(
      queueMocks.enqueueConfirmationEmail,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "auth_service_registro@test.com",
        nombre: "Usuario Registro AuthService",
        token: expect.any(String),
      }),
    );

    const usuarioPersistido = await Usuario.findOne({
      where: { email: "auth_service_registro@test.com" },
    });

    expect(usuarioPersistido).not.toBeNull();
    expect(usuarioPersistido!.passwordHash).not.toBe("NuevaPassword123");
    expect(
      await bcrypt.compare(
        "NuevaPassword123",
        usuarioPersistido!.passwordHash,
      ),
    ).toBe(true);
  });

  it("rechaza login con email inexistente, clave incorrecta o cuenta sin confirmar", async () => {
    await expect(
      authService.login("no-existe@test.com", PASSWORD),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    await expect(
      authService.login(usuarioVerificado.email, "PasswordIncorrecta"),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    await expect(
      authService.login(usuarioSinConfirmar.email, PASSWORD),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("emite un token de login con versión de sesión y usuario seguro", async () => {
    const resultado = await authService.login(
      usuarioVerificado.email,
      PASSWORD,
    );

    expect(resultado.usuario).toMatchObject({
      id: usuarioVerificado.id,
      email: usuarioVerificado.email,
      rol: "usuario",
    });
    expect(resultado.usuario).not.toHaveProperty("passwordHash");

    const payload = jwt.verify(resultado.token, env.jwtSecret);

    expect(payload).toMatchObject({
      id: usuarioVerificado.id,
      sessionVersion: usuarioVerificado.sessionVersion,
      rol: "usuario",
    });
    expect(payload).toHaveProperty("jti");
  });

  it("rechaza tokens de confirmación inválidos, de tipo incorrecto o con usuario inexistente", async () => {
    await expect(
      authService.confirmarCuenta("token-invalido"),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenTipoIncorrecto = crearTokenEmail({
      id: usuarioVerificado.id,
      type: "password-reset",
    });

    await expect(
      authService.confirmarCuenta(tokenTipoIncorrecto),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenUsuarioInexistente = crearTokenEmail({
      id: 999999,
      type: "email-confirmation",
    });

    await expect(
      authService.confirmarCuenta(tokenUsuarioInexistente),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("confirma la cuenta aunque falle el enqueue de bienvenida", async () => {
    queueMocks.enqueueWelcomeEmail.mockRejectedValueOnce(
      new Error("Fallo simulado de la cola"),
    );

    const token = crearTokenEmail({
      id: usuarioSinConfirmar.id,
      type: "email-confirmation",
    });

    const resultado = await authService.confirmarCuenta(token);

    expect(resultado.mensaje).toContain("Cuenta confirmada exitosamente");
    expect(queueMocks.enqueueWelcomeEmail).toHaveBeenCalledWith({
      to: usuarioSinConfirmar.email,
      nombre: usuarioSinConfirmar.nombre,
    });

    const usuarioActualizado = await Usuario.findByPk(
      usuarioSinConfirmar.id,
    );

    expect(usuarioActualizado?.emailVerificado).toBe(true);
  });

  it("no vuelve a encolar bienvenida si la cuenta ya estaba confirmada", async () => {
    const token = crearTokenEmail({
      id: usuarioVerificado.id,
      type: "email-confirmation",
    });

    await authService.confirmarCuenta(token);

    expect(queueMocks.enqueueWelcomeEmail).not.toHaveBeenCalled();
  });

  it("no revela si existe el email y tolera fallo al encolar recuperación", async () => {
    await expect(
      authService.solicitarRecuperacion("ausente@test.com"),
    ).resolves.toBeUndefined();

    expect(
      queueMocks.enqueuePasswordResetEmail,
    ).not.toHaveBeenCalled();

    queueMocks.enqueuePasswordResetEmail.mockRejectedValueOnce(
      new Error("Fallo simulado de la cola"),
    );

    await expect(
      authService.solicitarRecuperacion(usuarioVerificado.email),
    ).resolves.toBeUndefined();

    expect(
      queueMocks.enqueuePasswordResetEmail,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        to: usuarioVerificado.email,
        nombre: usuarioVerificado.nombre,
        token: expect.any(String),
      }),
    );

    const datosEncolados = queueMocks.enqueuePasswordResetEmail.mock.calls[0]?.[0] as {
      token: string;
    };
    const payload = jwt.verify(datosEncolados.token, env.jwtEmailSecret);

    expect(payload).toMatchObject({
      id: usuarioVerificado.id,
      type: "password-reset",
      sessionVersion: usuarioVerificado.sessionVersion,
    });
  });

  it("rechaza tokens inválidos o con payload de recuperación incorrecto", async () => {
    await expect(
      authService.restablecerContrasena(
        "token-invalido",
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenTipoIncorrecto = crearTokenEmail({
      id: usuarioParaResetLegacy.id,
      type: "email-confirmation",
    });

    await expect(
      authService.restablecerContrasena(
        tokenTipoIncorrecto,
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenIdCero = crearTokenEmail({
      id: 0,
      type: "password-reset",
    });

    await expect(
      authService.restablecerContrasena(
        tokenIdCero,
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenVersionNegativa = crearTokenEmail({
      id: usuarioParaResetLegacy.id,
      type: "password-reset",
      sessionVersion: -1,
    });

    await expect(
      authService.restablecerContrasena(
        tokenVersionNegativa,
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rechaza enlaces de recuperación de usuarios inexistentes o con versión desactualizada", async () => {
    const tokenUsuarioInexistente = crearTokenEmail({
      id: 999999,
      type: "password-reset",
      sessionVersion: 0,
    });

    await expect(
      authService.restablecerContrasena(
        tokenUsuarioInexistente,
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenVersionDesactualizada = crearTokenEmail({
      id: usuarioParaResetLegacy.id,
      type: "password-reset",
      sessionVersion: 1,
    });

    await expect(
      authService.restablecerContrasena(
        tokenVersionDesactualizada,
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("acepta un token legacy sin sessionVersion una sola vez y cambia la clave", async () => {
    const passwordNueva = "NuevaPassword789";
    const tokenLegacy = crearTokenEmail({
      id: usuarioParaResetLegacy.id,
      type: "password-reset",
    });

    await authService.restablecerContrasena(
      tokenLegacy,
      passwordNueva,
    );

    const usuarioActualizado = await Usuario.findByPk(
      usuarioParaResetLegacy.id,
    );

    expect(usuarioActualizado).not.toBeNull();
    expect(usuarioActualizado!.sessionVersion).toBe(1);
    expect(
      await bcrypt.compare(
        passwordNueva,
        usuarioActualizado!.passwordHash,
      ),
    ).toBe(true);
  });

  it("devuelve NotFoundError si no existe el usuario de la sesión actual", async () => {
    await expect(
      authService.obtenerUsuarioActual(999999),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});