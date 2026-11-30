import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import type { z } from "zod";
import Button from "../ui/Button";
import FormField from "../ui/FormField";
import { rechazoSchema } from "../../schemas/solicitudSchemas";
import type { Solicitud } from "../../types/solicitud";
import styles from "./SolicitudAcciones.module.css";

type RechazoFormValues = z.infer<typeof rechazoSchema>;

interface SolicitudAccionesProps {
  id: string | number;
  solicitud: Solicitud;
  isAdmin: boolean;
  isEncargado: boolean;
  isOwner: boolean;
  onAprobar: () => void | Promise<void>;
  onRetirar: () => void | Promise<void>;
  onRechazar: () => void | Promise<void>;
  onCancelar: () => void | Promise<void>;
  onDevolver: () => void | Promise<void>;
}

export default function SolicitudAcciones({
  id,
  solicitud,
  isAdmin,
  isEncargado,
  isOwner,
  onAprobar,
  onRetirar,
  onRechazar,
  onCancelar,
  onDevolver,
}: SolicitudAccionesProps) {
  const navigate = useNavigate();
  const [showRejectModal, setShowRejectModal] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RechazoFormValues>({
    resolver: zodResolver(rechazoSchema),
    defaultValues: { rejectMotivo: "" },
  });

  const canEdit = isOwner && solicitud.estado === "pendiente";
  const canCancel =
    isOwner && ["pendiente", "aprobada"].includes(solicitud.estado);
  const canApprove =
    (isAdmin || isEncargado) && solicitud.estado === "pendiente";
  const canStartLoan =
    (isAdmin || isEncargado) && solicitud.estado === "aprobada";
  const canReject = isAdmin && solicitud.estado === "pendiente";
  const canReturn =
    solicitud.estado === "en_prestamo" && (isAdmin || isOwner);

  const showActionBar =
    canEdit || canCancel || canApprove || canStartLoan || canReject || canReturn;

  const submitReject = handleSubmit(async () => {
    await onRechazar();
    setShowRejectModal(false);
    reset();
  });

  if (!showActionBar) return null;

  const nota = isAdmin
    ? "Revisando solicitud como administrador."
    : isEncargado
      ? "Revisando solicitud como encargado."
      : "Acciones disponibles para tu solicitud.";

  return (
    <>
      <div className={styles.actionBar}>
        <p className={styles.actionBarNote}>{nota}</p>

        <div className={styles.actionBarButtons}>
          {canEdit && (
            <Button
              variant="secondary"
              icon="edit"
              onClick={() => navigate(`/solicitudes/${id}/editar`)}
            >
              Editar
            </Button>
          )}

          {canCancel && (
            <Button variant="danger" icon="block" onClick={onCancelar}>
              Cancelar Solicitud
            </Button>
          )}

          {canReturn && (
            <Button variant="neutral" icon="replay" onClick={onDevolver}>
              Registrar Devolución
            </Button>
          )}

          {canReject && (
            <Button
              variant="danger"
              icon="close"
              onClick={() => setShowRejectModal(true)}
            >
              Rechazar
            </Button>
          )}

          {canApprove && (
            <Button variant="primary" icon="check" onClick={onAprobar}>
              Aprobar
            </Button>
          )}

          {canStartLoan && (
            <Button variant="primary" icon="inventory" onClick={onRetirar}>
              Registrar Entrega
            </Button>
          )}
        </div>
      </div>

      {showRejectModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => setShowRejectModal(false)}
        >
          <div className={styles.modal} onClick={(event) => event.stopPropagation()}>
            <h2 className={styles.modalTitle}>Rechazar Solicitud</h2>

            <FormField
              label="Motivo del rechazo"
              type="textarea"
              rows={4}
              placeholder="Describe el motivo del rechazo..."
              error={errors.rejectMotivo?.message}
              required
              {...register("rejectMotivo")}
            />

            <div className={styles.modalActions}>
              <Button
                variant="secondary"
                onClick={() => setShowRejectModal(false)}
              >
                Cancelar
              </Button>

              <Button
                variant="danger"
                onClick={submitReject}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Procesando..." : "Confirmar Rechazo"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}