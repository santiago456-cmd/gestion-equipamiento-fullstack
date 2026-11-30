import {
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
import type { ZodSchema } from "zod";

import {
  requestContext,
  requestContextMiddleware,
} from "../src/middlewares/requestContext.js";
import { validate } from "../src/middlewares/validate.js";

describe("requestContextMiddleware", () => {
  it("conserva el x-request-id recibido y lo guarda en el contexto", () => {
    const req = {
      headers: {
        "x-request-id": "request-id-prueba",
      },
    } as unknown as Request;

    const res = {
      setHeader: vi.fn(),
    } as unknown as Response;

    let requestIdDentroDelContexto: string | undefined;
    const next = vi.fn(() => {
      requestIdDentroDelContexto =
        requestContext.getStore()?.requestId;
    }) as unknown as NextFunction;

    requestContextMiddleware(req, res, next);

    expect(res.setHeader).toHaveBeenCalledWith(
      "x-request-id",
      "request-id-prueba",
    );
    expect(requestIdDentroDelContexto).toBe("request-id-prueba");
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("genera un UUID si el encabezado falta, está vacío o llega repetido", () => {
    const valoresHeader: Array<string | string[] | undefined> = [
      undefined,
      "   ",
      ["request-id-1", "request-id-2"],
    ];

    for (const valorHeader of valoresHeader) {
      const headers: Record<string, string | string[] | undefined> = {};

      if (valorHeader !== undefined) {
        headers["x-request-id"] = valorHeader;
      }

      const req = { headers } as unknown as Request;
      const res = {
        setHeader: vi.fn(),
      } as unknown as Response;

      let requestIdDentroDelContexto: string | undefined;
      const next = vi.fn(() => {
        requestIdDentroDelContexto =
          requestContext.getStore()?.requestId;
      }) as unknown as NextFunction;

      requestContextMiddleware(req, res, next);

      const requestIdDelHeader = vi.mocked(res.setHeader).mock.calls[0]?.[1];

      expect(requestIdDelHeader).toEqual(expect.any(String));
      expect(requestIdDelHeader).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(requestIdDentroDelContexto).toBe(requestIdDelHeader);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });
});

describe("validate", () => {
  it("pasa al siguiente middleware un error que no es de Zod", () => {
    const error = new Error("Fallo inesperado del parser");
    const schema = {
      parse: vi.fn(() => {
        throw error;
      }),
    } as unknown as ZodSchema;

    const middleware = validate({ body: schema });
    const req = {
      body: {},
    } as Request;
    const res = {} as Response;
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(error);
  });
});