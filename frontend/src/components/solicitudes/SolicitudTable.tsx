import { useNavigate } from "react-router-dom";
import StatusBadge, { type SolicitudStatus } from "../ui/StatusBadge";
import Avatar from "../ui/Avatar";
import Pagination from "../ui/Pagination";
import type { Solicitud } from "../../types/solicitud";
import styles from "./SolicitudTable.module.css";

function formatFecha(value?: string): string {
  if (!value) return "—";

  // DATEONLY llega como YYYY-MM-DD. Crear la fecha en hora local evita
  // que la conversión UTC la muestre como el día anterior en algunas zonas.
  const fecha = new Date(`${value}T12:00:00`);

  if (Number.isNaN(fecha.getTime())) return value;

  return fecha.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function obtenerFechaLocalISO(): string {
  const hoy = new Date();
  const año = hoy.getFullYear();
  const mes = String(hoy.getMonth() + 1).padStart(2, "0");
  const dia = String(hoy.getDate()).padStart(2, "0");

  return `${año}-${mes}-${dia}`;
}

function getEstadoVisual(row: Solicitud): SolicitudStatus {
  if (
    row.estado === "en_prestamo" &&
    row.fechaDevolucion &&
    row.fechaDevolucion < obtenerFechaLocalISO()
  ) {
    return "vencido";
  }

  return row.estado;
}

interface SolicitudTableProps {
  /** Solicitudes de la página actual. */
  rows: Solicitud[];
  isLoading: boolean;
  error?: string | null;
  currentPage: number;
  totalPages: number;
  totalResults: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

/**
 * Tabla paginada de solicitudes con estados de carga, error y lista vacía.
 */
export default function SolicitudTable({
  rows,
  isLoading,
  error,
  currentPage,
  totalPages,
  totalResults,
  pageSize,
  onPageChange,
}: SolicitudTableProps) {
  const navigate = useNavigate();

  return (
    <div className={styles.tableCard}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead className={styles.tableHead}>
            <tr>
              <th className={styles.th}>ID Solicitud</th>
              <th className={styles.th}>Equipo</th>
              <th className={styles.th}>Usuario</th>
              <th className={styles.th}>Fecha Retiro</th>
              <th className={styles.th}>Fecha Devolución</th>
              <th className={`${styles.th} ${styles.thCenter}`}>Estado</th>
              <th className={`${styles.th} ${styles.thRight}`}>Acciones</th>
            </tr>
          </thead>

          <tbody>
            {isLoading && (
              <tr>
                <td className={styles.td} colSpan={7}>
                  Cargando solicitudes...
                </td>
              </tr>
            )}

            {!isLoading && error && (
              <tr>
                <td
                  className={styles.td}
                  colSpan={7}
                  style={{ color: "var(--color-error)" }}
                >
                  {error}
                </td>
              </tr>
            )}

            {!isLoading && !error && rows.length === 0 && (
              <tr>
                <td className={styles.td} colSpan={7}>
                  No se encontraron solicitudes para los filtros aplicados.
                </td>
              </tr>
            )}

            {!isLoading &&
              !error &&
              rows.map((row) => (
                <tr key={row.id} className={styles.tr}>
                  <td className={`${styles.td} ${styles.tdId}`}>
                    #{row.id}
                  </td>

                  <td className={styles.td}>
                    {row.equipo?.nombre ?? "—"}
                  </td>

                  <td className={styles.td}>
                    <div className={styles.userCell}>
                      <Avatar
                        name={row.solicitante?.nombre ?? ""}
                        size="sm"
                      />
                      {row.solicitante?.nombre ?? "—"}
                    </div>
                  </td>

                  <td className={`${styles.td} ${styles.tdMuted}`}>
                    {formatFecha(row.fechaRetiro)}
                  </td>

                  <td className={`${styles.td} ${styles.tdMuted}`}>
                    {formatFecha(row.fechaDevolucion)}
                  </td>

                  <td className={`${styles.td} ${styles.tdCenter}`}>
                    <StatusBadge
                      status={getEstadoVisual(row)}
                      variant="table"
                      showIcon={false}
                    />
                  </td>

                  <td className={`${styles.td} ${styles.tdRight}`}>
                    <button
                      className={styles.actionLink}
                      onClick={() =>
                        navigate(`/solicitudes/${row.id}`)
                      }
                    >
                      Ver
                      <span
                        className="material-symbols-outlined"
                        style={{ fontSize: 16 }}
                      >
                        arrow_forward
                      </span>
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {!isLoading && !error && totalResults > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalResults={totalResults}
          pageSize={pageSize}
          onPageChange={onPageChange}
        />
      )}
    </div>
  );
}