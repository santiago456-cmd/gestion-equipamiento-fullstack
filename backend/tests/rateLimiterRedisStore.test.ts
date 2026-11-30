import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { redisClient } from "../src/config/redisClient.js";
import { errorMiddleware } from "../src/middlewares/errorMiddleware.js";
import { buildLimiter } from "../src/middlewares/rateLimiter.js";

describe("rateLimiter con RedisStore", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("envía los comandos al cliente Redis y aplica el límite", async () => {
    let cantidadDeCargasDeScript = 0;
    let cantidadDeSolicitudes = 0;

    const redisCallSpy = vi
      .spyOn(redisClient, "call")
      .mockImplementation(
        async (command: string, ...args: (string | number | Buffer<ArrayBufferLike>)[]) => {
          if (command === "SCRIPT" && args[0] === "LOAD") {
            cantidadDeCargasDeScript += 1;
            return `sha-prueba-${cantidadDeCargasDeScript}`;
          }

          if (command === "EVALSHA") {
            cantidadDeSolicitudes += 1;
            return [cantidadDeSolicitudes, 60_000];
          }

          throw new Error(`Comando Redis inesperado: ${command}`);
        },
      );

    const app = express();

    const limiter = buildLimiter(
      {
        windowMs: 60_000,
        max: 1,
        keyPrefix: "redis-store-test",
      },
      {
        isTestEnv: false,
      },
    );

    app.get("/limited", limiter, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    app.use(errorMiddleware);

    try {
      const primera = await request(app).get("/limited");
      const segunda = await request(app).get("/limited");

      expect(primera.status).toBe(200);
      expect(primera.body.ok).toBe(true);

      expect(segunda.status).toBe(429);
      expect(segunda.body.ok).toBe(false);

      const comandos = redisCallSpy.mock.calls as unknown as Array<
        [string, ...string[]]
      >;

      expect(
        comandos.filter(
          ([command, subcommand]) =>
            command === "SCRIPT" && subcommand === "LOAD",
        ),
      ).toHaveLength(2);

      expect(
        comandos.some(([command]) => command === "EVALSHA"),
      ).toBe(true);

      expect(cantidadDeSolicitudes).toBe(2);
    } finally {
      redisCallSpy.mockRestore();
    }
  });
});