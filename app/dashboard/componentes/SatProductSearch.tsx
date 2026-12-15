"use client";

import { useState } from "react";
import { useAsyncData } from "@/hooks/useAsyncData";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { ActionResult } from "@/app/actions/auth";
import type { ISatProductSuggestion } from "@/interfaces/organization";

interface Props {
  onSelect: (key: string) => void;
  searchCatalog: (query: string) => Promise<ActionResult<ISatProductSuggestion[]>>;
  label: string;
  id: string;
}

const inputClass = "w-full rounded-lg border border-[#c4c6d0] dark:border-zinc-600 bg-white dark:bg-zinc-800 px-4 py-2 text-sm text-[#0b1c30] dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-[#0051d5] focus:border-[#0051d5] transition-colors";
const labelClass = "block text-xs font-semibold text-[#44474f] dark:text-zinc-400 mb-1";

export default function SatProductSearch({ onSelect, searchCatalog, label, id }: Props) {
  const [query, setQuery] = useState("");
  const trimmedQuery = query.trim();
  const debouncedQuery = useDebouncedValue(trimmedQuery, 400);
  const searchable = trimmedQuery.length >= 2;
  const ready = searchable && trimmedQuery === debouncedQuery;
  const search = useAsyncData(ready ? [debouncedQuery] : null, async () => {
    const result = await searchCatalog(debouncedQuery);
    if (!result.ok) throw new Error(result.message);
    return result.data;
  });
  const loading = searchable && (!ready || search.loading);

  return (
    <div className="md:col-span-2">
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input
        id={id}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Clave o descripción (mínimo 2 caracteres)"
        maxLength={255}
        className={inputClass}
      />
      <div aria-live="polite" className="mt-1 text-xs text-[#747780] dark:text-zinc-400">
        {loading && "Buscando…"}
        {ready && !loading && search.error && <span className="text-red-600 dark:text-red-400">{search.error}</span>}
        {ready && !loading && search.data?.length === 0 && "No se encontraron coincidencias."}
      </div>
      {ready && !loading && search.data && search.data.length > 0 && (
        <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border border-[#c4c6d0] dark:border-zinc-600 bg-white dark:bg-zinc-800 text-sm shadow-md">
          {search.data.map((item, index) => (
            <li key={`${item.key}-${index}`}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-[#eff4ff] dark:hover:bg-zinc-700"
                onClick={() => { onSelect(item.key); setQuery(""); }}
              >
                <span className="font-mono font-medium text-[#0b1c30] dark:text-zinc-100">{item.key}</span>
                <span className="ml-2 text-[#44474f] dark:text-zinc-400">{item.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

