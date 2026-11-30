import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { sequelize } from "../src/config/dataBase.js";
import { env } from "../src/config/env.js";
import { AUTH_COOKIE_NAME } from "../src/config/cookieConfig.js";
import { Usuario } from "../src/models/Usuario.js";

const PASSWORD_INICIAL = "Password123";
const PASSWORD_CAMBIADA = "Password456";
const PASSWORD_RESTABLECIDA = "Password789";
const EMAIL = "session-version@test.com";

function extraerCookie(
  headers: string | string[] | undefined,
): string {
  const cookies = Array.isArray(headers)
    ? headers
    : headers
      ? [headers]
      : [];

  const cookie = cookies.find((value) =>
    value.startsWith(`${AUTH_COOKIE_NAME}=`),
  );

  if (!cookie) {
    throw new Error("La respuesta no incluyó la cookie de sesión.");
  }

  return cookie.split(";", 1)[0];
}

describe("Revocación de sesiones mediante sessionVersion", () => {
  let app: Express;
  let usuarioId: number;
  let cookieSesionA: string;
  let cookieSesionB: string;
  let cookieSesionTrasCambio: string;

  beforeAll(async () => {
    app = createApp();

    const registro = await request(app)
      .post("/api/auth/register")
      .send({
        email: EMAIL,
        password: PASSWORD_INICIAL,
        nombre: "Usuario Session Version",
        rol: "usuario",
      });

    expect(registro.status).toBe(201);
    usuarioId = registro.body.data.id;

    const tokenConfirmacion = jwt.sign(
      {
        id: usuarioId,
        type: "email-confirmation",
      },
      env.jwtEmailSecret,
      { expiresIn: "24h" },
    );

    const confirmacion = await request(app).get(
      `/api/auth/confirmar/${tokenConfirmacion}`,
    );

    expect(confirmacion.status).toBe(200);

    const loginA = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD_INICIAL });

    expect(loginA.status).toBe(200);
    cookieSesionA = extraerCookie(loginA.headers["set-cookie"]);

    const loginB = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD_INICIAL });

    expect(loginB.status).toBe(200);
    cookieSesionB = extraerCookie(loginB.headers["set-cookie"]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("invalida todas las sesiones anteriores al cambiar la contraseña", async () => {
    const cambio = await request(app)
      .post("/api/usuarios/me/password")
      .set("Cookie", cookieSesionA)
      .send({
        passwordActual: PASSWORD_INICIAL,
        passwordNueva: PASSWORD_CAMBIADA,
      });

    expect(cambio.status).toBe(200);

    const sesionAAnterior = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieSesionA);

    const sesionBAnterior = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieSesionB);

    expect(sesionAAnterior.status).toBe(401);
    expect(sesionBAnterior.status).toBe(401);

    const nuevoLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD_CAMBIADA });

    expect(nuevoLogin.status).toBe(200);
    cookieSesionTrasCambio = extraerCookie(
      nuevoLogin.headers["set-cookie"],
    );
  });

  it("invalida el enlace de recuperación después del primer uso", async () => {
    const usuario = await Usuario.findByPk(usuarioId)

    expect(usuario).not.toBeNull();

    const versionDelToken = usuario!.sessionVersion;

    const tokenRestablecimiento = jwt.sign(
      {
        id: usuarioId,
        type: "password-reset",
        sessionVersion: versionDelToken
      },
      env.jwtEmailSecret,
      { expiresIn: "30m" },
    );

    const restablecimiento = await request(app)
      .post("/api/auth/restablecer-contrasena")
      .send({
        token: tokenRestablecimiento,
        nuevaContrasena: PASSWORD_RESTABLECIDA,
      });

    expect(restablecimiento.status).toBe(200);

    const sesionAnterior = await request(app)
      .get("/api/auth/me")
      .set("Cookie", cookieSesionTrasCambio);

    expect(sesionAnterior.status).toBe(401);

    const reusoDelToken = await request(app)
      .post("/api/auth/restablecer-contrasena")
      .send({
        token: tokenRestablecimiento,
        nuevaContrasena: "OtraPassword123",
      });

    expect(reusoDelToken.status).toBe(400);

    const loginConPasswordRestablecida = await request(app)
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD_RESTABLECIDA });

    expect(loginConPasswordRestablecida.status).toBe(200);
  });
});