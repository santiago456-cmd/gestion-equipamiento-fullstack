import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import bcrypt from "bcryptjs";

import { sequelize } from "../src/config/dataBase.js";
import { ConflictError } from "../src/errors/ConflictError.js";
import { NotFoundError } from "../src/errors/NotFoundError.js";
import { Usuario } from "../src/models/Usuario.js";
import { usuarioService } from "../src/services/usuarioService.js";

const PASSWORD_ACTUAL = "ClaveActual123!";

describe("protección ante cambios concurrentes de contraseña", () => {
  let usuarioId: number;
  let passwordHashOriginal: string;

  beforeAll(async () => {
    passwordHashOriginal = await bcrypt.hash(PASSWORD_ACTUAL, 4);

    const usuario = await Usuario.create({
      nombre: "Usuario prueba concurrencia contraseña",
      email: "usuario_password_race_test@test.com",
      passwordHash: passwordHashOriginal,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
      sessionVersion: 0,
    });

    usuarioId = usuario.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("devuelve NotFound si el usuario desaparece antes de bloquearlo", async () => {
    const usuarioLeido = await Usuario.findByPk(usuarioId);

    expect(usuarioLeido).not.toBeNull();

    const findByPkSpy = vi
      .spyOn(Usuario, "findByPk")
      .mockResolvedValueOnce(usuarioLeido)
      .mockResolvedValueOnce(null);

    try {
      await expect(
        usuarioService.cambiarcontrasena(
          usuarioId,
          PASSWORD_ACTUAL,
          "ClaveNueva456!",
        ),
      ).rejects.toBeInstanceOf(NotFoundError);
    } finally {
      findByPkSpy.mockRestore();
    }

    const usuarioPersistido = await Usuario.findByPk(usuarioId);

    expect(usuarioPersistido?.passwordHash).toBe(passwordHashOriginal);
    expect(usuarioPersistido?.sessionVersion).toBe(0);
  });

  it("devuelve Conflict si la contraseña cambió después de la lectura inicial", async () => {
    const usuarioLeido = await Usuario.findByPk(usuarioId);

    expect(usuarioLeido).not.toBeNull();

    const usuarioConCambioConcurrente = {
      passwordHash: "hash-distinto-por-cambio-concurrente",
    } as unknown as Usuario;

    const findByPkSpy = vi
      .spyOn(Usuario, "findByPk")
      .mockResolvedValueOnce(usuarioLeido)
      .mockResolvedValueOnce(usuarioConCambioConcurrente);

    try {
      await expect(
        usuarioService.cambiarcontrasena(
          usuarioId,
          PASSWORD_ACTUAL,
          "ClaveNueva789!",
        ),
      ).rejects.toBeInstanceOf(ConflictError);
    } finally {
      findByPkSpy.mockRestore();
    }

    const usuarioPersistido = await Usuario.findByPk(usuarioId);

    expect(usuarioPersistido?.passwordHash).toBe(passwordHashOriginal);
    expect(usuarioPersistido?.sessionVersion).toBe(0);
  });
});