"use server";

import db from "@/database/connection";
import { IServicioOpcion } from "@/interfaces/servicio_opcion";
import { IServicio } from "@/interfaces/servicio";
import { revalidatePath } from "next/cache";
import { requireActiveUser } from "@/lib/auth/session";
import { searchSatProductCatalog } from "@/lib/billing/satProductCatalog";
import type { ActionResult } from "@/app/actions/auth";
import type { ISatProductSuggestion } from "@/interfaces/organization";

export async function searchServicioSatCatalog(query: string): Promise<ActionResult<ISatProductSuggestion[]>> {
  try {
    const user = await requireActiveUser();
    if (user.id_role === 2 || user.id_role === 3) {
      return { ok: false, message: "No tienes permisos para consultar el catálogo SAT" };
    }
    return searchSatProductCatalog(query, user.id_empresa);
  } catch {
    return { ok: false, message: "No tienes permisos para consultar el catálogo SAT" };
  }
}

export async function getServicio(id_servicio: number): Promise<IServicio | null> {
  const data = await db.queryParams(
    `SELECT [id_servicio], [nombre]
       FROM [CentroPodologico].[dbo].[servicios]
      WHERE [id_servicio] = @id_servicio`,
    { id_servicio }
  );
  return (data as IServicio[])[0] ?? null;
}

export async function getOpcionesServicio(id_servicio: number): Promise<IServicioOpcion[]> {
  const data = await db.queryParams(
    `SELECT [id_servicio_opcion],
            [id_servicio],
            [nombre],
            [descripcion],
            [precio],
            [product_key],
            [unit_key],
            [tax_included],
            [id_sucursal],
            [status]
       FROM [CentroPodologico].[dbo].[servicio_opciones]
      WHERE [id_servicio] = @id_servicio
        AND [status] = 1`,
    { id_servicio }
  );
  return data as IServicioOpcion[];
}

export async function saveOpcionServicio(
  form: Omit<IServicioOpcion, "id_sucursal" | "status">
): Promise<{ ok: boolean; message?: string }> {
  try {
    const { id_servicio_opcion, id_servicio, nombre, descripcion, precio } = form;
    const { product_key, unit_key, tax_included } = form;

    if (
      (product_key != null && (typeof product_key !== "string" || product_key.trim().length > 20)) ||
      (unit_key != null && (typeof unit_key !== "string" || unit_key.trim().length > 20)) ||
      (tax_included != null && typeof tax_included !== "boolean")
    ) {
      return { ok: false, message: "Datos fiscales inválidos" };
    }

    const fiscal = {
      product_key: product_key?.trim() || null,
      unit_key: unit_key?.trim() || null,
      tax_included: tax_included ?? null,
    };

    if (id_servicio_opcion === 0) {
      // The option must belong to the same sucursal as its parent servicio,
      // not the creating user's JWT "home" sucursal — otherwise it silently
      // disappears from that branch's consulta (getServiciosTabData filters
      // servicio_opciones by id_sucursal).
      const servicioRows = await db.queryParams(
        `SELECT [id_sucursal] FROM [CentroPodologico].[dbo].[servicios] WHERE [id_servicio] = @id_servicio`,
        { id_servicio }
      );
      const id_sucursal = (servicioRows as { id_sucursal: number }[])[0]?.id_sucursal;
      if (id_sucursal == null) {
        return { ok: false, message: "Servicio no encontrado" };
      }

      await db.queryParams(
        `INSERT INTO [CentroPodologico].[dbo].[servicio_opciones]
           ([id_servicio_opcion],[id_servicio],[nombre],[descripcion],[precio],[id_sucursal],[status],
            [product_key],[unit_key],[tax_included])
         VALUES (
           (SELECT ISNULL(MAX([id_servicio_opcion]),0)+1 FROM [CentroPodologico].[dbo].[servicio_opciones]),
           @id_servicio,@nombre,@descripcion,@precio,@id_sucursal,1,
           @product_key,@unit_key,@tax_included
         )`,
        { id_servicio, nombre, descripcion, precio: Number(precio), id_sucursal, ...fiscal, tax_included: tax_included === undefined ? false : fiscal.tax_included }
      );
    } else {
      await db.queryParams(
        `UPDATE [CentroPodologico].[dbo].[servicio_opciones] SET
            [nombre]      = @nombre,
            [descripcion] = @descripcion,
            [precio]      = @precio,
            [product_key] = CASE WHEN @has_product_key = 1 THEN @product_key ELSE [product_key] END,
            [unit_key] = CASE WHEN @has_unit_key = 1 THEN @unit_key ELSE [unit_key] END,
            [tax_included] = CASE WHEN @has_tax_included = 1 THEN @tax_included ELSE [tax_included] END
          WHERE [id_servicio_opcion] = @id_servicio_opcion`,
        { id_servicio_opcion, nombre, descripcion, precio: Number(precio), ...fiscal,
          has_product_key: product_key !== undefined,
          has_unit_key: unit_key !== undefined,
          has_tax_included: tax_included !== undefined }
      );
    }

    revalidatePath(`/dashboard/servicios/${id_servicio}/opciones`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Error al guardar la opción" };
  }
}

export async function deleteOpcionServicio(
  id_servicio_opcion: number,
  id_servicio: number
): Promise<{ ok: boolean; message?: string }> {
  try {
    await db.queryParams(
      `UPDATE [CentroPodologico].[dbo].[servicio_opciones]
          SET [status] = 0
        WHERE [id_servicio_opcion] = @id_servicio_opcion`,
      { id_servicio_opcion }
    );
    revalidatePath(`/dashboard/servicios/${id_servicio}/opciones`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Error al eliminar la opción" };
  }
}
