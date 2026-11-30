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

import { solicitudController } from "../src/controllers/solicitudController.js";
import { solicitudService } from "../src/services/solicitudService.js";

function crearRequest(): Request {
  return {
    validated: {
      query: {},
      params: { id: 123 },
      body: {},
    },
    user: {
      id: 7,
      rol: "admin",
    },
  } as unknown as Request;
}

function crearResponse(): Response {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe("propagación de errores en SolicitudController", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("propaga errores al listar solicitudes", async () => {
    const error = new Error("Fallo al listar solicitudes");
    vi.spyOn(solicitudService, "obtenerTodas").mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.listarPaginado(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("propaga errores al obtener el detalle de una solicitud", async () => {
    const error = new Error("Fallo al obtener el detalle");
    vi.spyOn(solicitudService, "obtenerPorId").mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.obtenerDetalle(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("propaga errores al aprobar una solicitud", async () => {
    const error = new Error("Fallo al aprobar la solicitud");
    vi.spyOn(solicitudService, "aprobar").mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.aprobarSolicitud(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("propaga errores al iniciar un préstamo", async () => {
    const error = new Error("Fallo al iniciar el préstamo");
    vi.spyOn(solicitudService, "iniciarPrestamo").mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.iniciarPrestamo(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("propaga errores al rechazar una solicitud", async () => {
    const error = new Error("Fallo al rechazar la solicitud");
    vi.spyOn(solicitudService, "rechazar").mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.rechazarSolicitud(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("propaga errores al obtener el resumen del dashboard", async () => {
    const error = new Error("Fallo al obtener el resumen");
    vi.spyOn(
      solicitudService,
      "obtenerResumenDashboard",
    ).mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.obtenerResumenDashboard(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("propaga errores al obtener el historial de una solicitud", async () => {
    const error = new Error("Fallo al obtener el historial");
    vi.spyOn(solicitudService, "obtenerHistorial").mockRejectedValue(error);

    const req = crearRequest();
    const res = crearResponse();
    const next = vi.fn();

    await solicitudController.obtenerHistorial(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });
});