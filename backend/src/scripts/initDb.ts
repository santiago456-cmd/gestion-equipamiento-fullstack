
import { sequelize } from "../config/dataBase.js";
import { setupAssociations } from "../models/associations.js";

import { seedUsuarios } from "./seeders/usuarioSeeder.js";
import { seedEquipos } from "./seeders/equipoSeeder.js";
import { seedSolicitudes } from "./seeders/solicitudSeeder.js";

async function main(): Promise<void> {
  try {
    // Fallar de forma segura si NODE_ENV falta, es test o es producción.
    if (process.env.NODE_ENV !== "development") {
      throw new Error(
        "init-db solo se permite con NODE_ENV=development. En otros entornos, usar migraciones.",
      );
    }

    const args = process.argv.slice(2);
    const unknownArgs = args.filter((arg) => arg !== "--force");

    if (unknownArgs.length > 0) {
      throw new Error(
        `Argumentos no reconocidos: ${unknownArgs.join(", ")}. Uso: init-db [--force]`,
      );
    }

    const force = args.includes("--force");

    setupAssociations();

    console.log('🔌 Verificando conexión con la base de datos...');
    
    await sequelize.authenticate();
    console.log('✔ Conexión establecida exitosamente.');
    
    console.log(`🧱 Sincronizando tablas en la base de datos. force=${force}`);
    await sequelize.sync({ force });
    
    console.log('🌱 Iniciando la siembra de datos semilla...');
    
    await seedUsuarios();    
    await seedEquipos();     
    await seedSolicitudes(); 

    console.log('🟢 Base de datos e integridad relacional inicializadas correctamente.');
  } catch (error) {
    console.error('❌ Error crítico al inicializar la base de datos:', error);
    process.exitCode = 1;
  } finally {
    console.log('🔌 Cerrando conexiones de base de datos...');
    
    try {
      await sequelize.close();
    } catch (error) {
      console.error("❌ No se pudo cerrar la conexión de base de datos:", error);
      process.exitCode = 1;
    }
  }
}

void main().catch((error: unknown) => {
  console.error("❌ Fallo no controlado en init-db:", error);
  process.exitCode = 1;
});