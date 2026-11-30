import type { Migration } from "../db/migrator.js";

export const up: Migration = async ({ context }) => {
  await context.sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_solicitudes_fechas_validas'
      ) THEN
        ALTER TABLE "SOLICITUDES"
        ADD CONSTRAINT chk_solicitudes_fechas_validas
        CHECK ("fechaRetiro" < "fechaDevolucion");
      END IF;
    END
    $$;
  `);

  await context.sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_solicitudes_reserva_equipo_retiro
    ON "SOLICITUDES" ("equipoId", "fechaRetiro")
    INCLUDE ("fechaDevolucion")
    WHERE "estado" IN ('aprobada', 'en_prestamo');
  `);

  await context.sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_solicitudes_estado_fecha_retiro
    ON "SOLICITUDES" ("estado", "fechaRetiro");
  `);

  await context.sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_solicitudes_usuario_fecha_retiro
    ON "SOLICITUDES" ("usuarioId", "fechaRetiro");
  `);

  await context.sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_solicitudes_prestamo_vencimiento
    ON "SOLICITUDES" ("fechaDevolucion")
    WHERE "estado" = 'en_prestamo';
  `);

  await context.sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_historial_solicitud_fecha
    ON "HISTORIALSOLICITUD" ("solicitudId", "fechaHora");
  `);

  await context.sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_equipos_estado
    ON "EQUIPOS" ("estado");
  `);
};

export const down: Migration = async ({ context }) => {
  await context.sequelize.query(`
    DROP INDEX IF EXISTS idx_equipos_estado;
  `);

  await context.sequelize.query(`
    DROP INDEX IF EXISTS idx_historial_solicitud_fecha;
  `);

  await context.sequelize.query(`
    DROP INDEX IF EXISTS idx_solicitudes_prestamo_vencimiento;
  `);

  await context.sequelize.query(`
    DROP INDEX IF EXISTS idx_solicitudes_usuario_fecha_retiro;
  `);

  await context.sequelize.query(`
    DROP INDEX IF EXISTS idx_solicitudes_estado_fecha_retiro;
  `);

  await context.sequelize.query(`
    DROP INDEX IF EXISTS idx_solicitudes_reserva_equipo_retiro;
  `);

  await context.sequelize.query(`
    ALTER TABLE "SOLICITUDES"
    DROP CONSTRAINT IF EXISTS chk_solicitudes_fechas_validas;
  `);
};