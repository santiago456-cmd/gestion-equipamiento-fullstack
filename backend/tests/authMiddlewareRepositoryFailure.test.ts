import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import type { Express } from "express";

import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { sequelize } from "../src/config/dataBase.js";
import { Usuario } from "../src/models/Usuario.js";
import { UsuarioRepository } from "../src/repositories/UsuarioRepository.js";

describe("fallos inesperados al validar la sesión", () => {
  let app: Express;
  let usuarioId: number;
  let sessionVersion: number;

  beforeAll(async () => {
    app = createApp();

    const usuario = await Usuario.create({
      nombre: "Usuario fallo de repositorio",
      email: "usuario_fallo_repositorio_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
      sessionVersion: 0,
    });

    usuarioId = usuario.id;
    sessionVersion = usuario.sessionVersion;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("responde 503 si el repositorio falla al consultar el usuario de la sesión", async () => {
    const token = jwt.sign(
      {
        id: usuarioId,
        rol: "usuario",
        sessionVersion,
        jti: randomUUID(),
      },
      env.jwtSecret,
      { expiresIn: "5m" },
    );

    const errorRepositorio = new Error(
      "Fallo simulado al consultar el repositorio",
    );

    const findByIdSpy = vi
      .spyOn(UsuarioRepository.prototype, "findById")
      .mockRejectedValueOnce(errorRepositorio);

    try {
      const respuesta = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${token}`);

      expect(respuesta.status).toBe(503);
      expect(respuesta.body.ok).toBe(false);
      expect(respuesta.body.error).toContain(
        "servicio de autenticación no está disponible",
      );
    } finally {
      findByIdSpy.mockRestore();
    }
  });
});