# SPEC 113 — Datos fiscales de productos de venta

> **Estado** Implementado 
> **Depende de** SPEC 08 y SPEC 29  
> **Fecha** 2026-12-15  
> **Objetivo** Capturar y guardar en Inventario la clave SAT de producto, la clave SAT de unidad y si el precio de venta por pieza incluye IVA para los productos de categoría Venta.

## Alcance

**Incluye**

- Mostrar los datos fiscales en el modal de alta y edición de Productos cuando la categoría sea **Venta**.
- Buscar la clave SAT de producto y completar el campo al elegir un resultado, como en Facturación. Quienes puedan editar Productos podrán usar el buscador. La captura manual seguirá disponible si la consulta falla.
- Seleccionar la clave SAT de unidad entre las seis opciones de Facturación o escribir otra clave. La unidad de inventario se seguirá capturando en su propio campo.
- Indicar si el **precio de venta por pieza** incluye IVA.
- Guardar los tres datos en Inventario y recuperarlos al editar el producto. Las claves SAT serán opcionales tanto en altas como en ediciones.

**Fuera del alcance**

- Sincronización con el catálogo de Facturación, uso automático de estos datos al emitir CFDI y corrección masiva de productos existentes.

## Modelo de datos

Se agregarán tres columnas a `inventory.Products` y sus campos correspondientes a `IProduct`.

| Campo | Tipo SQL | Regla |
|---|---|---|
| `product_key` | `varchar(20) NULL` | Clave SAT de producto o servicio, seleccionada del buscador o capturada manualmente. |
| `unit_key` | `varchar(20) NULL` | Clave de unidad SAT, elegida del selector o capturada manualmente. Es independiente de `id_unit_measurement`. |
| `tax_included` | `bit NULL` | `1` indica que `sale_price` incluye IVA, `0` indica que el precio se capturó sin IVA y `NULL` representa información pendiente de captura. |

- Los productos existentes conservarán los tres campos en `NULL` hasta que se capturen. Al editar un producto con `tax_included = NULL`, el formulario mostrará **Sin capturar** para que un guardado de otros cambios no registre una respuesta fiscal por omisión.
- En altas nuevas de Venta, el valor inicial de IVA incluido será **No**, como en el formulario de Facturación. Las claves vacías se guardarán como `NULL`.
- Si un producto cambia de categoría, se conservarán los valores fiscales ya guardados. Volverán a mostrarse si el producto regresa a Venta.
- Capturar el indicador de IVA solo describe cómo se registró `sale_price`. El importe guardado se conserva.

## Plan de implementación

1. **Agregar la persistencia.** Crear `database/migrations/113-productos-datos-fiscales.sql` con las tres columnas anulables y ampliar `interfaces/product.ts`. Aplicar la migración antes de desplegar el formulario.
2. **Conectar el guardado y la edición.** Actualizar `app/dashboard/productos/actions.ts` y `app/dashboard/productos/page.tsx` para leer y guardar los campos fiscales. Validar los datos en servidor, mantener el filtro por empresa y conservar los valores guardados cuando el producto cambie de categoría.
3. **Incorporar la captura en `app/dashboard/productos/componentes/ProductModal.tsx`.** Mostrar los campos para la categoría Venta. Reutilizar las seis unidades de Facturación y añadir captura manual. Colocar el indicador de IVA junto al precio de venta por pieza.
4. **Habilitar la consulta desde Productos.** Añadir la acción de búsqueda en `app/dashboard/productos/actions.ts`, con los mismos permisos que la edición de productos. El servidor elegirá de forma determinista un emisor de la empresa con una clave Test disponible. Facturapi requiere una clave de organización para consultar este catálogo. Si falta la configuración o la consulta falla, el formulario permitirá capturar la clave manualmente. [Referencia de Facturapi](https://docs.facturapi.io/api/)
5. **Conectar el buscador al modal.** Consultar por clave o descripción desde dos caracteres, con la pausa de 400 ms que usa el formulario de Facturación. Mostrar carga, resultados, ausencia de coincidencias o error. Al seleccionar un resultado se rellenará la clave SAT y se conservarán los demás campos del producto.

## Criterios de aceptación

- [x] Los campos fiscales aparecen solo en la categoría **Venta**.
- [x] El buscador consulta por clave o descripción desde dos caracteres y, al elegir un resultado, completa solo la clave SAT de producto.
- [x] Un usuario con permiso para editar Productos puede buscar sin acceso a Facturación. Si la búsqueda falla o falta un emisor Test, puede capturar la clave manualmente.
- [x] La unidad SAT admite una opción del selector o una clave manual, independientemente de la unidad de inventario.
- [x] Las claves opcionales y el indicador de IVA se recuperan al editar. Guardarlos conserva el importe de venta.
- [x] Los productos existentes admiten guardar cambios sin capturar datos fiscales. Si salen de Venta y vuelven, recuperan los datos guardados.

## Decisiones tomadas y descartadas

- Guardar los datos fiscales en Inventario para que se puedan capturar al editar el producto. La sincronización y el uso en CFDI quedan fuera del alcance.
- Mantener las claves opcionales para permitir altas y ediciones aunque falten datos fiscales.
- Usar un emisor Test de la empresa para consultar el catálogo y conservar la captura manual como alternativa.
- Mantener la unidad SAT separada de la unidad de inventario y asociar el IVA incluido al precio de venta por pieza.

## Riesgos identificados

- **Catálogo no disponible.** Mostrar el motivo y permitir la captura manual.
- **Respuestas de búsquedas anteriores.** Descartarlas al cambiar el término, la categoría o cerrar el modal.
- **IVA sin capturar en productos existentes.** Mostrar **Sin capturar** y conservar ese valor si se editan otros datos.

## Fuera del alcance

Sincronización con el catálogo de Facturación, uso automático de los datos al emitir CFDI y corrección masiva de productos existentes.
