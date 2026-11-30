import type { Migration } from "../db/migrator.js";

export const up: Migration = async ({ context }) => {
  await context.sequelize.query(`
    ALTER TYPE "enum_SOLICITUDES_estado"
    ADD VALUE IF NOT EXISTS 'en_prestamo'
  `);

  await context.sequelize.query(`
    UPDATE "SOLICITUDES"
    SET "estado" = 'en_prestamo'
    WHERE "estado" = 'aprobada'
  `);
};

export const down: Migration = async ({ context }) => {
  await context.sequelize.query(`
    UPDATE "SOLICITUDES"
    SET "estado" = 'aprobada'
    WHERE "estado" = 'en_prestamo'
  `);

  await context.sequelize.query(`
    ALTER TABLE "SOLICITUDES"
    ALTER COLUMN "estado" DROP DEFAULT
  `);

  await context.sequelize.query(`
    CREATE TYPE "enum_SOLICITUDES_estado_sin_prestamo" AS ENUM (
      'pendiente',
      'aprobada',
      'rechazada',
      'cancelada',
      'devuelta'
    )
  `);

  await context.sequelize.query(`
    ALTER TABLE "SOLICITUDES"
    ALTER COLUMN "estado"
    TYPE "enum_SOLICITUDES_estado_sin_prestamo"
    USING "estado"::text::"enum_SOLICITUDES_estado_sin_prestamo"
  `);

  await context.sequelize.query(`
    DROP TYPE "enum_SOLICITUDES_estado"
  `);

  await context.sequelize.query(`
    ALTER TYPE "enum_SOLICITUDES_estado_sin_prestamo"
    RENAME TO "enum_SOLICITUDES_estado"
  `);

  await context.sequelize.query(`
    ALTER TABLE "SOLICITUDES"
    ALTER COLUMN "estado"
    SET DEFAULT 'pendiente'
  `);
};