import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { sequelize } from "../src/config/dataBase.js";
import { env } from "../src/config/env.js";
import { ConflictError } from "../src/errors/ConflictError.js";
import { NotFoundError } from "../src/errors/NotFoundError.js";
import { UnauthorizedError } from "../src/errors/UnauthorizedError.js";
import { ValidationError } from "../src/errors/ValidationError.js";
import { Usuario } from "../src/models/Usuario.js";
import { usuarioService } from "../src/services/usuarioService.js";

const queueMocks = vi.hoisted(() => ({
  enqueueEmailChangeConfirmation: vi.fn(async (_payload: unknown) => {}),
}));

vi.mock("../src/queues/notificationsQueue.js", () => ({
  enqueueEmailChangeConfirmation: queueMocks.enqueueEmailChangeConfirmation,
}));

describe("UsuarioService", () => {
  let usuarioId: number;
  let otroUsuarioId: number;

  const emailPrincipal = "usuario_service_test@test.com";
  const emailExistente = "usuario_service_existente@test.com";
  const passwordInicial = "Password123";

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash(passwordInicial, 10);

    const usuario = await Usuario.create({
      nombre: "Usuario Service",
      email: emailPrincipal,
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    const otroUsuario = await Usuario.create({
      nombre: "Otro Usuario Service",
      email: emailExistente,
      passwordHash,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    usuarioId = usuario.id;
    otroUsuarioId = otroUsuario.id;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  function crearTokenCambioEmail(
    id: number,
    nuevoEmail: string,
    type = "email-change",
  ): string {
    return jwt.sign(
      { id, type, nuevoEmail },
      env.jwtEmailSecret,
      { expiresIn: "2h" },
    );
  }

  it("obtiene usuarios sin exponer hashes de contraseña", async () => {
    const usuario = await usuarioService.obtenerPorId(usuarioId);

    expect(usuario).toMatchObject({
      id: usuarioId,
      email: emailPrincipal,
      nombre: "Usuario Service",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });
    expect(usuario).not.toHaveProperty("passwordHash");

    const usuarios = await usuarioService.obtenerTodos();

    expect(usuarios.some((registro) => registro.id === usuarioId)).toBe(true);
    expect(usuarios.every((registro) => !("passwordHash" in registro))).toBe(
      true,
    );
  });

  it("devuelve NotFoundError al buscar un usuario inexistente", async () => {
    await expect(
      usuarioService.obtenerPorId(999999),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("actualiza el nombre y el estado activo del usuario", async () => {
    const usuarioActualizado = await usuarioService.actualizarNombre(
      usuarioId,
      "Nombre Actualizado",
    );

    expect(usuarioActualizado.nombre).toBe("Nombre Actualizado");

    const usuarioDesactivado = await usuarioService.cambiarEstadoActivo(
      usuarioId,
      false,
    );

    expect(usuarioDesactivado.activo).toBe(false);

    const usuarioReactivado = await usuarioService.cambiarEstadoActivo(
      usuarioId,
      true,
    );

    expect(usuarioReactivado.activo).toBe(true);
  });

  it("rechaza actualizar el nombre de un usuario inexistente", async () => {
    await expect(
      usuarioService.actualizarNombre(999999, "Nombre"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rechaza cambiar el estado de un usuario inexistente", async () => {
    await expect(
      usuarioService.cambiarEstadoActivo(999999, false),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("valida solicitudes de cambio de correo", async () => {
    await expect(
      usuarioService.solicitarCambioEmail(999999, "nuevo@test.com"),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      usuarioService.solicitarCambioEmail(usuarioId, emailPrincipal),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      usuarioService.solicitarCambioEmail(usuarioId, emailExistente),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("solicita y confirma el cambio de correo usando un token válido", async () => {
    const nuevoEmail = "usuario_service_nuevo@test.com";
    queueMocks.enqueueEmailChangeConfirmation.mockClear();

    await usuarioService.solicitarCambioEmail(usuarioId, nuevoEmail);

    expect(queueMocks.enqueueEmailChangeConfirmation).toHaveBeenCalledTimes(1);
    expect(queueMocks.enqueueEmailChangeConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        to: nuevoEmail,
        nombre: "Nombre Actualizado",
        token: expect.any(String),
      }),
    );

    const payload = queueMocks.enqueueEmailChangeConfirmation.mock.calls[0]?.[0] as {
      token: string;
    };

    const resultado = await usuarioService.confirmarCambioEmail(payload.token);

    expect(resultado.mensaje).toBe(
      "Correo electronico actualizado exitosamente.",
    );

    const usuarioActualizado = await Usuario.findByPk(usuarioId);
    expect(usuarioActualizado?.email).toBe(nuevoEmail);
  });

  it("no falla la solicitud si no se puede encolar el correo de confirmación", async () => {
    queueMocks.enqueueEmailChangeConfirmation.mockRejectedValueOnce(
      new Error("Fallo simulado de la cola"),
    );

    await expect(
      usuarioService.solicitarCambioEmail(
        usuarioId,
        "usuario_service_cola_fallida@test.com",
      ),
    ).resolves.toBeUndefined();
  });

  it("rechaza tokens de cambio de correo inválidos o de otro tipo", async () => {
    await expect(
      usuarioService.confirmarCambioEmail("token-invalido"),
    ).rejects.toBeInstanceOf(ValidationError);

    const tokenTipoIncorrecto = crearTokenCambioEmail(
      usuarioId,
      "otro_email@test.com",
      "password-reset",
    );

    await expect(
      usuarioService.confirmarCambioEmail(tokenTipoIncorrecto),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rechaza confirmar el correo si el usuario ya no existe", async () => {
    const token = crearTokenCambioEmail(
      999999,
      "usuario_inexistente_nuevo@test.com",
    );

    await expect(
      usuarioService.confirmarCambioEmail(token),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rechaza confirmar el cambio si otra cuenta ocupó el correo", async () => {
    const correoTomadoDuranteLaConfirmacion =
      "usuario_service_ocupado_durante_confirmacion@test.com";
    const token = crearTokenCambioEmail(
      usuarioId,
      correoTomadoDuranteLaConfirmacion,
    );

    await Usuario.create({
      nombre: "Cuenta que ocupó el correo",
      email: correoTomadoDuranteLaConfirmacion,
      passwordHash: await bcrypt.hash("OtraPassword123", 10),
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    await expect(
      usuarioService.confirmarCambioEmail(token),
    ).rejects.toBeInstanceOf(ConflictError);

    const usuarioOriginal = await Usuario.findByPk(usuarioId);
    expect(usuarioOriginal?.email).toBe("usuario_service_nuevo@test.com");
  });

  it("rechaza cambiar la contraseña si la actual no coincide", async () => {
    await expect(
      usuarioService.cambiarcontrasena(
        usuarioId,
        "PasswordIncorrecta",
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("cambia la contraseña y aumenta la versión de sesión", async () => {
    const usuarioAntes = await Usuario.findByPk(usuarioId);
    expect(usuarioAntes).not.toBeNull();

    const versionAnterior = usuarioAntes!.sessionVersion;
    const passwordNueva = "NuevaPassword456";

    await usuarioService.cambiarcontrasena(
      usuarioId,
      passwordInicial,
      passwordNueva,
    );

    const usuarioDespues = await Usuario.findByPk(usuarioId);

    expect(usuarioDespues).not.toBeNull();
    expect(usuarioDespues!.sessionVersion).toBe(versionAnterior + 1);
    expect(
      await bcrypt.compare(passwordNueva, usuarioDespues!.passwordHash),
    ).toBe(true);
    expect(
      await bcrypt.compare(passwordInicial, usuarioDespues!.passwordHash),
    ).toBe(false);
  });

  it("rechaza cambiar la contraseña de un usuario inexistente", async () => {
    await expect(
      usuarioService.cambiarcontrasena(
        999999,
        passwordInicial,
        "NuevaPassword456",
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("conserva los datos del otro usuario", async () => {
    const otroUsuario = await Usuario.findByPk(otroUsuarioId);

    expect(otroUsuario?.email).toBe(emailExistente);
    expect(otroUsuario?.activo).toBe(true);
  });
});