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

function crearResponse(): Response {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    clearCookie: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe("logout sin metadatos completos de sesión", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("cierra la sesión sin blacklist si el token no tiene jti", async () => {
    const redisSetSpy = vi.spyOn(redisClient, "set");
    const req = {
      user: {
        id: 7,
        nombre: "Usuario de prueba",
        rol: "usuario",
        exp: Math.floor(Date.now() / 1000) + 60,
        sessionVersion: 0,
      },
    } as unknown as Request;
    const res = crearResponse();
    const next = vi.fn() as unknown as NextFunction;

    await authController.logout(req, res, next);

    expect(redisSetSpy).not.toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      message: "Sesion cerrada exitosamente.",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("cierra la sesión sin blacklist si el token no tiene exp", async () => {
    const redisSetSpy = vi.spyOn(redisClient, "set");
    const req = {
      user: {
        id: 7,
        nombre: "Usuario de prueba",
        rol: "usuario",
        jti: "jti-sin-exp",
        sessionVersion: 0,
      },
    } as unknown as Request;
    const res = crearResponse();
    const next = vi.fn() as unknown as NextFunction;

    await authController.logout(req, res, next);

    expect(redisSetSpy).not.toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      message: "Sesion cerrada exitosamente.",
    });
    expect(next).not.toHaveBeenCalled();
  });
});