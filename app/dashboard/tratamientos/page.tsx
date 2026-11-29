"use client";

import { TreatmentCursor, TreatmentPage } from "@/interfaces/tratamiento_onicomicosis";
import { useEffect, useRef, useState } from "react";
import { useSucursal } from "@/contexts/SucursalContext";
import { useAuth } from "@/contexts/AuthContext";
import { getTratamientos, searchTratamientos } from "./actions";
import TratamientoFila from "./componentes/TratamientoFila";
import { SucursalName } from "../componentes/SucursalName";
import { Search } from "lucide-react";

export default function TratamientosPage() {
  const { selectedId } = useSucursal();
  const { user } = useAuth();
  const especialistaId = user?.id_role === 5 ? user.id_user : undefined;

  return <TratamientosContexto key={`${selectedId}:${especialistaId ?? "all"}`} selectedId={selectedId} especialistaId={especialistaId} />;
}

function TratamientosContexto({ selectedId, especialistaId }: { selectedId: number; especialistaId?: number }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState("");
  const [revision, setRevision] = useState(0);

  const submitSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = search.trim();
    if (value.length === 1 || value.length > 100) {
      setSearchError("Escribe entre 2 y 100 caracteres para buscar.");
      return;
    }
    setSearchError("");
    setQuery(value);
    setRevision((current) => current + 1);
  };

  return (
    <div className="p-4 sm:p-6">
      <SucursalName/>
      <div className="mb-6">
        <h1 className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-[#0b1c30] dark:text-zinc-50">
          Tratamientos Onicomicosis
        </h1>
      </div>
      <form onSubmit={submitSearch} className="mb-5 rounded-xl border border-[#c4c6d0] bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:max-w-lg">
            <Search aria-hidden="true" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#44474f] dark:text-zinc-400" />
            <input
              type="search"
              aria-label="Buscar tratamientos"
              aria-describedby={searchError ? "treatment-search-error" : undefined}
              aria-invalid={Boolean(searchError)}
              placeholder="Buscar paciente, especialista…"
              value={search}
              onChange={(e) => {
                const value = e.target.value;
                setSearch(value);
                setSearchError("");
                if (!value.trim() && query) setQuery("");
              }}
              className="w-full rounded-lg border border-[#c4c6d0] bg-[#eff4ff] py-2 pl-10 pr-4 text-sm text-[#0b1c30] placeholder:text-[#747780] focus:outline-none focus:ring-2 focus:ring-[#0051d5] dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-400 dark:focus:ring-blue-400"
            />
          </div>
          <button type="submit" disabled={selectedId <= 0} className="rounded-lg bg-[#0051d5] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0051d5] disabled:opacity-50">Buscar</button>
        </div>
        {searchError && <p id="treatment-search-error" role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{searchError}</p>}
      </form>
      {selectedId > 0 ? <TratamientosListado key={`${query}:${revision}`} selectedId={selectedId} especialistaId={especialistaId} query={query} /> : <p role="status" className="text-sm text-zinc-500">Selecciona una sucursal para ver los tratamientos.</p>}
    </div>
  );
}

function TratamientosListado({ selectedId, especialistaId, query }: { selectedId: number; especialistaId?: number; query: string }) {
  const [page, setPage] = useState<TreatmentPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [retry, setRetry] = useState(0);
  const active = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    const request = query ? searchTratamientos(selectedId, query, especialistaId) : getTratamientos(selectedId, especialistaId);
    request.then((result) => {
      if (!cancelled) setPage(result);
    }).catch(() => {
      if (!cancelled) setHasError(true);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; active.current = false; };
  }, [selectedId, especialistaId, query, retry]);

  const loadMore = async (cursor: TreatmentCursor) => {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setHasError(false);
    try {
      const result = query ? await searchTratamientos(selectedId, query, especialistaId, cursor) : await getTratamientos(selectedId, especialistaId, cursor);
      if (active.current) setPage((previous) => previous ? { items: [...previous.items, ...result.items], nextCursor: result.nextCursor } : result);
    } catch {
      if (active.current) setHasError(true);
    } finally {
      pending.current = false;
      if (active.current) setLoading(false);
    }
  };

  const retryLoad = () => {
    if (page?.nextCursor) { void loadMore(page.nextCursor); return; }
    setHasError(false);
    setLoading(true);
    setRetry((current) => current + 1);
  };

  return (
    <>
      {loading && !page ? (
        <p role="status" className="rounded-xl border border-[#c4c6d0] bg-white p-6 text-sm text-[#44474f] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">Cargando…</p>
      ) : !page && hasError ? null : page?.items.length === 0 ? (
        <p className="rounded-xl border border-[#c4c6d0] bg-white p-6 text-sm text-[#44474f] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
          {query ? "Sin resultados." : "No hay tratamientos registrados para esta sucursal."}
        </p>
      ) : page ? (
        <div className="overflow-x-auto rounded-xl border border-[#c4c6d0] bg-white dark:border-zinc-700 dark:bg-zinc-900">
          <table className="min-w-full divide-y divide-[#d3e4fe] text-sm dark:divide-zinc-700">
            <thead className="bg-[#eff4ff] dark:bg-zinc-800">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Fecha
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Paciente
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Especialista
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  WhatsApp
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Pago Especialista
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Solicitó
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Estado
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Mensaje
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5eeff] bg-white dark:divide-zinc-700/50 dark:bg-zinc-900">
              {page.items.map((t) => (
                <TratamientoFila key={t.id_tratamiento} tratamiento={t} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {hasError && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">No se pudieron cargar los tratamientos. <button type="button" onClick={retryLoad} className="font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Reintentar</button></div>}
      {page?.nextCursor && !hasError && <button type="button" disabled={loading} onClick={() => void loadMore(page.nextCursor!)} className="mt-4 rounded-lg border border-[#0051d5] px-4 py-2 text-sm font-medium text-[#0051d5] hover:bg-[#eff4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0051d5] disabled:opacity-50 dark:text-blue-300 dark:hover:bg-zinc-800">{loading ? "Cargando…" : "Cargar más"}</button>}
    </>
  );
}
