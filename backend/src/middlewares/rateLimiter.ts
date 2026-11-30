import rateLimit, { type Store } from "express-rate-limit";
import RedisStore from "rate-limit-redis";

import { redisClient } from "../config/redisClient.js";
import { env } from "../config/env.js";
import { TooManyRequestError } from "../errors/TooManyRequestError.js";

interface LimiterOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
}

interface LimiterDependencies {
  isTestEnv?: boolean;
  store?: Store;
}

export function buildLimiter(
  options: LimiterOptions,
  dependencies: LimiterDependencies = {},
) {
  const isTestEnv =
    dependencies.isTestEnv ?? env.nodeEnv === "test";

  const store = isTestEnv
    ? undefined
    : dependencies.store ??
      new RedisStore({
        sendCommand: (command: string, ...args: string[]) =>
          redisClient.call(command, ...args) as Promise<any>,
        prefix: `rl:${options.keyPrefix}:`,
      });

  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTestEnv,
    store,
    handler: (_req, _res, next) => {
      next(new TooManyRequestError());
    },
  });
}

// Límite estricto para endpoints sensibles de autenticación.
export const authLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.rateLimit.authMax,
  keyPrefix: "auth",
});

// Límite general para toda la API.
export const apiLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.rateLimit.apiMax,
  keyPrefix: "api",
});