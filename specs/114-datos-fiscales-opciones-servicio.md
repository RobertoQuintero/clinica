# SPEC 114 — Datos fiscales de opciones de servicio

> **Estado** Borrador  
> **Depende de** SPEC 113 para reutilizar el buscador y el selector de claves SAT.  
> **Fecha** 2026-12-15  
> **Objetivo** Capturar la clave SAT, la unidad SAT y si el precio de venta incluye IVA en cada opción de servicio, con una vista del importe sin IVA cuando corresponda.

## Alcance

**Incluye**

- Agregar los campos **Clave SAT del servicio**, **Unidad SAT** e **Incluye IVA** al formulario de alta y edición de cada opción de servicio.
- Permitir buscar la clave SAT por clave o descripción y capturarla manualmente. Para la unidad SAT, ofrecer el mismo selector que en Productos y permitir escribir otra clave.
- Guardar y recuperar los datos de cada opción. Las dos claves SAT serán opcionales. Las opciones existentes sin indicador mostrarán **Sin capturar** y las nuevas tendrán **No** como valor inicial.
- Mantener editable el precio de venta. Cuando **Incluye IVA** esté en **Sí**, mostrar debajo el **Precio sin IVA** en solo lectura, calculado con una tasa fija del 16% y presentado con dos decimales. El importe se actualizará al cambiar el precio, se ocultará cuando el precio esté vacío o sea inválido y mostrará **$0.00** cuando el precio sea cero. Se guardará el precio de venta capturado.

**Fuera del alcance**

- Mostrar o timbrar los servicios y productos de una consulta como conceptos separados en el CFDI, y exigir los datos fiscales al facturar. Estas reglas se definirán en la spec de desglose de consultas.

## Modelo de datos

Se agregarán tres campos a `dbo.servicio_opciones` y a `IServicioOpcion` en `interfaces/servicio_opcion.ts`.

| Campo | Tipo SQL | Valores |
|---|---|---|
| `product_key` | `varchar(20) NULL` | Clave SAT de la opción de servicio. Una clave vacía se guarda como `NULL`. |
| `unit_key` | `varchar(20) NULL` | Clave SAT de unidad. Una clave vacía se guarda como `NULL`. |
| `tax_included` | `bit NULL` | `1` para **Sí**, `0` para **No** y `NULL` para **Sin capturar**. |

Las opciones existentes iniciarán con los tres campos en `NULL`. Editar otros datos conservará los valores fiscales. En las opciones nuevas, el formulario iniciará **Incluye IVA** en **No**.

El precio de venta seguirá guardándose en `precio`. Cuando `tax_included` sea **Sí** y el precio sea válido, el formulario dividirá el importe entre `1.16` y mostrará el resultado con dos decimales. El importe calculado se usará solo en la vista y `precio` conservará el valor capturado.

## Plan de implementación

1. **Preparar la base de datos.** Crear `database/migrations/114-opciones-servicio-datos-fiscales.sql` con las tres columnas anulables. Aplicar la migración antes de desplegar los cambios del formulario.
2. **Conectar la persistencia.** Actualizar `interfaces/servicio_opcion.ts` y `app/dashboard/servicios/[id_servicio]/opciones/actions.ts` para cargar, validar y guardar los campos en el alta y la edición. La lectura de opciones desde Consultas seguirá usando los datos que necesita para su flujo actual.
3. **Agregar la captura y la vista del precio.** Actualizar `page.tsx` y `componentes/OpcionModal.tsx` dentro de `app/dashboard/servicios/[id_servicio]/opciones`. Inicializar los tres campos al abrir el formulario, reutilizar `utils/sat-unit-keys.ts` para el selector y distinguir un precio vacío de un cero válido para mostrar el cálculo.
4. **Reutilizar el buscador SAT.** Extraer el componente de búsqueda de `app/dashboard/productos/componentes/ProductModal.tsx` a `app/dashboard/componentes/SatProductSearch.tsx`. Compartir la consulta al catálogo desde `lib/billing/satProductCatalog.ts` y conservar una acción por módulo que compruebe sus permisos antes de buscar con un emisor Test de la empresa. Conectar el buscador al modal de opciones y conservar la captura manual cuando el catálogo no esté disponible.

## Criterios de aceptación

- [ ] Al crear o editar una opción se pueden capturar la clave SAT del servicio, la unidad SAT y el indicador **Incluye IVA**.
- [ ] El buscador encuentra resultados por clave o descripción. Elegir un resultado completa la clave SAT del servicio y conserva los demás campos del formulario.
- [ ] Si el catálogo falla o la empresa carece de un emisor Test, se puede capturar la clave manualmente. La unidad SAT se puede elegir del selector o escribir a mano.
- [ ] Se puede guardar una opción con ambas claves vacías. Al volver a editarla se recuperan los valores guardados.
- [ ] Una opción existente con IVA pendiente muestra **Sin capturar** y conserva ese estado al guardar otros cambios. Una opción nueva muestra **No** inicialmente.
- [ ] Con **Incluye IVA** en **Sí**, un precio de venta de **$116.00** muestra **$100.00** debajo del precio editable. Cambiar el precio actualiza el importe y guardar conserva el precio de venta capturado.
- [ ] Con **Incluye IVA** en **Sí**, un cero válido muestra **$0.00**. Si el precio está vacío o es inválido, o si el indicador está en **No** o **Sin capturar**, el importe sin IVA se oculta.
- [ ] El buscador de Productos sigue funcionando con sus permisos actuales. Facturación sigue emitiendo las consultas con su flujo actual.

## Decisiones tomadas y descartadas

- Guardar los datos fiscales en cada opción de servicio, porque cada opción tiene su propio precio.
- Reutilizar el buscador y el selector de unidades de Productos. Mantener la captura manual para que la edición siga disponible aunque falle el catálogo.
- Permitir guardar opciones con claves vacías. La validación de datos obligatorios al facturar se definirá en la spec de desglose de consultas.
- Distinguir **Sin capturar** de **No** para conservar el estado de las opciones existentes. Las opciones nuevas iniciarán en **No**.
- Usar una tasa fija del 16% para mostrar el importe sin IVA. El cálculo es de solo lectura y se guarda únicamente el precio de venta capturado.
- Reservar la vista previa y el timbrado de conceptos separados para la spec de desglose de consultas.

## Riesgos identificados

| Riesgo | Mitigación |
|---|---|
| La empresa carece de un emisor Test o el catálogo SAT no responde. | Mostrar el motivo en el buscador y permitir la captura manual. |
| Una búsqueda anterior responde después de que el usuario cambia el texto o cierra el modal. | Descartar resultados que ya no correspondan a la búsqueda activa. |
| Al editar una opción existente, el valor inicial **No** sustituye un estado **Sin capturar**. | Cargar el valor guardado al editar y aplicar **No** como valor inicial solo al crear. |
| El formulario interpreta un precio vacío como cero. | Mantener ambos estados diferenciados y mostrar **$0.00** solo cuando se capture un cero válido. |

## Fuera del alcance

El desglose de servicios y productos de la consulta en conceptos del CFDI, su timbrado y la exigencia de datos fiscales al facturar se reservan para la spec de desglose de consultas.
