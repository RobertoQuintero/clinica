"use client";

import { IServicioOpcion } from "@/interfaces/servicio_opcion";
import { SAT_UNIT_KEYS } from "@/utils/sat-unit-keys";
import SatProductSearch from "@/app/dashboard/componentes/SatProductSearch";
import { searchServicioSatCatalog } from "../actions";

type FormData = Omit<IServicioOpcion, "id_sucursal" | "status" | "precio"> & { precio: string };

interface Props {
  form: FormData;
  saving: boolean;
  error: string | null;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  onSatKeySelected: (key: string) => void;
}

export default function OpcionModal({ form, saving, error, onChange, onSubmit, onClose, onSatKeySelected }: Props) {
  const precioTexto = String(form.precio ?? "");
  const precio = Number(precioTexto);
  const mostrarPrecioSinIva = form.tax_included === true && precioTexto.trim() !== "" && Number.isFinite(precio) && precio >= 0 && Math.abs(precio * 100 - Math.round(precio * 100)) < 1e-8;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-zinc-900 shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-700 px-6 py-4">
          <h3 className="text-lg font-semibold text-zinc-800 dark:text-zinc-50">
            {form.id_servicio_opcion === 0 ? "Nueva opción" : "Editar opción"}
          </h3>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xl leading-none"
          >
            &times;
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 flex flex-col gap-4">
          {error && (
            <p className="rounded-md bg-red-50 dark:bg-red-900/30 px-4 py-2 text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Nombre</span>
            <input
              type="text"
              name="nombre"
              value={form.nombre}
              onChange={onChange}
              required
              className="rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Descripción</span>
            <input
              type="text"
              name="descripcion"
              value={form.descripcion}
              onChange={onChange}
              required
              className="rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Precio</span>
            <input
              type="number"
              name="precio"
              value={form.precio}
              onChange={onChange}
              required
              min={0}
              step="0.01"
              className="rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
            {mostrarPrecioSinIva && (
              <span className="text-sm text-zinc-600 dark:text-zinc-300">Precio sin IVA: ${(precio / 1.16).toFixed(2)}</span>
            )}
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Incluye IVA</span>
            <select name="tax_included" value={form.tax_included == null ? "" : String(form.tax_included)} onChange={onChange} className="rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100">
              <option value="">Sin capturar</option>
              <option value="false">No</option>
              <option value="true">Sí</option>
            </select>
          </label>

          <SatProductSearch onSelect={onSatKeySelected} searchCatalog={searchServicioSatCatalog} label="Buscar clave SAT del servicio" id="service-sat-search" />
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Clave SAT del servicio</span>
            <input name="product_key" value={form.product_key ?? ""} onChange={onChange} maxLength={20} className="rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100" />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Unidad SAT</span>
            <input name="unit_key" list="service-sat-unit-options" value={form.unit_key ?? ""} onChange={onChange} maxLength={20} className="rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-100" />
            <datalist id="service-sat-unit-options">
              {SAT_UNIT_KEYS.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
            </datalist>
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-600 dark:hover:bg-zinc-500 disabled:opacity-50"
            >
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
