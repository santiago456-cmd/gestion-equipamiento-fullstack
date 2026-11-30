import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { ValidationError as SequelizeValidationError, type ValidationErrorItem } from "sequelize";

import { AppError } from "../src/errors/AppError.js";
import { errorMiddleware } from "../src/middlewares/errorMiddleware.js";

function crearResponseMock(): Response {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
}

describe("errorMiddleware", () => {
  it("responde 400 y combina los mensajes de validación de Sequelize", () => {
    const items = [
        { message: "El correo no es válido" },
        { message: "El nombre es obligatorio" },
    ] as ValidationErrorItem[]

    const error = new SequelizeValidationError("Validation failed", items);

    const req = {} as Request;
    const res = crearResponseMock();
    const next = vi.fn() as unknown as NextFunction;

    errorMiddleware(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "El correo no es válido, El nombre es obligatorio",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("responde con el estado y mensaje de un AppError operativo", () => {
    const error = new AppError("Recurso no encontrado", 404);
    const req = {} as Request;
    const res = crearResponseMock();
    const next = vi.fn() as unknown as NextFunction;

    errorMiddleware(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "Recurso no encontrado",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("oculta el mensaje de un error inesperado y responde 500", () => {
    const error = new Error("detalle interno que no debe filtrarse");
    const req = {} as Request;
    const res = crearResponseMock();
    const next = vi.fn() as unknown as NextFunction;

    errorMiddleware(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "Ocurrio un error inesperado en el servidor",
    });
    expect(res.json).not.toHaveBeenCalledWith(
      expect.objectContaining({
        error: "detalle interno que no debe filtrarse",
      }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("trata un AppError no operativo como error inesperado", () => {
    const error = new AppError(
      "detalle interno sensible",
      500,
      false,
    );
    const req = {} as Request;
    const res = crearResponseMock();
    const next = vi.fn() as unknown as NextFunction;

    errorMiddleware(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "Ocurrio un error inesperado en el servidor",
    });
    expect(res.json).not.toHaveBeenCalledWith(
      expect.objectContaining({
        error: "detalle interno sensible",
      }),
    );
    expect(next).not.toHaveBeenCalled();
  });
});