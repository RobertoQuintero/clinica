---
title: "Detalle por empleado"
description: "Ver el desglose completo de percepciones, deducciones y neto de un empleado en el periodo."
section: "pantallas"
order: 3
updated: "2026-12-16"
---

## Para qué sirve

Muestra, para un empleado y un periodo ya calculado, cada percepción y cada deducción que forma su pago, una por una.

## Antes de empezar

El periodo debe estar calculado (ver [Procesar nómina](./procesar-nomina)); mientras esté en **Programada** esta pantalla solo muestra el aviso "Esta nómina aún no se calcula".

## Qué ves en la pantalla

El interruptor **Operativa** / **Fiscal** cambia de vista sin salir de la pantalla. La tarjeta "Percepciones totales" lista cada percepción que cobró el empleado (sueldo, comisiones, bonos...) y su suma. En la vista fiscal se agrega la tarjeta "Deducciones", con el ISR y, en un periodo ordinario, el IMSS, y termina con el renglón **Neto a pagar**. El botón "Regresar" vuelve a Procesar nómina, y "Anterior" / "Siguiente" pasan al empleado anterior o siguiente del mismo periodo sin salir del detalle.

![Detalle de percepciones de un empleado](captura:detalle-empleado-percepciones)

## Cómo llegar al detalle

Desde [Procesar nómina](./procesar-nomina), haz clic en el nombre de un empleado de la tabla.

## Cómo calcula

Cada percepción se muestra con la regla que la generó en lenguaje simple — por ejemplo, la comisión por consultas se describe como "N consultas × $importe del rango", y las horas extra como "N horas × tarifa". El total de percepciones, el ISR, el IMSS y el neto son siempre los que se guardaron al calcular el periodo en [Procesar nómina](./procesar-nomina); si algo no cuadra, hay que recalcular el periodo desde ahí, no se puede editar desde el detalle.

> [!WARNING]
> Con el periodo en **Aprobada** o **Pagada**, el cálculo queda congelado. Para corregirlo, desaprueba el periodo aprobado o [reabre el pagado](./procesar-nomina#como-reabrir-un-periodo-pagado) si cumple las condiciones.

## Días pendientes de pago

En un periodo ordinario, la percepción **Días pendientes de pago** y su lista muestran los días capturados, sus tarifas y montos. Se incluyen al calcular o recalcular; para corregir la captura visita [Días pendientes de pago](./dias-pendientes).

## Salario diario integrado

En la vista fiscal, la tarjeta **Salario diario integrado** muestra el importe guardado para el periodo. Si se capturó un SDI en [IMSS del expediente](./preparar-empleado#imss), se usa el del registro de SBC vigente al cierre y aparece **Capturado manualmente**. Si ese registro no tiene SDI, se calcula automáticamente y se muestra el desglose: salario fiscal, fecha de ingreso, antigüedad, vacaciones, aguinaldo, prima vacacional y factor. El cálculo automático usa 15 días de aguinaldo, vacaciones según antigüedad y prima vacacional de 25 %. No incluye prestaciones superiores ni pagos variables; consulta al contador sobre su aplicación.

Si el periodo todavía no tiene SDI, la app aplica la misma regla al prepararlo para timbrar. Una corrección en el expediente no cambia un SDI ya guardado hasta recalcular el periodo o usar **Regenerar SDI**. **Calcular SDI** y **Regenerar SDI** están disponibles cuando no hay un recibo en proceso, timbrado o con cancelación en proceso en ninguno de los modos. Los reintentos usan el importe guardado y los comprobantes emitidos conservan el suyo. Si aparece un error, revisa el motivo y los datos del empleado. El **SBC** sigue usándose para la cuota obrera y el campo correspondiente del CFDI.

## CFDI de nómina

En la vista fiscal de un periodo ordinario, la tarjeta de CFDI muestra el estado y los motivos que impiden timbrar. Desde aquí puedes timbrar o reintentar, cancelar un recibo y usar "Consultar estado" tanto para un timbrado incierto como para una cancelación pendiente. Si un recibo real histórico requiere revisión manual, registra el resultado y la referencia de la evidencia después de verificarlo en Facturapi. Descarga el XML y PDF del comprobante timbrado; en **Recibos cancelados** también están el XML, PDF y acuse de cancelación. Consulta [Procesar nómina](./procesar-nomina#como-timbrar-los-recibos) para los requisitos y el procedimiento.

## Avisos de esta pantalla

Ver [Avisos y preguntas frecuentes](./avisos-y-preguntas).

## Relacionado

- [Procesar nómina](./procesar-nomina)
