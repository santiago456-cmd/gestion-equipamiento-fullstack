import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { authController } from "../src/controllers/authController.js";
import { redisClient } from "../src/config/redisClient.js";
import { AppError } from "../src/errors/AppError.js";
import { authService } from "../src/services/authService.js";

function crearResponse(): Response {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    cookie: vi.fn().mockReturnThis(),
    clearCookie: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe("propagación de errores en AuthController", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("pasa al middleware el error si Redis falla durante el logout", async () => {
    const errorRedis = new Error("Redis no disponible");
    const redisSetSpy = vi
      .spyOn(redisClient, "set")
      .mockRejectedValueOnce(errorRedis);

    const req = {
      user: {
        id: 7,
        nombre: "Usuario de prueba",
        rol: "usuario",
        jti: "jti-logout-test",
        exp: Math.floor(Date.now() / 1000) + 60,
        sessionVersion: 0,
      },
    } as unknown as Request;

    const res = crearResponse();
    const next = vi.fn() as unknown as NextFunction;

    await authController.logout(req, res, next);

    expect(redisSetSpy).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledTimes(1);

    const errorPropagado = vi.mocked(next).mock.calls[0]?.[0];

    expect(errorPropagado).toBeInstanceOf(AppError);
    expect(errorPropagado).toMatchObject({
      statusCode: 503,
    });
    expect(res.clearCookie).not.toHaveBeenCalled();
  });

  it("pasa al middleware los errores al solicitar recuperación de contraseña", async () => {
    const error = new Error("Fallo al solicitar recuperación");
    vi.spyOn(
      authService,
      "solicitarRecuperacion",
    ).mockRejectedValueOnce(error);

    const req = {
      validated: {
        body: {
          email: "usuario@test.com",
        },
      },
    } as unknown as Request;

    const res = crearResponse();
    const next = vi.fn() as unknown as NextFunction;

    await authController.solicitarRecuperacion(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(vi.mocked(next).mock.calls[0]?.[0]).toBe(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("pasa al middleware los errores al obtener el usuario actual", async () => {
    const error = new Error("Fallo al obtener usuario actual");
    vi.spyOn(
      authService,
      "obtenerUsuarioActual",
    ).mockRejectedValueOnce(error);

    const req = {
      user: {
        id: 7,
      },
    } as unknown as Request;

    const res = crearResponse();
    const next = vi.fn() as unknown as NextFunction;

    await authController.me(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(vi.mocked(next).mock.calls[0]?.[0]).toBe(error);
    expect(res.status).not.toHaveBeenCalled();
  });
});