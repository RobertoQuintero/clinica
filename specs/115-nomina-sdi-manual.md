# SPEC 115 — Captura manual del salario diario integrado

> **Estado** Implementado  
> **Depende de** SPEC 91 (SBC en el expediente del empleado) y SPEC 100 (SDI en nómina y CFDI)  
> **Fecha** 2026-12-16  
> **Objetivo** Permitir capturar un salario diario integrado (SDI) opcional con la misma vigencia del SBC y darle prioridad sobre el cálculo automático en el detalle fiscal y el CFDI de nómina.

## Alcance

- En **Empleados → IMSS**, agregar el campo opcional **Salario diario integrado (SDI)** a los formularios **Nuevo SBC** y **Editar SBC**. Se podrá capturar, corregir o borrar el importe. El SDI compartirá la fecha de vigencia del SBC y aparecerá en la tarjeta vigente, el historial y la bitácora de cambios.
- Al preparar el SDI de un periodo ordinario, consultar el registro de SBC vigente al cierre del periodo. Si ese registro tiene un SDI manual, usarlo en el detalle fiscal con la etiqueta **Capturado manualmente** y enviarlo al CFDI. Si el campo está vacío, aplicar el cálculo automático, incluso si un registro anterior tenía un SDI manual.
- Si un periodo ya tiene un SDI guardado, una corrección en el expediente se aplicará al recalcular el periodo o regenerar su SDI mediante las acciones disponibles. Si el periodo todavía carece de SDI, se aplicará la misma regla de vigencia al prepararlo por primera vez, incluso si se prepara al timbrar.
- Actualizar las páginas del manual **Preparar al empleado** y **Detalle del empleado** para explicar la captura y su efecto en nómina.

**Límites del alcance**

El SBC seguirá siendo la fuente para la cuota obrera del IMSS y su campo en el CFDI. Los CFDI ya timbrados conservarán los importes con los que se emitieron.

## Modelo de datos

| Tabla | Campo | Tipo y regla |
|---|---|---|
| `RH.employee_sbc` | `sdi_manual` | `decimal(12,2) NULL`. Importe diario en pesos, mayor que cero y con hasta dos decimales. El campo vacío se guarda como `NULL`. |
| `RH.employee_sbc_log` | `sdi_manual_anterior`, `sdi_manual_nuevo` | `decimal(12,2) NULL`. Guardan el SDI anterior y el nuevo en la misma entrada de bitácora que el SBC, incluso cuando solo se modifica el SDI. |

`IEmployeeSbc` e `IEmployeeSbcLogEntry`, en `interfaces/employee_sbc.ts`, expondrán estos valores como `number | null`. Los registros y las entradas de bitácora existentes iniciarán con `NULL` en las columnas nuevas. El SBC y el SDI compartirán `vigente_desde`. Guardar o eliminar el registro y escribir su entrada de bitácora serán parte de la misma transacción.

En `payroll.period_employee_sdi` se usará la columna existente `salario_diario_integrado` para guardar el importe que se enviará al CFDI. Una captura manual válida se guardará con `estado = 'C'`, `origen = 'manual'` y `fecha_referencia` igual al cierre del periodo. Los campos de prestaciones y del factor de integración quedarán en `NULL` para ese origen. La restricción de la tabla se ajustará para admitir el caso manual y conservar las validaciones actuales de los orígenes `procesamiento` y `timbrado`.

El importe y el origen quedarán guardados por empleado y periodo fiscal. Los reintentos de timbrado usarán el valor guardado.

## Plan de implementación

1. **Preparar la base de datos.** Crear `database/migrations/115-nomina-sdi-manual.sql` y actualizar `queries.txt` con las columnas de captura y bitácora, además de las restricciones del SDI por periodo. La migración admitirá los registros existentes y se aplicará antes del despliegue de la aplicación.
2. **Habilitar la captura en Empleados → IMSS.** Actualizar `interfaces/employee_sbc.ts` y los archivos `schemas.ts` y `actions.ts` de `app/dashboard/empleados/[id]/imss/` para leer, validar, guardar y auditar el SDI manual con los permisos actuales. Conectar el campo en `EmployeeSbcModal.tsx` y mostrar el valor en `page.tsx`, `EmployeeSbcHistory.tsx` y `EmployeeSbcLog.tsx`. Actualizar la confirmación en `DeleteEmployeeSbcButton.tsx` para explicar qué ocurre con el SDI asociado al eliminar el registro.
3. **Aplicar el SDI manual en nómina fiscal.** Actualizar `lib/payroll/sdiSql.ts` para resolver el SBC vigente al cierre y guardar el SDI manual cuando exista. Usar la misma regla en el cálculo, la regeneración y la preparación previa al timbrado desde `app/dashboard/nomina/procesar/actions.ts`. El timbrado seguirá tomando el importe guardado para el periodo.
4. **Mostrar el origen y actualizar el manual.** Ampliar `IPayrollSdi` en `interfaces/payroll_calculation.ts` y actualizar `PayrollSdiCard.tsx` para mostrar **Capturado manualmente** junto al importe y ocultar el desglose de prestaciones en ese caso. Actualizar el contenido y la fecha `updated` de `content/manual/nomina/preparar-empleado.md` y `content/manual/nomina/detalle-empleado.md`.

## Criterios de aceptación

- [x] **Nuevo SBC** y **Editar SBC** permiten capturar, corregir o borrar el SDI. Si se captura, debe ser mayor que cero y tener hasta dos decimales.
- [x] El SDI comparte la vigencia del SBC y se muestra en la tarjeta vigente, el historial y la bitácora. La bitácora registra los cambios aunque solo se edite el SDI.
- [x] Al calcular, regenerar o preparar por primera vez el SDI para timbrar, se usa el importe manual del registro vigente al cierre. Si ese registro carece de SDI, se aplica el cálculo automático.
- [x] El detalle fiscal muestra **Capturado manualmente** y el CFDI recibe el mismo importe en `SalarioDiarioIntegrado`. La cuota obrera y `SalarioBaseCotApor` siguen usando el SBC.
- [x] Una corrección en el expediente requiere recalcular o regenerar para actualizar un SDI ya guardado. Los reintentos usan el valor guardado y los CFDI emitidos conservan su importe.
- [x] Las dos páginas del manual explican la captura y su uso en nómina.

## Decisiones tomadas y descartadas

- Guardar el SDI junto al SBC permite capturar ambos en el mismo formulario y compartir la vigencia y la bitácora. Por eso se descartó un historial separado.
- Mantener el SDI opcional permite usar el cálculo automático cuando el registro vigente carece de importe manual.
- Guardar el importe y su origen en el periodo asegura que el detalle fiscal y los reintentos de timbrado usen el mismo valor. Para actualizarlo se requiere recalcular o regenerar.

## Riesgos identificados

- **Tomar el SDI de una vigencia anterior.** Seleccionar primero el registro vigente al cierre y usar su SDI. Si está vacío, aplicar el cálculo automático.
- **Cambiar el importe entre reintentos de timbrado.** Reutilizar el SDI guardado para el periodo y respetar los bloqueos de regeneración cuando hay un CFDI vigente o en proceso.

## Límites del alcance

El SBC sigue rigiendo la cuota obrera y `SalarioBaseCotApor`. Los CFDI emitidos conservan sus importes.
