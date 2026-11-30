import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

const redisMocks = vi.hoisted(() => {
  type RedisOptions = {
    host: string;
    port: number;
    retryStrategy: (times: number) => number | null;
    [key: string]: unknown;
  };

  let options: RedisOptions | undefined;
  let errorHandler: ((error: Error) => void) | undefined;

  const redisInstance = {
    on: vi.fn(
      (
        event: string,
        handler: (error: Error) => void,
      ) => {
        if (event === "error") {
          errorHandler = handler;
        }

        return redisInstance;
      },
    ),
  };

  const RedisMock = vi.fn(function RedisMockConstructor(
    receivedOptions: RedisOptions,
  ) {
    options = receivedOptions;
    return redisInstance;
  });

  return {
    RedisMock,
    getOptions: () => options,
    emitError: (error: Error) => errorHandler?.(error),
    redisInstance,
  };
});

const loggerMocks = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
}));

vi.mock("ioredis", () => ({
  Redis: redisMocks.RedisMock,
}));

vi.mock("../src/config/logger.js", () => ({
  logger: loggerMocks,
}));

import { redisClient } from "../src/config/redisClient.js";

describe("configuración de resiliencia del cliente Redis", () => {
  it("aplica la política de reintentos configurada", () => {
    const options = redisMocks.getOptions();

    expect(options).toBeDefined();

    if (!options) {
      throw new Error("El cliente Redis no recibió opciones.");
    }

    expect(options.retryStrategy(1)).toBe(200);
    expect(options.retryStrategy(2)).toBe(400);
    expect(options.retryStrategy(3)).toBe(600);
    expect(options.retryStrategy(4)).toBeNull();

    expect(options.host).toBeDefined();
    expect(options.port).toBeGreaterThan(0);
    expect(redisClient).toBe(redisMocks.redisInstance);
  });

  it("registra el evento de error de Redis en el logger", () => {
    const error = new Error("Error de conexión simulado");

    redisMocks.emitError(error);

    expect(loggerMocks.warn).toHaveBeenCalledWith(
      { err: error },
      "Error de conexion con Redis (rate limiting / sesion)",
    );
  });
});