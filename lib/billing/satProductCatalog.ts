import "server-only";

import db from "@/database/connection";
import type { ActionResult } from "@/app/actions/auth";
import type { ISatProductSuggestion } from "@/interfaces/organization";
import { getOrgClientForStoredMode } from "@/lib/billing/facturapiClient";

export async function searchSatProductCatalog(query: string, id_empresa: number): Promise<ActionResult<ISatProductSuggestion[]>> {
  if (typeof query !== "string" || query.trim().length < 2 || query.trim().length > 255) {
    return { ok: false, message: "La búsqueda requiere entre 2 y 255 caracteres" };
  }

  try {
    const organizations = await db.queryParams(
      `SELECT TOP (1) [uid]
         FROM [CentroPodologico].[BILLING].[organizations]
        WHERE [id_empresa] = @id_empresa
          AND [test_key] IS NOT NULL
          AND [test_key] <> ''
        ORDER BY [id]`,
      { id_empresa }
    );
    if (!organizations[0]) {
      return { ok: false, message: "No hay un emisor con clave Test configurada. Puedes capturar la clave manualmente." };
    }

    const client = await getOrgClientForStoredMode(organizations[0].uid, id_empresa, false);
    const result = await client.catalogs.searchProducts({ q: query.trim() });
    return {
      ok: true,
      data: (result?.data ?? []).map((item: Record<string, string>) => ({
        key: item.key ?? item.c_ClaveProdServ ?? "",
        description: item.description ?? item.name ?? item.descripcion ?? "",
      })),
    };
  } catch {
    return { ok: false, message: "No fue posible consultar el catálogo SAT. Puedes capturar la clave manualmente." };
  }
}
