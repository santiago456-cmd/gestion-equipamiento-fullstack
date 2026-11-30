import { afterAll, beforeAll } from "vitest";
import { env } from "../src/config/env.js";
import { sequelize } from "../src/config/dataBase.js";
import { setupAssociations } from "../src/models/associations.js";
import { migrator } from "../src/db/migrator.js"

const ALLOWED_TEST_HOSTS = new Set(["localhost", "127.0.0.1", "db-test"]);

beforeAll(async () => {
  if (env.nodeEnv !== "test") {
    throw new Error(
      "Se cancelaron las pruebas: NODE_ENV debe ser exactamente 'test'.",
    );
  }

  if (
    env.db.name !== "test_db" ||
    !ALLOWED_TEST_HOSTS.has(env.db.host)
  ) {
    throw new Error(
      "Se cancelaron las pruebas: la suite solo puede usar test_db en un host de pruebas permitido.",
    );
  }

  setupAssociations();

  await sequelize.authenticate();
  await migrator.down({ to: 0 });
  await migrator.up();
});

afterAll(async () => {
  await sequelize.close();
});