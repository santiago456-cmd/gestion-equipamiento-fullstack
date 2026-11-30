import { Worker } from "bullmq";
import { pathToFileURL } from "node:url";

import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { UsuarioRepository } from "../repositories/UsuarioRepository.js";
import {
  generarReporteHistorialUsuario,
  generarReporteResumenAdmin,
} from "../services/ReportService.js";
import { sendReportEmail } from "../services/EmailService.js";
import { reportsQueue, type ReportJobData } from "../queues/reportsQueue.js";
import { setupAssociations } from "../models/associations.js";
import {
  createReportsProcessor,
  type ReportsProcessorDependencies,
} from "./reportsProcessor.js";

export function createReportsWorker(): Worker<ReportJobData> {
  setupAssociations();

  const usuarioRepo = new UsuarioRepository();

  const dependencies: ReportsProcessorDependencies = {
    findActiveVerifiedUsers: () =>
      usuarioRepo.findAll({
        where: {
          activo: true,
          emailVerificado: true,
        },
      }),

    findActiveAdmins: () =>
      usuarioRepo.findAll({
        where: {
          rol: "admin",
          activo: true,
        },
      }),

    findUserById: (id) => usuarioRepo.findById(id),

    addJob: (name, data) => reportsQueue.add(name, data),

    generateHistoryReport: (usuarioId, desde, hasta) =>
      generarReporteHistorialUsuario(usuarioId, desde, hasta),

    generateAdminReport: () => generarReporteResumenAdmin(),

    sendReportEmail: (
      to,
      nombre,
      asunto,
      cuerpoHtml,
      pdfBuffer,
      nombreArchivo,
    ) =>
      sendReportEmail(
        to,
        nombre,
        asunto,
        cuerpoHtml,
        pdfBuffer,
        nombreArchivo,
      ),

    now: () => new Date(),
  };

  const worker = new Worker<ReportJobData>(
    "reports",
    createReportsProcessor(dependencies),
    {
      connection: {
        host: env.redis.host,
        port: env.redis.port,
      },
    },
  );

  worker.on("completed", (job) => {
    logger.info(
      { jobId: job.id },
      "Job de reportes completado",
    );
  });

  worker.on("failed", (job, err) => {
    logger.error(
      { jobId: job?.id, err },
      "Falló el job de reportes",
    );
  });

  logger.info("Worker de reportes iniciado, esperando trabajos...");

  return worker;
}

const invokedPath = process.argv[1];

if (
  invokedPath &&
  pathToFileURL(invokedPath).href === import.meta.url
) {
  createReportsWorker();
}