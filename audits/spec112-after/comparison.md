# SPEC 112: comparación de consultas

Se repitió la medición de `audits/spec112-baseline/results.json` sobre la misma base y con la misma selección automática de empresa, sucursal y tratamiento: 30 tratamientos en total, 15 en el contexto seleccionado y un máximo de 6 consultas asociadas. Se ejecutó una vez cada consulta, con caché sin limpiar, búsqueda `an`, sin especialista y con una sola sucursal. No se registran identificadores ni filas de pacientes. Los valores son una muestra puntual, no una evaluación estadística ni una carga representativa.

| Consulta | Filas antes / después | Lecturas lógicas antes / después | Tiempo cliente antes / después | JSON SQL antes / después |
| --- | ---: | ---: | ---: | ---: |
| Listado, primera página | 13 / 13 | 758 / 758 | 423,47 / 360,39 ms | 4.638 / 5.236 bytes |
| Búsqueda, primera página | 8 / 8 | 415 / 415 | 276,12 / 296,08 ms | 2.737 / 3.105 bytes |
| Consultas del tratamiento | 6 / 6 | 64 / 64 | 173,96 / 172,59 ms | 2.606 / 2.606 bytes |
| Contador del resumen | — / 1 | — / 40 | — / 121,91 ms | — / 20 bytes |
| Existencia de pago tipo 2 | — / 1 | — / 3 | — / 109,63 ms | — / 14 bytes |

Las lecturas son la suma de las tablas y worktables indicadas por `STATISTICS IO`. Los tiempos incluyen red, transferencia y generación del plan; las diferencias de una sola ejecución no permiten inferir mejora o regresión. Los tamaños corresponden al JSON de las filas SQL, no a la respuesta HTTP: en el listado nuevo incluyen el campo interno del cursor y hasta 16 filas, antes de construir la página de 15. El contador y la existencia de pago son consultas separadas, sin incluir las consultas adicionales de autenticación y autorización; la consulta de pago es equivalente a la que ejecuta el resumen. No son tiempos de carga completos de la pantalla.

En esta muestra las 13 filas del listado y las 8 de búsqueda caben en una página; por tanto no se observan los ahorros de transferencia ni de trabajo posibles con más de 15 resultados. El resumen devuelve el contador sin descargar las seis consultas, pero la pantalla de consultas todavía las obtiene cuando se abre su pestaña. El tamaño y tiempo del contador no incluyen el pago ni el resto de la carga inicial.

Los cinco planes posteriores guardados junto a este informe contienen recorridos de índices agrupados y ninguno declara sugerencias `MissingIndex`; el listado también contiene ordenamientos e `Index Spool`. La ausencia de sugerencias no demuestra que los índices actuales sean óptimos. Con solo 30 tratamientos y una ejecución por consulta no hay evidencia suficiente para justificar una migración de índices ni cambiar las agregaciones. Debe repetirse la evaluación con volúmenes representativos, páginas posteriores y búsquedas variadas antes de decidir cambios de esquema.

Las condiciones y mensajes completos están en `results.json`; los planes `.sqlplan` son los planes reales capturados con `STATISTICS XML`. No se limpiaron cachés ni se controló la concurrencia. La selección del tratamiento con más consultas no tiene desempate explícito, por lo que, si cambian los datos o hay empates, una repetición futura puede elegir otro tratamiento.
