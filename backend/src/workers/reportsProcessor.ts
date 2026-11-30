import type { Job } from "bullmq";

import { logger } from "../config/logger.js";
import { requestContext } from "../middlewares/requestContext.js";
import type { ReportJobData } from "../queues/reportsQueue.js";

export interface ReportUser {
  id: number;
  email: string;
  nombre: string;
}

export interface ReportsProcessorDependencies {
  findActiveVerifiedUsers(): Promise<ReportUser[]>;
  findActiveAdmins(): Promise<ReportUser[]>;
  findUserById(id: number): Promise<ReportUser | null>;
  addJob(name: string, data: ReportJobData): Promise<unknown>;
  generateHistoryReport(
    usuarioId: number,
    desde: string,
    hasta: string,
  ): Promise<Buffer>;
  generateAdminReport(): Promise<Buffer>;
  sendReportEmail(
    to: string,
    nombre: string,
    asunto: string,
    cuerpoHtml: string,
    pdfBuffer: Buffer,
    nombreArchivo: string,
  ): Promise<void>;
  now(): Date;
}

export type ReportsProcessorJob = Pick<
  Job<ReportJobData>,
  "id" | "name" | "data"
>;

function formatearFechaLocal(fecha: Date): string {
  const año = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");

  return `${año}-${mes}-${dia}`;
}

function rangoMesAnterior(fechaReferencia: Date): {
  desde: string;
  hasta: string;
} {
  const primerDiaMesActual = new Date(
    fechaReferencia.getFullYear(),
    fechaReferencia.getMonth(),
    1,
  );
  const ultimoDiaMesAnterior = new Date(
    primerDiaMesActual.getTime() - 1,
  );
  const primerDiaMesAnterior = new Date(
    ultimoDiaMesAnterior.getFullYear(),
    ultimoDiaMesAnterior.getMonth(),
    1,
  );

  return {
    desde: formatearFechaLocal(primerDiaMesAnterior),
    hasta: formatearFechaLocal(ultimoDiaMesAnterior),
  };
}

export function createReportsProcessor(
  dependencies: ReportsProcessorDependencies,
): (job: ReportsProcessorJob) => Promise<void> {
  return async (job: ReportsProcessorJob): Promise<void> => {
    await requestContext.run(
      { requestId: `job-${job.id}` },
      async () => {
        logger.info(
          { jobType: job.data.type, jobId: job.id },
          "Procesando job de reportes",
        );

        switch (job.data.type) {
          case "scheduler-monthly-reports": {
            const { desde, hasta } = rangoMesAnterior(
              dependencies.now(),
            );

            const usuarios =
              await dependencies.findActiveVerifiedUsers();

            for (const usuario of usuarios) {
              await dependencies.addJob("user-history-report", {
                type: "user-history-report",
                usuarioId: usuario.id,
                desde,
                hasta,
              });
            }

            const admins = await dependencies.findActiveAdmins();

            for (const admin of admins) {
              await dependencies.addJob("dashboard-summary-report", {
                type: "dashboard-summary-report",
                adminEmail: admin.email,
                adminNombre: admin.nombre,
              });
            }

            logger.info(
              {
                usuarios: usuarios.length,
                admins: admins.length,
              },
              "Reportes mensuales encolados",
            );
            break;
          }

          case "user-history-report": {
            const usuario = await dependencies.findUserById(
              job.data.usuarioId,
            );

            if (!usuario) {
              return;
            }

            const pdf = await dependencies.generateHistoryReport(
              job.data.usuarioId,
              job.data.desde,
              job.data.hasta,
            );

            await dependencies.sendReportEmail(
              usuario.email,
              usuario.nombre,
              "Tu historial mensual de solicitudes",
              "<p>Adjuntamos tu historial de solicitudes del último mes.</p>",
              pdf,
              `historial-${job.data.desde}.pdf`,
            );
            break;
          }

          case "dashboard-summary-report": {
            const pdf = await dependencies.generateAdminReport();
            const fechaActual = formatearFechaLocal(
              dependencies.now(),
            );

            await dependencies.sendReportEmail(
              job.data.adminEmail,
              job.data.adminNombre,
              "Resumen mensual del sistema",
              "<p>Adjuntamos el resumen general del sistema correspondiente a este mes.</p>",
              pdf,
              `resumen-admin-${fechaActual}.pdf`,
            );
            break;
          }

          default:
            logger.warn(
              { jobName: job.name },
              "Tipo de reporte desconocido",
            );
        }
      },
    );
  };
}