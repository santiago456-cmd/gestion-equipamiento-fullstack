import type { CreationAttributes } from "sequelize";
import { Equipo } from "../../models/Equipo.js";

export const seedEquipos = async (): Promise<void> => {
  const equipos = [
    {
      codigoInventario: "INV-2026-001",
      nombre: "Notebook Dell Vostro 14",
      categoria: "notebook",
      estado: "disponible",
      ubicacion: "Laboratorio A5",
      requiereAutorizacion: false,
    },
    {
      // Tiene una reserva futura; todavía no se entregó físicamente.
      codigoInventario: "INV-2026-002",
      nombre: "Notebook HP ProBook",
      categoria: "notebook",
      estado: "disponible",
      ubicacion: "Laboratorio B2",
      requiereAutorizacion: false,
    },
    {
      codigoInventario: "INV-2026-003",
      nombre: "Proyector Epson PowerLite",
      categoria: "proyector",
      estado: "disponible",
      ubicacion: "Auditorio Central",
      requiereAutorizacion: true,
    },
    {
      // Tiene un préstamo activo vencido.
      codigoInventario: "INV-2026-004",
      nombre: "Proyector ViewSonic 4K",
      categoria: "proyector",
      estado: "prestado",
      ubicacion: "Sala de Reuniones",
      requiereAutorizacion: true,
    },
    {
      // Tiene un préstamo activo vencido.
      codigoInventario: "INV-2026-005",
      nombre: "Cámara Sony Alpha 7 III",
      categoria: "cámara",
      estado: "prestado",
      ubicacion: "Pañol Ingeniería",
      requiereAutorizacion: true,
    },
    {
      codigoInventario: "INV-2026-006",
      nombre: "Cámara Canon EOS R6",
      categoria: "cámara",
      estado: "disponible",
      ubicacion: "Pañol Ingeniería",
      requiereAutorizacion: true,
    },
    {
      codigoInventario: "INV-2026-007",
      nombre: "Kit de Red Cisco Básico",
      categoria: "kit de red",
      estado: "disponible",
      ubicacion: "Laboratorio de Redes",
      requiereAutorizacion: false,
    },
    {
      codigoInventario: "INV-2026-008",
      nombre: "Osciloscopio Digital Rigol",
      categoria: "osciloscopio",
      estado: "mantenimiento",
      ubicacion: "Laboratorio Electrónica",
      requiereAutorizacion: false,
    },
  ] satisfies CreationAttributes<Equipo>[];

  let creados = 0;
  let existentes = 0;

  for (const equipo of equipos) {
    const [, created] = await Equipo.findOrCreate({
      where: { codigoInventario: equipo.codigoInventario },
      defaults: equipo,
    });

    if (created) {
      creados++;
    } else {
      existentes++;
    }
  }

  console.log(`🌱 Equipos: ${creados} creados, ${existentes} ya existentes.`);
};