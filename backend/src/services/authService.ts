import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { UsuarioRepository } from "../repositories/UsuarioRepository.js";
import { RolUsuario, Usuario } from '../models/Usuario.js';
import { ValidationError } from '../errors/ValidationError.js';
import { UnauthorizedError } from '../errors/UnauthorizedError.js';
import { enqueueWelcomeEmail, enqueueConfirmationEmail, enqueuePasswordResetEmail } from '../queues/notificationsQueue.js';
import { ForbiddenError } from '../errors/ForbiddenError.js';
import { NotFoundError } from '../errors/NotFoundError.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';
import { sequelize } from '../config/dataBase.js';

// 1. CREAMOS LA INSTANCIA (Soluciona el error "usuarioRepository is not defined")
const usuarioRepository = new UsuarioRepository();

// 2. LE ASIGNAMOS UN VALOR POR DEFECTO PARA LOS TESTS (Evita errores de firma de token)
const JWT_SECRET = env.jwtSecret; 
const CONFIRMATION_TOKEN_EXPIRY= '24h';
const RESET_TOKEN_EXPIRY= '30m';

interface RegistrarInput{
  nombre: string;
  email: string;
  password: string;
  rol?: RolUsuario;
}

interface JwtPayloadData{
  id: number;
  nombre: string;
  rol: RolUsuario;
  jti: string,
  sessionVersion: number;
}

interface EmailConfirmationTokenPayload {
  id: number;
  type: "email-confirmation";
}

interface PasswordResetTokenPayload {
  id: number;
  type: "password-reset";
  sessionVersion?: number;
}



type EmailTokenPayload =
  | EmailConfirmationTokenPayload
  | PasswordResetTokenPayload


function aUsuarioSeguro(usuario: Usuario) {
  const datos = usuario.get({ plain: true });

  return {
    id: datos.id,
    nombre: datos.nombre,
    email: datos.email,
    rol: datos.rol,
    activo: datos.activo,
    emailVerificado: datos.emailVerificado,
  };
}

function enlaceRecuperacionInvalido(): ValidationError {
  return new ValidationError(
    "El enlace de recuperación es inválido o expiró.",
  );
}

class AuthService {
  async registrar(datosRegistro: RegistrarInput) {
    // 1. Validar unicidad del correo electrónico
    const existeUsuario = await usuarioRepository.findByEmail(datosRegistro.email);
    if (existeUsuario) {
      throw new ValidationError('El correo electrónico ya se encuentra registrado.');
    }

    // 2. Aplicar función Hash a la contraseña plana
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(datosRegistro.password, salt);

    // 3. Persistir entidad con el passwordHash mapeado
    const nuevoUsuario = await usuarioRepository.create({
      nombre: datosRegistro.nombre,
      email: datosRegistro.email,
      passwordHash: hash,
      rol: datosRegistro.rol || 'usuario', // 'usuario' por defecto si viene vacío
      activo: true,
      emailVerificado: false
    });

    const confirmationToken = jwt.sign(
      { id: nuevoUsuario.id, type: 'email-confirmation' } satisfies EmailConfirmationTokenPayload,
      env.jwtEmailSecret,
      { expiresIn: CONFIRMATION_TOKEN_EXPIRY},
    )

    try {
      await enqueueConfirmationEmail({
        to: nuevoUsuario.email,
        nombre: nuevoUsuario.nombre,
        token: confirmationToken,
      })
    } catch (error) {
      logger.error({ err: error}, 'No se pudo encolar el mail de confirmacion de cuenta')
    }

    
    return aUsuarioSeguro(nuevoUsuario);
  }

  async login(email: string, password: string) {
    // 1. Buscar usuario activo por email
    const usuario = await usuarioRepository.findByEmail(email);
    if (!usuario) {
      throw new UnauthorizedError('Credenciales inválidas.'); // Mensaje genérico por seguridad
    }

    // 2. Validar firma Hash de la contraseña ingresada
    const esClaveValida = await bcrypt.compare(password, usuario.passwordHash);
    if (!esClaveValida) {
      throw new UnauthorizedError('Credenciales inválidas.');
    }

    if (!usuario.emailVerificado) {
      throw new ForbiddenError('Debes confirmar tu cuenta antes de iniciar seccion. Revisa tu correo electronico.')
    }

    // 3. Generar Payload del JWT (Guardamos datos no sensibles para el contexto)
    const payload: JwtPayloadData = {
      id: usuario.id,
      nombre: usuario.nombre,
      rol: usuario.rol, 
      jti: randomUUID(),
      sessionVersion: usuario.sessionVersion,
    };

    // 4. Firmar Token digital con expiración (ej: 2 horas)
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });

    return {
      usuario: aUsuarioSeguro(usuario),
      token
    };
  }

  async confirmarCuenta(token: string): Promise<{mensaje: string}> {
    let payload: EmailTokenPayload
    try {
      payload = jwt.verify(token, env.jwtEmailSecret) as EmailTokenPayload
    } catch (error) {
      throw new ValidationError('El enlace de confirmacion es invalido o expiro.')
    }

    if (payload.type !== 'email-confirmation') {
      throw new ValidationError('El enlace de confirmacion es invalido.')
    }

    const usuario = await usuarioRepository.findById(payload.id);
    if (!usuario){
      throw new NotFoundError('El usuario asociado a este enlace ya no existe.')
    }

    if (!usuario.emailVerificado){
      await usuarioRepository.updateInstance(usuario, {emailVerificado: true})

      try {
        await enqueueWelcomeEmail({
          to: usuario.email,
          nombre: usuario.nombre
        })
      } catch (error) {
        logger.error({err: error}, 'No se pudo encolar el mail de bienvenida')
      }
    }

    return { mensaje: 'Cuenta confirmada exitosamente. Ya podes iniciar sesion.'}
  }

  async solicitarRecuperacion(email: string): Promise<void>{
    const usuario = await usuarioRepository.findByEmail(email)
    if (!usuario){
      return // no filtramos si el mail existe o no. el controller responde siempre el mismo mensaje
    }

    const resetToken = jwt.sign(
      { id: usuario.id, type: 'password-reset', sessionVersion: usuario.sessionVersion } satisfies PasswordResetTokenPayload,
      env.jwtEmailSecret,
      { expiresIn: RESET_TOKEN_EXPIRY}
    )

    try {
      await enqueuePasswordResetEmail({
        to: usuario.email,
        nombre: usuario.nombre,
        token: resetToken,
      })
    } catch (error) {
      logger.error({err: error}, 'No se pudo encolar el mail de recuperacion de contraseña')
    }
  }

  async restablecerContrasena(token: string, nuevaContrasena: string): Promise<void>{
    let payload: PasswordResetTokenPayload;
    try {
      payload = jwt.verify(token, env.jwtEmailSecret) as PasswordResetTokenPayload
    } catch (error) {
      throw enlaceRecuperacionInvalido()
    }

    if (payload.type !== 'password-reset' || !Number.isSafeInteger(payload.id) || payload.id <= 0){
      throw enlaceRecuperacionInvalido()
    }

    // Los tokens anteriores a este cambio no llevaban sessionVersion.
    // Se consideran versión 0 para permitir su uso una sola vez.
    const versionDelToken = payload.sessionVersion ?? 0;

    if (
      !Number.isSafeInteger(versionDelToken) ||
      versionDelToken < 0
    ) {
      throw enlaceRecuperacionInvalido();
    }

    const usuario = await usuarioRepository.findById(payload.id)
    if (!usuario || usuario.sessionVersion !== versionDelToken){
      throw enlaceRecuperacionInvalido()
    }

    const salt = await bcrypt.genSalt(10)
    const hash = await bcrypt.hash(nuevaContrasena, salt)

    await sequelize.transaction(async (transaction) => {
      const usuarioBloqueado = await Usuario.findByPk(payload.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      // Revalidamos dentro del bloqueo para impedir dos usos simultáneos
      // del mismo enlace.
      if (!usuarioBloqueado || usuarioBloqueado.sessionVersion !== versionDelToken) {
        throw enlaceRecuperacionInvalido()
      }

      await usuarioBloqueado.update(
        {
          passwordHash: hash,
          sessionVersion: usuarioBloqueado.sessionVersion + 1,
        },
        { transaction },
      );
    });
  }

  async obtenerUsuarioActual(id: number){
    const usuario = await usuarioRepository.findById(id)
    if (!usuario){
      throw new NotFoundError('El usuario ya no existe')
    }

    return aUsuarioSeguro(usuario)
  }
}

export const authService = new AuthService();