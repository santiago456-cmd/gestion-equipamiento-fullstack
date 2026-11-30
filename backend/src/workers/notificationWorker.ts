import { Worker, type Job } from "bullmq";
import { pathToFileURL } from "node:url";

import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { requestContext } from "../middlewares/requestContext.js";
import {
  sendWelcomeEmail,
  sendConfirmationEmail,
  sendPasswordResetEmail,
  sendEmailChangeConfirmation,
} from "../services/EmailService.js";
import type { NotificationJobData } from "../queues/notificationsQueue.js";
import { setupAssociations } from "../models/associations.js";

export async function processNotificationJob(
  job: Job<NotificationJobData>,
): Promise<void> {
  const requestId = job.data.requestId ?? `job-${job.id}`;

  await requestContext.run({ requestId }, async () => {
    logger.info(
      { jobType: job.data.type, jobId: job.id },
      "Procesando notificacion",
    );

    switch (job.data.type) {
      case "welcome-email":
        await sendWelcomeEmail(job.data.to, job.data.nombre);
        break;

      case "confirmation-email":
        await sendConfirmationEmail(
          job.data.to,
          job.data.nombre,
          job.data.token,
        );
        break;

      case "password-reset-email":
        await sendPasswordResetEmail(
          job.data.to,
          job.data.nombre,
          job.data.token,
        );
        break;

      case "email-change-confirmation":
        await sendEmailChangeConfirmation(
          job.data.to,
          job.data.nombre,
          job.data.token,
        );
        break;

      default:
        logger.warn(
          { jobName: job.name },
          "Tipo de notificacion desconocido",
        );
    }
  });
}

export function createNotificationWorker(): Worker<NotificationJobData> {
  setupAssociations();

  const worker = new Worker<NotificationJobData>(
    "notifications",
    processNotificationJob,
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
      "Notificacion procesada exitosamente",
    );
  });

  worker.on("failed", (job, err) => {
    logger.error(
      { jobId: job?.id, err },
      "Fallo el procesamiento de la notificacion",
    );
  });

  logger.info("Worker de notificaciones iniciado, esperando trabajos...");

  return worker;
}

const invokedPath = process.argv[1];

if (
  invokedPath &&
  pathToFileURL(invokedPath).href === import.meta.url
) {
  createNotificationWorker();
}