import { describe, expect, it, vi } from "vitest";
import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { checkRole } from "../src/middlewares/verifRolMiddleware.js";

describe("checkRole", () => {
  it("responde 500 si se ejecuta sin un usuario autenticado", () => {
    const req = {} as Request;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;

    checkRole(["admin"])(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "Error de configuración de seguridad del servidor.",
    });
    expect(next).not.toHaveBeenCalled();
  });
});