import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import { SolicitudRepository } from "../src/repositories/SolicitudRepository.js";
import { equipoService } from "../src/services/equipoService.js";

describe("filtros por categoría", () => {
  let usuarioId: number;
  let equipoCategoriaObjetivo: Equipo;
  let equipoOtraCategoria: Equipo;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario filtros categoría",
      email: "usuario_filtros_categoria_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    usuarioId = usuario.id;

    equipoCategoriaObjetivo = await Equipo.create({
      codigoInventario: "EQ-CATEGORIA-OBJETIVO",
      nombre: "Equipo categoría objetivo",
      categoria: "Categoria objetivo",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });

    equipoOtraCategoria = await Equipo.create({
      codigoInventario: "EQ-OTRA-CATEGORIA",
      nombre: "Equipo otra categoría",
      categoria: "Otra categoria",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });

    await Solicitud.bulkCreate([
      {
        equipoId: equipoCategoriaObjetivo.id,
        usuarioId,
        fechaRetiro: "2039-05-01",
        fechaDevolucion: "2039-05-05",
        motivo: "Solicitud de la categoría objetivo",
        estado: "pendiente",
        autorizadoPor: null,
      },
      {
        equipoId: equipoOtraCategoria.id,
        usuarioId,
        fechaRetiro: "2039-05-10",
        fechaDevolucion: "2039-05-15",
        motivo: "Solicitud de otra categoría",
        estado: "pendiente",
        autorizadoPor: null,
      },
    ]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("filtra equipos disponibles por categoría", async () => {
    const equipos = await equipoService.obtenerDisponibles({
      categoria: "Categoria objetivo",
    });

    expect(equipos).toHaveLength(1);
    expect(equipos[0].id).toBe(equipoCategoriaObjetivo.id);
  });

  it("filtra solicitudes por la categoría de su equipo asociado", async () => {
    const repositorio = new SolicitudRepository();

    const resultado = await repositorio.findAndCountAllPaginated({
      categoria: "Categoria objetivo",
      limit: 10,
    });

    expect(resultado.count).toBe(1);
    expect(resultado.rows).toHaveLength(1);
    expect(resultado.rows[0].equipoId).toBe(equipoCategoriaObjetivo.id);
  });
});