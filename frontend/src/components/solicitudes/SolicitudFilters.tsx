import type { FormEvent } from "react";
import FormField from "../ui/FormField";
import Button from "../ui/Button";
import styles from "./SolicitudFilters.module.css";

export interface SolicitudFiltersState {
  estado: string;
  equipoId: string;
  categoria: string;
  desde: string;
  hasta: string;
}

const ESTADOS: { value: string; label: string }[] = [
  { value: "", label: "Todos los estados" },
  { value: "pendiente", label: "Pendiente" },
  { value: "aprobada", label: "Aprobada" },
  { value: "en_prestamo", label: "En préstamo" },
  { value: "rechazada", label: "Rechazada" },
  { value: "cancelada", label: "Cancelada" },
  { value: "devuelta", label: "Devuelta" },
];

interface SolicitudFiltersProps {
  filters: SolicitudFiltersState;
  onChange: (key: keyof SolicitudFiltersState, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export default function SolicitudFilters({
  filters,
  onChange,
  onSubmit,
}: SolicitudFiltersProps) {
  const handleChange =
    (key: keyof SolicitudFiltersState) =>
    (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => {
      onChange(key, event.target.value);
    };

  return (
    <form className={styles.filterCard} onSubmit={onSubmit}>
      <div className={styles.filterGrid}>
        <div className={styles.filterCol2}>
          <FormField
            id="estado"
            label="Estado"
            type="select"
            value={filters.estado}
            onChange={handleChange("estado")}
          >
            {ESTADOS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FormField>
        </div>

        <div className={styles.filterCol2}>
          <FormField
            id="equipoId"
            label="ID Equipo"
            placeholder="Ej. 4"
            value={filters.equipoId}
            onChange={handleChange("equipoId")}
          />
        </div>

        <div className={styles.filterCol2}>
          <FormField
            id="categoria"
            label="Categoría"
            placeholder="Ej. Laptops"
            value={filters.categoria}
            onChange={handleChange("categoria")}
          />
        </div>

        <div className={styles.filterDateRange}>
          <FormField
            id="desde"
            label="Desde"
            type="date"
            value={filters.desde}
            onChange={handleChange("desde")}
          />
          <FormField
            id="hasta"
            label="Hasta"
            type="date"
            value={filters.hasta}
            onChange={handleChange("hasta")}
          />
        </div>

        <div className={styles.filterCol2}>
          <Button
            variant="neutral"
            icon="filter_list"
            fullWidth
            type="submit"
          >
            Filtrar
          </Button>
        </div>
      </div>
    </form>
  );
}