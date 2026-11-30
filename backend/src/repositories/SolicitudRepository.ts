import {
  Attributes,
  Op,
  Order,
  Transaction,
  WhereOptions,
} from "sequelize";
import { Equipo } from "../models/Equipo.js";
import { Solicitud, type Estado } from "../models/Solicitud.js";
import { Usuario } from "../models/Usuario.js";
import { BaseRepository } from "./BaseRepository.js";

export interface FindAndCountAllPaginatedParams {
  estado?: Estado;
  equipoId?: number;
  categoria?: string;
  desde?: string;
  hasta?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  order?: "ASC" | "DESC";
}

export class SolicitudRepository extends BaseRepository<Solicitud> {
  constructor() {
    super(Solicitud);
  }

  async findAndCountAllPaginated({
    estado,
    equipoId,
    categoria,
    desde,
    hasta,
    page = 1,
    limit = 5,
    sortBy = "id",
    order = "DESC",
  }: FindAndCountAllPaginatedParams): Promise<{
    count: number;
    rows: Solicitud[];
  }> {
    const offset = (page - 1) * limit;
    const whereClause: WhereOptions<Attributes<Solicitud>> = {};
    const equipoWhereClause: WhereOptions<Attributes<Equipo>> = {};

    if (estado) whereClause.estado = estado;
    if (equipoId) whereClause.equipoId = equipoId;

    if (desde && hasta) {
      whereClause.fechaRetiro = { [Op.between]: [desde, hasta] };
    } else if (desde) {
      whereClause.fechaRetiro = { [Op.gte]: desde };
    } else if (hasta) {
      whereClause.fechaRetiro = { [Op.lte]: hasta };
    }

    if (categoria) equipoWhereClause.categoria = categoria;

    return this.model.findAndCountAll({
      where: whereClause,
      limit,
      offset,
      order: [[sortBy, order]] as Order,
      include: [
        {
          model: Equipo,
          as: "equipo",
          where: equipoWhereClause,
          attributes: ["codigoInventario", "nombre", "categoria", "estado"],
        },
        {
          model: Usuario,
          as: "solicitante",
          attributes: ["id", "nombre", "email"],
        },
      ],
    });
  }

  async findDetailById(id: number): Promise<Solicitud | null> {
    return this.model.findByPk(id, {
      include: [
        { model: Equipo, as: "equipo" },
        {
          model: Usuario,
          as: "solicitante",
          attributes: ["id", "nombre", "email"],
        },
        {
          model: Usuario,
          as: "autorizador",
          attributes: ["id", "nombre", "email", "rol"],
        },
      ],
    });
  }

  async findReservasEnRango(
    equipoId: number,
    fechaRetiro: string,
    fechaDevolucion: string,
    solicitudIdIgnorar: number | null = null,
    transaction?: Transaction,
  ): Promise<Solicitud | null> {
    const whereClause: WhereOptions<Attributes<Solicitud>> = {
      equipoId,
      estado: { [Op.in]: ["aprobada", "en_prestamo"] },
      [Op.and]: [
        { fechaRetiro: { [Op.lte]: fechaDevolucion } },
        { fechaDevolucion: { [Op.gte]: fechaRetiro } },
      ],
      ...(solicitudIdIgnorar
        ? { id: { [Op.ne]: solicitudIdIgnorar } }
        : {}),
    };

    return this.model.findOne({ where: whereClause, transaction });
  }

  async countPendientes(): Promise<number> {
    return this.model.count({ where: { estado: "pendiente" } });
  }

  async countAprobadas(): Promise<number> {
    return this.model.count({ where: { estado: "aprobada" } });
  }

  async findVencidas(): Promise<Solicitud[]> {
    const hoy = new Date().toISOString().slice(0, 10);

    return this.model.findAll({
      where: {
        estado: "en_prestamo",
        fechaDevolucion: { [Op.lt]: hoy },
      },
      include: [{ model: Equipo, as: "equipo" }],
    });
  }

  async findRecientes(limite = 5): Promise<Solicitud[]> {
    return this.model.findAll({
      order: [["id", "DESC"]],
      limit: limite,
      include: [
        { model: Equipo, as: "equipo", attributes: ["nombre", "categoria"] },
        {
          model: Usuario,
          as: "solicitante",
          attributes: ["id", "nombre", "email"],
        },
      ],
    });
  }

  async findByUsuarioIdEnRango(
    usuarioId: number,
    desde: string,
    hasta: string,
  ): Promise<Solicitud[]> {
    return this.model.findAll({
      where: {
        usuarioId,
        fechaRetiro: { [Op.between]: [desde, hasta] },
      },
      include: [
        {
          model: Equipo,
          as: "equipo",
          attributes: ["nombre", "categoria"],
        },
      ],
      order: [["fechaRetiro", "ASC"]],
    });
  }
}