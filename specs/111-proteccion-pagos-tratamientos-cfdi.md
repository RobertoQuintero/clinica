# SPEC 111 — Protección de pagos de tratamientos vinculados a CFDI

> **Estado:** Implementado
> **Depende de:** SPEC 34, SPEC 109 y SPEC 110.
> **Fecha:** 2026-11-28
> **Objetivo:** Impedir la edición y eliminación de pagos de revisión y tratamiento durante el timbrado y mientras tengan un CFDI vigente o de resultado incierto.

## Alcance

**Entra:**

- Proteger en servidor la edición y eliminación de pagos de revisión y tratamiento, conservando la autorización vigente por recurso.
- Rechazar modificaciones de pagos inactivos.
- Coordinar las mutaciones y el timbrado mediante controles transaccionales que impidan emitir un CFDI con información modificada concurrentemente.
- Mantener bloqueados los pagos durante el timbrado y ante respuestas inciertas del proveedor, hasta reconciliar el resultado.
- Permitir nuevamente su edición o eliminación cuando la cancelación del CFDI esté confirmada; conservar el bloqueo si está pendiente o falla.
- Mostrar el bloqueo y su motivo en los controles de pagos.
- Verificar mediante pruebas automatizadas, concurrencia en una base de pruebas y timbrado/cancelación en modo Test.
- Actualizar B1 en la auditoría con la evidencia obtenida y sus límites.

**No entra:**

- Proteger pagos de consultas, salvo ajustes indispensables en código compartido.
- Crear flujos de sustitución de CFDI, notas de crédito u otros ajustes fiscales.
- Atender los demás hallazgos de la auditoría.
- Rediseñar las pantallas de Tratamientos o Facturación.

## Modelo de datos

Se conservan `status`, `facturado` y `uuid_cfdi` de `dbo.Tratamiento_onicomicosis_pagos`. Un pago inactivo, marcado como facturado o con UUID no vacío no admite edición ni eliminación.

Se añadirán dos tablas para conservar el bloqueo aunque el proceso se interrumpa:

| Tabla | Campos principales |
|---|---|
| `BILLING.treatment_invoice_attempts` | `attempt_id` (UUID, PK), `id_empresa`, `id_tratamiento`, `id_tratamiento_pago_tipo`, `org_uid`, `mode`, `state`, `provider_reference`, `facturapi_id`, `uuid_cfdi`, `total`, `payment_form`, `created_at`, `updated_at` |
| `BILLING.treatment_invoice_attempt_payments` | `attempt_id`, `id_tratamiento_pago`, `total`, `idMetodoPago`, `referencia`; clave compuesta por intento y pago |

Los tipos de `org_uid` y los identificadores existentes coincidirán con sus columnas de origen. Los importes usarán precisión decimal; las fechas viajarán como cadenas según las convenciones del proyecto.

**Estados del intento:**

- `PREPARED`: pagos reservados e información congelada antes de contactar al proveedor.
- `ISSUING`: solicitud de timbrado iniciada.
- `UNCERTAIN`: no puede confirmarse si se emitió el CFDI.
- `ISSUED`: emisión confirmada.
- `CANCELLATION_PENDING`: cancelación solicitada sin confirmación.
- `CANCELLED`: cancelación confirmada.
- `FAILED`: existe evidencia definitiva de que no se emitió el CFDI.

Solo `CANCELLED` y `FAILED` liberan la reserva. Un tiempo de espera agotado no la libera.

**Reglas de coordinación:**

- La reserva se identifica por tratamiento y tipo de pago, independientemente del emisor o modo, para evitar dos timbrados simultáneos del mismo cobro.
- Reservar, capturar los pagos activos y recalcular el importe y método de pago ocurre en una misma transacción.
- Las altas, ediciones y bajas de pagos del mismo grupo respetan esa reserva, para mantener estable el cobro durante el timbrado.
- Las llamadas al proveedor ocurren fuera de la transacción SQL.
- La confirmación vincula el CFDI únicamente con los pagos capturados.
- La reconciliación conserva el emisor, modo y referencia del intento original. Si no existe evidencia suficiente, mantiene `UNCERTAIN`.
- Los pagos históricos con `facturado = 1` o UUID permanecen bloqueados aunque no tengan un intento registrado.

`IPagoTratamientoRow` incorporará `facturado`, `uuid_cfdi`, `billing_locked` y `billing_lock_reason` para mostrar el estado en la interfaz; el servidor comprobará nuevamente el bloqueo en cada mutación.

## Plan de implementación

1. **Crear la persistencia del bloqueo.** Añadir `database/migrations/111-treatment-invoice-attempts.sql` con las dos tablas, sus relaciones y la restricción que impida reservas simultáneas por tratamiento y tipo de pago.
2. **Centralizar la coordinación.** Crear `lib/billing/treatmentInvoiceAttempts.ts` para reservar cobros, capturar sus pagos, comprobar bloqueos y actualizar estados mediante transacciones y actualizaciones condicionadas al estado previo.
3. **Proteger todos los escritores de pagos.** Revisar los escritores de `dbo.Tratamiento_onicomicosis_pagos`, incluidos Tratamientos y el alta desde consultas. Coordinar altas, ediciones y bajas con la reserva; rechazar ediciones y bajas de pagos inactivos, facturados o con UUID. Comprobar el bloqueo dentro de la misma transacción que la escritura.
4. **Integrar el timbrado.** Ajustar `app/dashboard/facturacion/[id]/pending/actions.ts` y `lib/billing/billableOperations.ts` para reservar y recalcular antes de emitir, enviar la información capturada y confirmar únicamente los pagos reservados. Registrar fallos definitivos y resultados inciertos sin liberar estos últimos.
5. **Integrar reconciliación y cancelación.** Añadir acciones autorizadas para consultar el resultado del intento usando su emisor, modo y referencia originales. Ajustar `app/dashboard/facturacion/[id]/invoices/actions.ts` para liberar pagos únicamente tras confirmar la cancelación. Conservar el bloqueo ante fallos locales posteriores a una respuesta del proveedor.
6. **Reflejar el bloqueo en las pantallas.** Ampliar `getPagosByTratamiento` y `AccordionPagos.tsx` para mostrar el motivo y deshabilitar edición y eliminación. En Facturación, mostrar los intentos pendientes o inciertos y permitir consultar su resultado sin iniciar otra emisión.
7. **Incorporar verificaciones reproducibles.** Añadir pruebas automatizadas de estados y fallos, y un procedimiento de concurrencia sobre una base de pruebas. Verificar timbrado, reconciliación y cancelación en modo Test, incluyendo respuestas perdidas y fallos de persistencia local.
8. **Documentar el resultado.** Actualizar `docs/facturacion.md` y B1 en `audits/2026-11-27-auditoria-tratamientos.md` con el comportamiento final, la evidencia y cualquier verificación pendiente. Actualizar el manual y su fecha si alguna pantalla modificada tiene una página documentada.

Cada paso conservará el sistema funcional. La protección se considerará completa cuando todos los escritores pertinentes y el flujo de Facturación utilicen la misma coordinación.

## Criterios de aceptación

- [x] Editar o borrar un pago inactivo, facturado o con UUID se rechaza en servidor.
- [x] Durante el timbrado, las altas, ediciones y bajas no alteran el cobro reservado.
- [x] Dos solicitudes concurrentes no emiten dos CFDI del mismo cobro.
- [x] El CFDI y los pagos vinculados coinciden con la información capturada.
- [ ] Una respuesta incierta o un fallo de persistencia conserva el bloqueo, incluso tras reiniciar.
- [x] La reconciliación confirma el resultado sin repetir una emisión incierta.
- [x] Solo un fallo definitivo de emisión o una cancelación confirmada libera la reserva.
- [ ] La interfaz muestra el motivo del bloqueo y permite consultar el resultado pendiente.
- [ ] Pasan las pruebas automatizadas, de concurrencia y del flujo en modo Test.
- [x] La auditoría y la documentación registran evidencia y límites.

## Decisiones tomadas y descartadas

- **Sí:** reserva persistente por tratamiento y tipo de pago; sobrevive a reinicios e impide timbrados simultáneos.
- **Sí:** capturar los pagos antes de emitir; mantiene estable el respaldo del CFDI.
- **Sí:** conservar el bloqueo ante incertidumbre; un timeout no demuestra que la emisión falló.
- **Sí:** liberar tras cancelación confirmada o fallo definitivo de emisión.
- **No:** mantener transacciones SQL abiertas durante llamadas al proveedor.
- **No:** incluir pagos de consultas ni nuevos flujos de ajustes fiscales.

## Riesgos identificados

- **Resultado del proveedor no localizable:** mantener el bloqueo y requerir revisión con evidencia; nunca liberar por tiempo transcurrido.
- **Escritores sin coordinar:** identificar y adaptar todos los que modifican pagos de tratamientos.
- **Datos históricos inconsistentes:** conservar el bloqueo por marca o UUID y reportar discrepancias sin corregirlas automáticamente.
- **Pruebas Test insuficientes:** documentar sus límites y no declarar verificaciones pendientes como completadas.

## Qué no incluye esta spec

Pagos de consultas salvo ajustes compartidos indispensables, nuevos ajustes fiscales, otros hallazgos de la auditoría y rediseños de pantallas.
