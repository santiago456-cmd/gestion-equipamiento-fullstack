import express from "express";
import request from "supertest";
import { MemoryStore } from "express-rate-limit";
import { describe, expect, it } from "vitest";

import { errorMiddleware } from "../src/middlewares/errorMiddleware.js";
import { buildLimiter } from "../src/middlewares/rateLimiter.js";

function crearAppConLimite(
  max: number,
  isTestEnv: boolean,
): express.Express {
  const app = express();

  const limiter = buildLimiter(
    {
      windowMs: 60_000,
      max,
      keyPrefix: "rate-limiter-test",
    },
    isTestEnv
      ? { isTestEnv: true }
      : {
          isTestEnv: false,
          store: new MemoryStore(),
        },
  );

  app.get("/limited", limiter, (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(errorMiddleware);

  return app;
}

describe("rateLimiter", () => {
  it("permite solicitudes hasta el máximo y rechaza las siguientes con 429", async () => {
    const app = crearAppConLimite(2, false);

    const primera = await request(app).get("/limited");
    const segunda = await request(app).get("/limited");
    const tercera = await request(app).get("/limited");

    expect(primera.status).toBe(200);
    expect(segunda.status).toBe(200);
    expect(tercera.status).toBe(429);
    expect(tercera.body.ok).toBe(false);
  });

  it("omite el límite cuando se configura el entorno de tests", async () => {
    const app = crearAppConLimite(1, true);

    const primera = await request(app).get("/limited");
    const segunda = await request(app).get("/limited");
    const tercera = await request(app).get("/limited");

    expect(primera.status).toBe(200);
    expect(segunda.status).toBe(200);
    expect(tercera.status).toBe(200);
  });
});