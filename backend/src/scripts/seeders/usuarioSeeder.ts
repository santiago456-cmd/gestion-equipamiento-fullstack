import bcrypt from 'bcryptjs';
import type { CreationAttributes } from "sequelize";
import { Usuario } from '../../models/Usuario.js';

export const seedUsuarios = async (): Promise<void> => {

  const passwordComun = await bcrypt.hash("usuario123", 10);
  const passwordAdmin = await bcrypt.hash("admin123", 10);

  const usuarios = [
    {
      nombre: "Carla Ruiz",
      email: "carla@dds.com",
      passwordHash: passwordComun,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    },
    {
      nombre: "Lucas Gómez",
      email: "lucas@dds.com",
      passwordHash: passwordComun,
      rol: "usuario",
      activo: true,
      emailVerificado: true,
    },
    {
      nombre: "Admin General",
      email: "admin@dds.com",
      passwordHash: passwordAdmin,
      rol: "admin",
      activo: true,
      emailVerificado: true,
    },
  ] satisfies CreationAttributes<Usuario>[];

  let creados = 0;
  let existentes = 0;

  for (const usuario of usuarios) {
    const [, created] = await Usuario.findOrCreate({
      where: { email: usuario.email },
      defaults: usuario,
    });

    if (created) {
      creados++;
    } else {
      existentes++;
    }
  }

  console.log(
    `🌱 Usuarios: ${creados} creados, ${existentes} ya existentes.`,
  );
};