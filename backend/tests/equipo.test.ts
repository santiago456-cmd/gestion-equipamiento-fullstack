import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import type { Express } from "express";
import type { Server } from "http";

import { createApp } from "../src/app.js";
import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { EquipoRepository } from "../src/repositories/EquipoRepository.js";
import { equipoService } from "../src/services/equipoService.js";

const JWT_EMAIL_SECRET =
  process.env.JWT_EMAIL_SECRET || "secreto_email_para_pruebas_456";

describe("API de equipos disponibles", () => {
  let app: Express;
  let server: Server;
  let agent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    app = createApp();
    server = app.listen(0);

    const registro = await request(app).post("/api/auth/register").send({
      email: "equipo_test@test.com",
      password: "Password123",
      nombre: "Usuario Test Equipos",
      rol: "usuario",
    });

    const usuarioId = registro.body.data.id;

    const confirmationToken = jwt.sign(
      { id: usuarioId, type: "email-confirmation" },
      JWT_EMAIL_SECRET,
      { expiresIn: "24h" },
    );

    await request(app).get(`/api/auth/confirmar/${confirmationToken}`);

    agent = request.agent(app);

    const login = await agent.post("/api/auth/login").send({
      email: "equipo_test@test.com",
      password: "Password123",
    });

    if (login.status !== 200) {
      throw new Error(
        `No se pudo iniciar sesión para los tests de equipos: ${login.status}`,
      );
    }
  });

  afterAll(async () => {
    await sequelize.close();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  async function crearEquipo(
    codigoInventario: string,
    nombre: string,
    categoria: string,
    estado: "disponible" | "prestado" | "mantenimiento" | "baja",
  ): Promise<Equipo> {
    return Equipo.create({
      codigoInventario,
      nombre,
      categoria,
      estado,
      ubicacion: "Laboratorio de pruebas",
      requiereAutorizacion: false,
    });
  }

  it("rechaza listar equipos sin autenticación (401)", async () => {
    const respuesta = await request(app).get("/api/equipos");

    expect(respuesta.status).toBe(401);
  });

  it("devuelve solo equipos disponibles y los ordena por nombre", async () => {
    await crearEquipo(
      "EQ-API-AVAILABLE-B",
      "Notebook Beta",
      "categoria-api-disponibles",
      "disponible",
    );
    await crearEquipo(
      "EQ-API-AVAILABLE-A",
      "Notebook Alfa",
      "categoria-api-disponibles",
      "disponible",
    );
    await crearEquipo(
      "EQ-API-BORROWED",
      "Notebook Prestada",
      "categoria-api-disponibles",
      "prestado",
    );
    await crearEquipo(
      "EQ-API-MAINTENANCE",
      "Notebook Mantenimiento",
      "categoria-api-disponibles",
      "mantenimiento",
    );

    const respuesta = await agent.get(
      "/api/equipos?categoria=categoria-api-disponibles",
    );

    expect(respuesta.status).toBe(200);
    expect(
      respuesta.body.data.map((equipo: Equipo) => equipo.nombre),
    ).toEqual(["Notebook Alfa", "Notebook Beta"]);
    expect(
      respuesta.body.data.every(
        (equipo: Equipo) => equipo.estado === "disponible",
      ),
    ).toBe(true);
  });

  it("rechaza una categoría vacía luego de aplicar trim (400)", async () => {
    const respuesta = await agent.get("/api/equipos?categoria=%20%20");

    expect(respuesta.status).toBe(400);
  });

  it("cuenta equipos disponibles y agrupa el inventario por categoría", async () => {
    const repo = new EquipoRepository();
    const disponiblesAntes = await repo.countDisponibles();

    await crearEquipo(
      "EQ-REPO-AVAILABLE-A",
      "Equipo Conteo Alfa",
      "categoria-repositorio-test",
      "disponible",
    );
    await crearEquipo(
      "EQ-REPO-AVAILABLE-B",
      "Equipo Conteo Beta",
      "categoria-repositorio-test",
      "disponible",
    );
    await crearEquipo(
      "EQ-REPO-BORROWED",
      "Equipo Conteo Prestado",
      "categoria-repositorio-test",
      "prestado",
    );

    expect(await repo.countDisponibles()).toBe(disponiblesAntes + 2);

    const conteos = await repo.countPorCategoria();
    const conteoCategoria = conteos.find(
      (item) => item.categoria === "categoria-repositorio-test",
    );

    expect(conteoCategoria).toEqual({
      categoria: "categoria-repositorio-test",
      total: "3",
    });
  });

  it("pasa al middleware de errores si falla la consulta del servicio", async () => {
    const servicioSpy = vi
      .spyOn(equipoService, "obtenerDisponibles")
      .mockRejectedValueOnce(new Error("Fallo simulado de consulta"));

    try {
      const respuesta = await agent.get("/api/equipos");

      expect(respuesta.status).toBe(500);
    } finally {
      servicioSpy.mockRestore();
    }
  });
});