import { DataTypes } from "sequelize";
import type { Migration } from "../db/migrator.js";

export const up: Migration = async ({ context: queryInterface }) => {
  await queryInterface.addColumn("USUARIOS", "sessionVersion", {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  });
};

export const down: Migration = async ({ context: queryInterface }) => {
  await queryInterface.removeColumn("USUARIOS", "sessionVersion");
};