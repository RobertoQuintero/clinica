# SPEC 112 — Optimización del listado y detalle de tratamientos

> **Estado:** Implementado
> **Depende de:** SPEC 109, SPEC 110 y SPEC 111.
> **Fecha:** 2026-11-28
> **Objetivo:** Acotar la búsqueda y la navegación de tratamientos y cargar los datos del detalle cuando se necesiten.

## Alcance

**Entra:**

- Paginar el listado inicial y las búsquedas en bloques de 15 tratamientos mediante «Cargar más» y un cursor estable.
- Validar en servidor búsquedas de 2 a 100 caracteres después de quitar espacios. Tratar `%`, `_` y `[` como caracteres literales; una búsqueda vacía vuelve al listado inicial.
- Cargar cada pestaña del detalle la primera vez que se abre y conservar su estado al cambiar de pestaña.
- Evitar la lectura duplicada de consultas y actualizar los contadores o resúmenes después de las operaciones que los afecten.
- Medir consultas SQL en una base de pruebas con datos representativos. Evaluar cambios de índices o agregaciones a partir de los planes y mediciones.
- Manejar errores y respuestas obsoletas en el listado y en las cargas modificadas.
- Actualizar la auditoría con la evidencia y sus límites, y el manual si cambia una pantalla documentada.

**No entra:**

- Resolver el resto de D3 en componentes o flujos que no se modifiquen.
- Cambiar la política de autorización por empresa, sucursal, especialista o recurso.
- Atender otros hallazgos de la auditoría.
- Rediseñar las pantallas más allá de los controles y estados necesarios para estos cambios.

## Modelo de datos

No se prevén tablas ni columnas nuevas. Se mantienen los modelos y las reglas de autorización existentes.

Para paginar el listado y la búsqueda:

```ts
type TreatmentCursor = {
  createdAt: string;
  treatmentId: number;
};

type TreatmentPage = {
  items: ITratamientoOnicomicosisListRow[];
  nextCursor: TreatmentCursor | null;
};
```

- El orden será descendente por `created_at` y `id_tratamiento`; el segundo campo desempata fechas iguales.
- El cursor conservará la precisión completa de la fecha almacenada en SQL, como cadena, sin pasar por `Date`. Su formato y el tratamiento de fechas nulas se definirán tras comprobar el tipo y los datos existentes.
- El servidor validará el cursor y volverá a aplicar la autorización y los filtros en cada página. Al cambiar la sucursal, el especialista o la búsqueda se descartará el cursor anterior.
- `nextCursor: null` indicará que no hay otra página.

Para el detalle, una lectura de resumen autorizada devolverá el número de consultas y, para los roles permitidos, la existencia del pago de tipo 2. La pestaña Consultas obtendrá la lista completa al abrirse por primera vez. Los datos y el estado de las pestañas permanecerán en memoria mientras se mantenga abierto el detalle y se descartarán al cambiar de tratamiento.

## Plan de implementación

1. **Examinar los datos y medir las consultas actuales.** Comprobar el tipo, la precisión y la presencia de valores nulos de `Tratamiento_onicomicosis.created_at`. Medir duración, lecturas lógicas y tamaño de respuesta en una base de pruebas con datos representativos; guardar los planes y las condiciones de medición.
2. **Acotar las acciones del listado.** Adaptar `getTratamientos` y `searchTratamientos` en `app/dashboard/tratamientos/actions.ts` para validar entradas, aplicar el orden estable y devolver páginas de hasta 15 registros con su siguiente cursor. Mantener las comprobaciones de acceso existentes.
3. **Conectar la paginación a la pantalla.** Ajustar `app/dashboard/tratamientos/page.tsx` para iniciar y reiniciar el listado o la búsqueda según el contexto, mostrar «Cargar más» cuando corresponda y manejar errores, reintentos y respuestas obsoletas.
4. **Añadir el resumen autorizado del detalle.** Sustituir la descarga inicial de todas las consultas por una lectura de contador y existencia de pago en `actions.ts`, respetando los permisos de cada rol. Actualizar el resumen después de las mutaciones que lo afecten.
5. **Cargar las pestañas bajo demanda.** Ajustar `app/dashboard/tratamientos/[id_tratamiento]/page.tsx` y los componentes necesarios para montar cada pestaña al primer acceso, conservar su estado y evitar lecturas duplicadas. Manejar los errores y las respuestas obsoletas de las cargas modificadas.
6. **Evaluar las consultas con evidencia.** Repetir las mediciones con las mismas condiciones. Si los planes justifican cambios de índices o agregaciones, aplicarlos y volver a medir; registrar también cualquier limitación de los datos de prueba.
7. **Verificar y documentar.** Añadir las pruebas necesarias para paginación, validación, autorización, carga diferida y actualización del resumen. Comprobar la navegación y actualizar la auditoría y el manual correspondiente si cambia una pantalla documentada.

Cada paso dejará el sistema funcional.

## Criterios de aceptación

- [x] Listado y búsqueda devuelven hasta 15 registros por página, sin omisiones ni duplicados con fechas iguales.
- [x] El servidor valida búsqueda y cursor, trata los comodines como texto y conserva la autorización existente.
- [x] Una búsqueda vacía vuelve al listado; cambiar de contexto descarta resultados y respuestas anteriores.
- [x] Cada pestaña carga al abrirse por primera vez y conserva su estado al cambiar de pestaña.
- [x] El detalle no descarga la lista de consultas antes de abrir su pestaña ni la solicita dos veces al abrirla.
- [x] Las mutaciones correspondientes actualizan el contador y el resumen de pago.
- [x] Los errores de las cargas modificadas permiten reintentar sin dejar indicadores permanentes.
- [x] Las pruebas y mediciones registran resultados y límites en la auditoría; el manual se actualiza si corresponde.

## Decisiones tomadas y descartadas

- **Sí:** páginas de 15 con cursor y «Cargar más», para recorrer resultados de forma estable.
- **Sí:** búsquedas de 2 a 100 caracteres con comodines literales, validadas en servidor.
- **Sí:** carga de pestañas al primer acceso y conservación de su estado.
- **Sí:** resumen autorizado para evitar descargar consultas solo para contarlas.
- **Sí:** medir antes de modificar índices o agregaciones.
- **No:** ampliar esta spec al resto de D3 o a otros hallazgos.

## Riesgos identificados

- **Fechas nulas o con precisión superior a segundos:** verificar el esquema y conservar el valor completo en el cursor.
- **Cambios de datos durante la navegación:** documentar que el cursor no congela los resultados.
- **Datos de prueba poco representativos:** registrar sus límites y evitar conclusiones generales sobre rendimiento.
- **Resúmenes desactualizados:** actualizarlos tras las mutaciones que los afecten.

## Qué no incluye esta spec

El resto de D3, otros hallazgos de la auditoría, cambios de autorización y rediseños ajenos a los controles y estados necesarios.
