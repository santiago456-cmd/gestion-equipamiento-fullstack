import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import { sequelize } from "../src/config/dataBase.js";
import { Equipo } from "../src/models/Equipo.js";
import { HistorialSolicitud } from "../src/models/HistorialSolicitudes.js";
import { Solicitud } from "../src/models/Solicitud.js";
import { Usuario } from "../src/models/Usuario.js";
import { BaseRepository } from "../src/repositories/BaseRepository.js";
import { EquipoRepository } from "../src/repositories/EquipoRepository.js";
import { HistorialSolicitudRepository } from "../src/repositories/HistorialSolicitudRepository.js";

describe("operaciones de repositorios", () => {
  let usuarioId: number;
  let solicitudId: number;
  let equipoId: number;

  beforeAll(async () => {
    const usuario = await Usuario.create({
      nombre: "Usuario pruebas de repositorios",
      email: "usuario_repositorios_test@test.com",
      passwordHash: "hash-de-prueba-no-utilizable",
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    });

    const equipo = await Equipo.create({
      codigoInventario: "EQ-REPOSITORY-METHODS",
      nombre: "Equipo para pruebas de repositorio",
      categoria: "Pruebas de repositorio",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });

    const solicitud = await Solicitud.create({
      equipoId: equipo.id,
      usuarioId: usuario.id,
      fechaRetiro: "2035-03-01",
      fechaDevolucion: "2035-03-05",
      motivo: "Prueba del repositorio de historial",
      estado: "pendiente",
      autorizadoPor: null,
    });

    usuarioId = usuario.id;
    equipoId = equipo.id;
    solicitudId = solicitud.id;

    await HistorialSolicitud.bulkCreate([
      {
        solicitudId,
        usuarioId,
        accion: "creacion",
        fechaHora: new Date("2035-02-01T10:00:00.000Z"),
        valorAnterior: null,
        valorNuevo: "pendiente",
      },
      {
        solicitudId,
        usuarioId,
        accion: "edicion",
        fechaHora: new Date("2035-02-02T10:00:00.000Z"),
        valorAnterior: "motivo anterior",
        valorNuevo: "motivo actualizado",
      },
    ]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("cuenta registros y elimina una instancia mediante BaseRepository", async () => {
    const equipoParaEliminar = await Equipo.create({
      codigoInventario: "EQ-BASE-REPOSITORY-DELETE",
      nombre: "Equipo para eliminar",
      categoria: "Pruebas de repositorio",
      estado: "disponible",
      requiereAutorizacion: false,
      ubicacion: "Laboratorio de pruebas",
    });

    const repositorio = new BaseRepository<Equipo>(Equipo);

    await expect(
      repositorio.count({ where: { id: equipoParaEliminar.id } }),
    ).resolves.toBe(1);

    await expect(
      repositorio.deleteInstance(equipoParaEliminar),
    ).resolves.toBe(true);

    await expect(
      Equipo.findByPk(equipoParaEliminar.id),
    ).resolves.toBeNull();
  });

  it("busca un equipo por su código de inventario", async () => {
    const repositorio = new EquipoRepository();

    const equipoEncontrado = await repositorio.findByCodigoInventario(
      "EQ-REPOSITORY-METHODS",
    );

    expect(equipoEncontrado?.id).toBe(equipoId);
    expect(equipoEncontrado?.codigoInventario).toBe(
      "EQ-REPOSITORY-METHODS",
    );

    await expect(
      repositorio.findByCodigoInventario("EQ-INEXISTENTE"),
    ).resolves.toBeNull();
  });

  it("obtiene el historial de una solicitud en orden cronológico", async () => {
    const repositorio = new HistorialSolicitudRepository();

    const historial = await repositorio.findBySolicitudId(solicitudId);

    expect(historial).toHaveLength(2);
    expect(historial.map((registro) => registro.accion)).toEqual([
      "creacion",
      "edicion",
    ]);
  });
});