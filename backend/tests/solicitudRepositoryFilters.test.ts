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

describe("filtros por fecha de SolicitudRepository", () => {
  let repositorio: SolicitudRepository;
  let equipoId: number;

  beforeAll(async () => {
    repositorio = new SolicitudRepository();

    const usuario = await Usuario.create({
      nombre: "Usuario filtros de solicitudes",
      email: "usuario_filtros_solicitudes_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    const equipo = await Equipo.create({
      codigoInventario: "EQ-FILTROS-FECHA-REPOSITORY",
      nombre: "Equipo para filtros por fecha",
      categoria: "Pruebas de repositorio",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });

    equipoId = equipo.id;

    await Solicitud.bulkCreate([
      {
        equipoId,
        usuarioId: usuario.id,
        fechaRetiro: "2035-01-10",
        fechaDevolucion: "2035-01-12",
        motivo: "Solicitud anterior al límite",
        estado: "pendiente",
        autorizadoPor: null,
      },
      {
        equipoId,
        usuarioId: usuario.id,
        fechaRetiro: "2035-01-20",
        fechaDevolucion: "2035-01-22",
        motivo: "Solicitud posterior al límite",
        estado: "pendiente",
        autorizadoPor: null,
      },
    ]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("filtra dentro de un rango cuando recibe desde y hasta", async () => {
    const resultado = await repositorio.findAndCountAllPaginated({
      equipoId,
      desde: "2035-01-05",
      hasta: "2035-01-15",
    });

    expect(resultado.count).toBe(1);
    expect(resultado.rows).toHaveLength(1);
    expect(resultado.rows[0].fechaRetiro).toBe("2035-01-10");
  });

  it("filtra desde una fecha cuando solo recibe desde", async () => {
    const resultado = await repositorio.findAndCountAllPaginated({
      equipoId,
      desde: "2035-01-15",
    });

    expect(resultado.count).toBe(1);
    expect(resultado.rows).toHaveLength(1);
    expect(resultado.rows[0].fechaRetiro).toBe("2035-01-20");
  });

  it("filtra hasta una fecha cuando solo recibe hasta", async () => {
    const resultado = await repositorio.findAndCountAllPaginated({
      equipoId,
      hasta: "2035-01-15",
    });

    expect(resultado.count).toBe(1);
    expect(resultado.rows).toHaveLength(1);
    expect(resultado.rows[0].fechaRetiro).toBe("2035-01-10");
  });
});