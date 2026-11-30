import jwt from 'jsonwebtoken';
import {Request, Response, NextFunction} from 'express'
import type { AuthUser } from '../types/express/index.js';
import { env } from '../config/env.js';
import { AUTH_COOKIE_NAME } from '../config/cookieConfig.js';
import { isTokenBlacklisted } from '../config/redisClient.js';
import { UsuarioRepository } from '../repositories/UsuarioRepository.js';
import { AppError } from '../errors/AppError.js';
import { logger } from '../config/logger.js';

const usuarioRepository = new UsuarioRepository();
const JWT_SECRET = env.jwtSecret;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET no esta definido en las variables de entorno")
}

function responderSesionInvalida(res: Response): void {
  res.status(401).json({
    ok: false,
    error: "La sesión no es válida. Inicia sesión nuevamente.",
  });
}

export const authMiddleware = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  // cookie httonly
  const tokenFromCookie = req.cookies?.[AUTH_COOKIE_NAME]
  // 1. Capturar la cabecera de Autorización
  const authHeader = req.headers['authorization'];
  // El header viaja con el formato: "Bearer <token>"
  const tokenFromHeader = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : undefined;

  const token = tokenFromCookie || tokenFromHeader

  if (!token) {
    res.status(401).json({
      ok: false,
      error: 'Acceso denegado. No se proveyó un token de autenticación.'
    });
    return
  }

  let decoded: AuthUser;

  try {
    const verified = jwt.verify(token, JWT_SECRET);

    if (typeof verified !== "object" || verified === null) {
      responderSesionInvalida(res);
      return;
    }

    const payload = verified as AuthUser;

    if (
      !Number.isSafeInteger(payload.id) ||
      !Number.isSafeInteger(payload.sessionVersion) ||
      payload.sessionVersion < 0 ||
      typeof payload.jti !== "string" ||
      payload.jti.length === 0
    ) {
      responderSesionInvalida(res);
      return;
    }

    // 2. Verificar autenticidad y vigencia del token
    decoded = payload
    
  } catch (error) {
    res.status(401).json({
      ok: false,
      error: 'Token inválido o expirado.'
    });
    return
  }

  
  try {
    const usuario = await usuarioRepository.findById(decoded.id);

    if (
      !usuario ||
      !usuario.activo ||
      usuario.sessionVersion !== decoded.sessionVersion
    ) {
      responderSesionInvalida(res);
      return;
    }

    if (await isTokenBlacklisted(decoded.jti!)) {
      res.status(401).json({
        ok: false,
        error: "La sesión fue cerrada. Inicia sesión nuevamente.",
      });
      return;
    }

    // Usa el rol actual de la base, no uno potencialmente viejo del JWT.
    decoded.rol = usuario.rol;
    req.user = decoded;
    next();
  } catch (error) {
    if (error instanceof AppError) {
      next(error);
      return;
    }

    logger.error(
      { err: error },
      "No se pudo comprobar el estado actual de la sesión",
    );

    next(
      new AppError(
        "El servicio de autenticación no está disponible temporalmente.",
        503,
      ),
    );
  }
};