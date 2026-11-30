import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import type { Express } from "express";

import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { blacklistToken, redisClient } from "../src/config/redisClient.js";
import { Usuario } from "../src/models/Usuario.js";
import { sequelize } from "../src/config/dataBase.js";

describe("AuthMiddleware", () => {
  let app: Express;
  let usuarioActivoId: number;
  let usuarioInactivoId: number;
  let usuarioSessionVersion: number;

  beforeAll(async () => {
    app = createApp();

    const usuarioActivo = await Usuario.create({
      nombre: "Usuario Middleware Activo",
      email: "auth_middleware_activo@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
      sessionVersion: 3,
    });

    const usuarioInactivo = await Usuario.create({
      nombre: "Usuario Middleware Inactivo",
      email: "auth_middleware_inactivo@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: false,
      emailVerificado: true,
      sessionVersion: 0,
    });

    usuarioActivoId = usuarioActivo.id;
    usuarioInactivoId = usuarioInactivo.id;
    usuarioSessionVersion = usuarioActivo.sessionVersion;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  function crearToken(
    id: number,
    sessionVersion: number,
    jti = randomUUID(),
  ): string {
    return jwt.sign(
      {
        id,
        rol: "usuario",
        sessionVersion,
        jti,
      },
      env.jwtSecret,
      { expiresIn: "5m" },
    );
  }

  async function consultarSesionConToken(token: string) {
    return request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
  }

  it("rechaza un token con payload sin los campos de sesión requeridos", async () => {
    const token = jwt.sign(
      { id: usuarioActivoId },
      env.jwtSecret,
      { expiresIn: "5m" },
    );

    const respuesta = await consultarSesionConToken(token);

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.ok).toBe(false);
  });

  it("rechaza un JWT válido cuyo contenido no es un objeto", async () => {
    // jsonwebtoken no permite expiresIn para un payload string.
    const token = jwt.sign("payload-no-objeto", env.jwtSecret);

    const respuesta = await consultarSesionConToken(token);

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.ok).toBe(false);
  });

  it("rechaza un token inválido", async () => {
    const respuesta = await consultarSesionConToken("token-invalido");

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.ok).toBe(false);
  });

  it("rechaza tokens de usuarios inexistentes", async () => {
    const token = crearToken(999999, 0);

    const respuesta = await consultarSesionConToken(token);

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.ok).toBe(false);
  });

  it("rechaza sesiones de usuarios inactivos", async () => {
    const token = crearToken(usuarioInactivoId, 0);

    const respuesta = await consultarSesionConToken(token);

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.ok).toBe(false);
  });

  it("rechaza tokens con una versión de sesión desactualizada", async () => {
    const token = crearToken(
      usuarioActivoId,
      usuarioSessionVersion - 1,
    );

    const respuesta = await consultarSesionConToken(token);

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.ok).toBe(false);
  });

  it("acepta una sesión activa y vigente", async () => {
    const token = crearToken(
      usuarioActivoId,
      usuarioSessionVersion,
    );

    const respuesta = await consultarSesionConToken(token);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.ok).toBe(true);
    expect(respuesta.body.usuario.id).toBe(usuarioActivoId);
    expect(respuesta.body.usuario).not.toHaveProperty("passwordHash");
  });

  it("rechaza un token incluido en la blacklist", async () => {
    const jti = randomUUID();
    const expiracion = Math.floor(Date.now() / 1000) + 30;
    const token = crearToken(
      usuarioActivoId,
      usuarioSessionVersion,
      jti,
    );
    const claveBlacklist = `blacklist:jti:${jti}`;

    await blacklistToken(jti, expiracion);

    try {
      const respuesta = await consultarSesionConToken(token);

      expect(respuesta.status).toBe(401);
      expect(respuesta.body.error).toContain("sesión fue cerrada");
    } finally {
      await redisClient.del(claveBlacklist);
    }
  });

  it("responde 503 cuando Redis no puede comprobar la blacklist", async () => {
    const token = crearToken(
      usuarioActivoId,
      usuarioSessionVersion,
    );
    const existsSpy = vi
      .spyOn(redisClient, "exists")
      .mockRejectedValueOnce(new Error("Redis no disponible"));

    try {
      const respuesta = await consultarSesionConToken(token);

      expect(respuesta.status).toBe(503);
      expect(respuesta.body.ok).toBe(false);
      expect(respuesta.body.error).toContain(
        "sesiones no está disponible",
      );
    } finally {
      existsSpy.mockRestore();
    }
  });
});