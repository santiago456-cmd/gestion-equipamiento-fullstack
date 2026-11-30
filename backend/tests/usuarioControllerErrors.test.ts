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

import { usuarioController } from "../src/controllers/usuarioController.js";
import { usuarioService } from "../src/services/usuarioService.js";

describe("propagación de errores en UsuarioController", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("pasa al middleware los errores al actualizar el perfil", async () => {
    const error = new Error("Fallo al actualizar el perfil");

    vi.spyOn(
      usuarioService,
      "actualizarNombre",
    ).mockRejectedValueOnce(error);

    const req = {
      validated: {
        body: {
          nombre: "Nombre actualizado",
        },
      },
      user: {
        id: 7,
      },
    } as unknown as Request;

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;

    const next = vi.fn() as unknown as NextFunction;

    await usuarioController.actualizarPerfil(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(vi.mocked(next).mock.calls[0]?.[0]).toBe(error);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});