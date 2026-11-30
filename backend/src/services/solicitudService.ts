import type { Transaction } from "sequelize";
import { sequelize } from "../config/dataBase.js";
import { AppError } from "../errors/AppError.js";
import { ForbiddenError } from "../errors/ForbiddenError.js";
import { NotFoundError } from "../errors/NotFoundError.js";
import { ValidationError } from "../errors/ValidationError.js";
import { Equipo } from "../models/Equipo.js";
import { HistorialSolicitud } from "../models/HistorialSolicitudes.js";
import { Solicitud } from "../models/Solicitud.js";
import type { RolUsuario } from "../models/Usuario.js";
import { EquipoRepository } from "../repositories/EquipoRepository.js";
import {
  SolicitudRepository,
  type FindAndCountAllPaginatedParams,
} from "../repositories/SolicitudRepository.js";
import { HistorialSolicitudRepository } from "../repositories/HistorialSolicitudRepository.js";

interface CrearSolicitudInput {
  equipoId: number;
  fechaRetiro: string;
  fechaDevolucion: string;
  motivo: string;
}

interface EditarSolicitudInput {
  fechaRetiro?: string;
  fechaDevolucion?: string;
  motivo?: string;
}

class SolicitudService {
  private solicitudRepo: SolicitudRepository;
  private equipoRepo: EquipoRepository;
  private historialRepo: HistorialSolicitudRepository;

  constructor() {
    this.solicitudRepo = new SolicitudRepository();
    this.equipoRepo = new EquipoRepository();
    this.historialRepo = new HistorialSolicitudRepository();
  }

  private validarRangoFechas(
    fechaRetiro: string,
    fechaDevolucion: string,
  ): void {
    if (new Date(fechaRetiro) >= new Date(fechaDevolucion)) {
      throw new ValidationError(
        "Fechas inválidas. La fecha de retiro debe ser estrictamente anterior a la fecha de devolución.",
      );
    }
  }

  private validarEquipoReservable(equipo: Equipo): void {
    if (equipo.estado === "mantenimiento" || equipo.estado === "baja") {
      throw new ValidationError(
        `No se puede reservar el equipo porque se encuentra en estado: ${equipo.estado}.`,
      );
    }
  }

  private validarPropietario(solicitud: Solicitud, usuarioId: number): void {
    if (solicitud.usuarioId !== usuarioId) {
      throw new ForbiddenError(
        "No tienes permiso para modificar esta solicitud.",
      );
    }
  }

  private async obtenerEquipoBloqueado(
    equipoId: number,
    transaction: Transaction,
  ): Promise<Equipo> {
    const equipo = await Equipo.findByPk(equipoId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!equipo) {
      throw new AppError(
        "Inconsistencia de datos: el equipo asociado a la solicitud no existe.",
        500,
        false,
      );
    }

    return equipo;
  }

  async crear(
    datos: CrearSolicitudInput,
    usuarioId: number,
  ): Promise<Solicitud> {
    const { equipoId, fechaRetiro, fechaDevolucion, motivo } = datos;
    this.validarRangoFechas(fechaRetiro, fechaDevolucion);

    return sequelize.transaction(async (transaction) => {
      const equipo = await Equipo.findByPk(equipoId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!equipo) {
        throw new ValidationError(
          "Equipo inexistente. El ID provisto no corresponde a ninguno.",
        );
      }

      this.validarEquipoReservable(equipo);

      const conflicto = await this.solicitudRepo.findReservasEnRango(
        equipoId,
        fechaRetiro,
        fechaDevolucion,
        null,
        transaction,
      );

      if (conflicto) {
        throw new ValidationError(
          "Superposición de fechas. Ya existe una solicitud aprobada o un préstamo para ese equipo en el período seleccionado.",
        );
      }

      const nuevaSolicitud = await Solicitud.create(
        {
          fechaRetiro,
          fechaDevolucion,
          motivo,
          estado: "pendiente",
          equipoId,
          usuarioId,
          autorizadoPor: null,
        },
        { transaction },
      );

      await HistorialSolicitud.create(
        {
          solicitudId: nuevaSolicitud.id,
          usuarioId,
          accion: "creacion",
          fechaHora: new Date(),
          valorAnterior: null,
          valorNuevo: "pendiente",
        },
        { transaction },
      );

      return nuevaSolicitud;
    });
  }

  async editar(
    id: number,
    datosNuevos: EditarSolicitudInput,
    usuarioId: number,
  ): Promise<Solicitud> {
    return sequelize.transaction(async (transaction) => {
      const solicitud = await Solicitud.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!solicitud) {
        throw new NotFoundError("Solicitud no encontrada.");
      }

      this.validarPropietario(solicitud, usuarioId);

      if (solicitud.estado !== "pendiente") {
        throw new ValidationError(
          "No se puede editar una solicitud que ya no esté pendiente.",
        );
      }

      const equipo = await this.obtenerEquipoBloqueado(
        solicitud.equipoId,
        transaction,
      );
      this.validarEquipoReservable(equipo);

      const nuevaFechaRetiro =
        datosNuevos.fechaRetiro ?? solicitud.fechaRetiro;
      const nuevaFechaDevolucion =
        datosNuevos.fechaDevolucion ?? solicitud.fechaDevolucion;

      this.validarRangoFechas(nuevaFechaRetiro, nuevaFechaDevolucion);

      const conflicto = await this.solicitudRepo.findReservasEnRango(
        solicitud.equipoId,
        nuevaFechaRetiro,
        nuevaFechaDevolucion,
        solicitud.id,
        transaction,
      );

      if (conflicto) {
        throw new ValidationError(
          "Superposición de fechas. El nuevo rango colisiona con una reserva aprobada o un préstamo.",
        );
      }

      const valoresAnteriores = JSON.stringify({
        fechaRetiro: solicitud.fechaRetiro,
        fechaDevolucion: solicitud.fechaDevolucion,
        motivo: solicitud.motivo,
      });

      await solicitud.update(
        {
          fechaRetiro: datosNuevos.fechaRetiro,
          fechaDevolucion: datosNuevos.fechaDevolucion,
          motivo: datosNuevos.motivo,
        },
        { transaction },
      );

      const valoresNuevos = JSON.stringify({
        fechaRetiro: solicitud.fechaRetiro,
        fechaDevolucion: solicitud.fechaDevolucion,
        motivo: solicitud.motivo,
      });

      await HistorialSolicitud.create(
        {
          solicitudId: solicitud.id,
          usuarioId,
          accion: "edicion",
          fechaHora: new Date(),
          valorAnterior: valoresAnteriores,
          valorNuevo: valoresNuevos,
        },
        { transaction },
      );

      return solicitud;
    });
  }

  async aprobar(
    id: number,
    operadorId: number,
    operadorRol: RolUsuario,
  ): Promise<Solicitud> {
    return sequelize.transaction(async (transaction) => {
      const solicitud = await Solicitud.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!solicitud) {
        throw new NotFoundError("Solicitud no encontrada.");
      }

      if (solicitud.estado !== "pendiente") {
        throw new ValidationError(
          `Transición inválida. No se puede aprobar en estado: ${solicitud.estado}.`,
        );
      }

      const equipo = await this.obtenerEquipoBloqueado(
        solicitud.equipoId,
        transaction,
      );
      this.validarEquipoReservable(equipo);

      if (
        equipo.requiereAutorizacion &&
        !["admin", "encargado"].includes(operadorRol)
      ) {
        throw new ForbiddenError(
          "Este equipo requiere la autorización de un administrador o encargado.",
        );
      }

      const conflicto = await this.solicitudRepo.findReservasEnRango(
        solicitud.equipoId,
        solicitud.fechaRetiro,
        solicitud.fechaDevolucion,
        null,
        transaction,
      );

      if (conflicto) {
        throw new ValidationError(
          "No se puede aprobar: ya existe una reserva o un préstamo para ese equipo en las mismas fechas.",
        );
      }

      const estadoAnterior = solicitud.estado;

      await solicitud.update(
        {
          estado: "aprobada",
          autorizadoPor: operadorId,
        },
        { transaction },
      );

      await HistorialSolicitud.create(
        {
          solicitudId: solicitud.id,
          usuarioId: operadorId,
          accion: "aprobacion",
          fechaHora: new Date(),
          valorAnterior: estadoAnterior,
          valorNuevo: "aprobada",
        },
        { transaction },
      );

      return solicitud;
    });
  }

  async iniciarPrestamo(
    id: number,
    operadorId: number,
  ): Promise<Solicitud> {
    return sequelize.transaction(async (transaction) => {
      const solicitud = await Solicitud.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!solicitud) {
        throw new NotFoundError("Solicitud no encontrada.");
      }

      if (solicitud.estado !== "aprobada") {
        throw new ValidationError(
          "Solo se puede registrar la entrega de una solicitud aprobada.",
        );
      }

      const equipo = await this.obtenerEquipoBloqueado(
        solicitud.equipoId,
        transaction,
      );

      if (equipo.estado !== "disponible") {
        throw new ValidationError(
          `No se puede entregar el equipo: su estado actual es ${equipo.estado}.`,
        );
      }

      const estadoAnterior = solicitud.estado;

      await solicitud.update({ estado: "en_prestamo" }, { transaction });
      await equipo.update({ estado: "prestado" }, { transaction });

      await HistorialSolicitud.create(
        {
          solicitudId: solicitud.id,
          usuarioId: operadorId,
          accion: "entrega",
          fechaHora: new Date(),
          valorAnterior: estadoAnterior,
          valorNuevo: "en_prestamo",
        },
        { transaction },
      );

      return solicitud;
    });
  }

  async obtenerTodas(
    query: FindAndCountAllPaginatedParams,
  ): Promise<{ count: number; rows: Solicitud[] }> {
    return this.solicitudRepo.findAndCountAllPaginated(query);
  }

  async obtenerPorId(id: number): Promise<Solicitud | null> {
    return this.solicitudRepo.findDetailById(id);
  }

  async cancelar(id: number, operadorId: number): Promise<Solicitud> {
    return sequelize.transaction(async (transaction) => {
      const solicitud = await Solicitud.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!solicitud) {
        throw new NotFoundError("Solicitud no encontrada.");
      }

      this.validarPropietario(solicitud, operadorId);

      if (!["pendiente", "aprobada"].includes(solicitud.estado)) {
        throw new ValidationError(
          "Solo se pueden cancelar solicitudes pendientes o aprobadas que todavía no fueron entregadas.",
        );
      }

      const estadoAnterior = solicitud.estado;

      await solicitud.update({ estado: "cancelada" }, { transaction });

      await HistorialSolicitud.create(
        {
          solicitudId: solicitud.id,
          usuarioId: operadorId,
          accion: "cancelacion",
          fechaHora: new Date(),
          valorAnterior: estadoAnterior,
          valorNuevo: "cancelada",
        },
        { transaction },
      );

      return solicitud;
    });
  }

  async devolver(
    id: number,
    operadorId: number,
    operadorRol: RolUsuario,
  ): Promise<Solicitud> {
    return sequelize.transaction(async (transaction) => {
      const solicitud = await Solicitud.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!solicitud) {
        throw new NotFoundError("Solicitud no encontrada.");
      }

      if (
        solicitud.usuarioId !== operadorId &&
        operadorRol !== "admin"
      ) {
        throw new ForbiddenError(
          "Solo el dueño de la solicitud o un administrador puede registrar la devolución.",
        );
      }

      if (solicitud.estado !== "en_prestamo") {
        throw new ValidationError(
          "Solo se pueden devolver solicitudes que estén en préstamo.",
        );
      }

      const equipo = await this.obtenerEquipoBloqueado(
        solicitud.equipoId,
        transaction,
      );
      const estadoAnterior = solicitud.estado;

      await solicitud.update({ estado: "devuelta" }, { transaction });

      if (equipo.estado === "prestado") {
        await equipo.update({ estado: "disponible" }, { transaction });
      }

      await HistorialSolicitud.create(
        {
          solicitudId: solicitud.id,
          usuarioId: operadorId,
          accion: "devolucion",
          fechaHora: new Date(),
          valorAnterior: estadoAnterior,
          valorNuevo: "devuelta",
        },
        { transaction },
      );

      return solicitud;
    });
  }

  async rechazar(id: number, operadorId: number): Promise<Solicitud> {
    return sequelize.transaction(async (transaction) => {
      const solicitud = await Solicitud.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!solicitud) {
        throw new NotFoundError("Solicitud no encontrada.");
      }

      if (solicitud.estado !== "pendiente") {
        throw new ValidationError(
          "Solo se pueden rechazar solicitudes pendientes.",
        );
      }

      const estadoAnterior = solicitud.estado;

      await solicitud.update(
        {
          estado: "rechazada",
          autorizadoPor: operadorId,
        },
        { transaction },
      );

      await HistorialSolicitud.create(
        {
          solicitudId: solicitud.id,
          usuarioId: operadorId,
          accion: "rechazo",
          fechaHora: new Date(),
          valorAnterior: estadoAnterior,
          valorNuevo: "rechazada",
        },
        { transaction },
      );

      return solicitud;
    });
  }

  async obtenerResumenDashboard() {
    const pendientes = await this.solicitudRepo.countPendientes();
    const aprobadas = await this.solicitudRepo.countAprobadas();
    const vencidas = await this.solicitudRepo.findVencidas();
    const equiposDisponibles = await this.equipoRepo.countDisponibles();
    const equiposPorCategoria = await this.equipoRepo.countPorCategoria();
    const solicitudesRecientes = await this.solicitudRepo.findRecientes();

    return {
      pendientes,
      aprobadas,
      vencidas: vencidas.length,
      equiposDisponibles,
      equiposPorCategoria,
      solicitudesRecientes,
      listadoVencidas: vencidas,
    };
  }

  async obtenerHistorial(
    solicitudId: number,
  ): Promise<HistorialSolicitud[]> {
    const solicitud = await this.solicitudRepo.findById(solicitudId);

    if (!solicitud) {
      throw new NotFoundError("Solicitud no encontrada.");
    }

    return this.historialRepo.findAll({
      where: { solicitudId },
      order: [["fechaHora", "ASC"]],
      include: [{ association: "operador" }],
    });
  }
}

export const solicitudService = new SolicitudService();