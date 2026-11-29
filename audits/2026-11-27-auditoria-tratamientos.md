# Auditoría de seguridad y optimización — módulo de Tratamientos

- **Fecha:** 2026-11-27.
- **Commit de referencia:** `36a14bb`; se revisó el árbol de trabajo, incluidos cambios locales previos en la página de detalle y sus cinco componentes Accordion. Los números de línea corresponden a ese estado local.
- **Alcance:** `app/dashboard/tratamientos/**`, con revisión de las dependencias relevantes: `proxy.ts`, emisión de sesión en `app/actions/auth.ts`, `/api/upload`, conexión SQL, consumo automático de inventario y lectura de pagos para facturación.
- **Método:** revisión estática. No se invocaron acciones contra la aplicación, no se consultó la base de datos ni se subieron archivos. Los escenarios descritos son inferencias del código, no ataques reproducidos. No se modificó código funcional.
- **Referencia de formato:** `audits/2026-11-16-auditoria-nomina.md`.

## Resumen

### Seguimiento — SPEC 112

El listado y la búsqueda se acotaron a páginas de 15 tratamientos con cursor por fecha e identificador; la búsqueda valida su longitud y trata los comodines como texto. El detalle solicita un resumen autorizado y monta las pestañas al abrirlas. El cursor no congela los datos: las altas o modificaciones concurrentes pueden cambiar los resultados durante el recorrido.

Las 14 pruebas de `tests/treatment-access.test.ts` pasaron con dependencias simuladas, así como TypeScript y ESLint. Cubren validación del cursor y búsqueda, tamaño de página y autorización del resumen; las comprobaciones adicionales de SQL y de interfaz se describen a continuación. Una navegación sin sesión al listado redirigió a `/login`; no se contó como prueba funcional autenticada.

Las mediciones, planes y límites están en `audits/spec112-after/comparison.md`: la base tenía solo 30 tratamientos, con un máximo de 15 en el contexto medido; no permite concluir que el rendimiento mejore con datos representativos. No se modificaron índices. El manual existente no documenta las pantallas de Tratamientos, por lo que no se modificó.

**Comprobación adicional del cursor:** `scripts/spec112-cursor-check.cjs` ejecutó en SQL Server el predicado extraído de ambas acciones sobre 40 filas generadas en una consulta de solo lectura. Recorrió tres páginas con fechas repetidas y nulas, sin omisiones ni duplicados. Esta prueba no ejecuta los joins ni la autorización de las acciones completas.

**Navegación autenticada:** con una sesión válida de rol 4, una prueba de navegación comprobó el listado de 13 filas, la validación, búsqueda y limpieza, la apertura del detalle y las cuatro pestañas diferidas. Consultas efectuó una acción al abrirse y ninguna al volver a ella. La muestra no permitió comprobar «Cargar más» en el navegador; tampoco se modificaron registros para verificar la actualización del resumen tras mutaciones ni se simularon errores o respuestas obsoletas. Las demás pestañas se abrieron, pero no se contó cada lectura. El token se suministró mediante una variable de entorno.

**Prueba adicional con registros sintéticos:** se crearon 40 tratamientos identificados como `PRUEBA SPEC112 NO USAR`, 36 en la sucursal 1 y 4 en la sucursal 2, con fechas repetidas y cuatro fechas nulas. Una prueba de integración ejecutó las acciones reales y SQL de solo lectura con una cookie simulada para el usuario 2: el listado recorrió 49 filas en cuatro páginas y la búsqueda recorrió las 36 filas de prueba en tres páginas, sin duplicados ni ausencias entre los registros creados. También comprobó la búsqueda literal de `%_[` y los cuatro registros de la sucursal 2. La cookie está simulada en el proceso; esta prueba no cubre el botón «Cargar más» ni las respuestas obsoletas o los reintentos en el navegador. Los datos sintéticos no son una muestra representativa para evaluar rendimiento.

**Prueba aislada de la interfaz del listado:** `node scripts/spec112-list-ui.cjs` montó el componente real en Chromium con acciones y contexto simulados. Comprobó «Cargar más», respuestas de búsquedas en orden inverso, limpieza de búsqueda, cambio de sucursal con una respuesta anterior pendiente y recuperación tras rechazar una carga. Esta prueba controla las respuestas y no sustituye una navegación de extremo a extremo con sesión y base de datos; tampoco verifica errores del detalle ni actualizaciones del resumen.

**Pruebas adicionales del detalle y resumen:** `node scripts/spec112-detail-ui.cjs` montó la página y los cuatro componentes de pestañas reales en Chromium, con acciones simuladas. Comprobó carga al primer acceso y conservación entre pestañas, conservación del formulario de pago, actualización visible del resumen tras crear un pago y una consulta simulados, y reintentos para detalle, resumen y las cuatro pestañas. Un fallo de recarga después de crear el pago no repitió la mutación; también se descartó una respuesta tardía al cambiar de tratamiento. `scripts/spec112-list-ui.cjs` comprobó además el reintento de una página posterior sin perder las filas existentes.

Una prueba de integración ejecutó las acciones reales sobre el tratamiento sintético 31 con cookie simulada para el usuario 2: creó un pago tipo 2 de $1, comprobó que el resumen cambió de `false` a `true`, lo desactivó y comprobó el retorno a `false`. El pago sintético desactivado permanece como registro de auditoría. La creación de consulta y la respuesta del contador se simularon en la prueba de interfaz para no afectar inventario; no se ejecutó esa mutación completa contra SQL. Las pruebas de interfaz no sustituyen una prueba integral autenticada contra el servidor.

### Seguimiento — SPEC 110

Se reforzó la resolución del tratamiento padre de consultas y archivos para rechazar relaciones inexistentes, contradictorias o múltiples. Los egresos, sus comprobantes, los listados y los datos derivados exigen además el origen `TRATAMIENTO` y un tratamiento autorizado. La migración `database/migrations/110-egresos-origen.sql` agrega el campo nullable; el usuario confirmó su aplicación en la base de pruebas. Debe aplicarse antes de desplegar el código que lo utiliza.

La investigación y sus límites están en `audits/2026-11-27-spec110-investigacion.md`. No hubo evidencia suficiente para clasificar los tres egresos históricos observados; permanecen sin clasificar y bloqueados desde Tratamientos. Se generó fuera del repositorio un reporte de identificadores y motivos. No se han identificado todos los posibles escritores externos: deben investigarse y coordinarse para evitar nuevos egresos sin clasificar.

**Verificación:** las 12 pruebas de acceso con dependencias simuladas, TypeScript y ESLint pasaron. `scripts/spec110-sql-control.cjs` ejecutó en SQL Server consultas de autorización extraídas del código sobre tablas temporales con relaciones válidas e inconsistentes y egresos de distintos orígenes; no ejecuta todas las acciones ni demuestra el estado de los datos históricos reales. En navegación local con roles 4 y 5 se comprobaron detalle y controles, consulta de egresos y comprobantes clasificados, ocultación de un egreso ambiguo, rechazo de un tratamiento de otro especialista y rechazo del médico externo ante una sucursal no asignada. El administrador pudo abrir ese tratamiento; el formulario de consulta no ofreció selector de sucursal. La prueba de sucursales y egresos usó registros controlados asociados a un paciente existente en la base de pruebas; el script informó que los retiró, aunque una comprobación independiente posterior falló por sintaxis.

La evidencia reduce el alcance pendiente de A2, pero no acredita por completo el aislamiento de todas las combinaciones históricas y de empresas en ejecución real, ni la invocación directa de todas las acciones de archivos. Las pruebas simuladas no ejecutan SQL. Siguen fuera del alcance la privacidad de las URL, la concurrencia y los demás hallazgos; tampoco se verificaron los datos o escritores externos de producción. La SPEC 110 no modificó pantallas, por lo que no requiere actualizar el manual por cambios adicionales de interfaz.

### Seguimiento — SPEC 109

Se añadió autorización en las acciones de Tratamientos con el rol, la empresa y las sucursales vigentes del usuario. El acceso al tratamiento se comprueba mediante su consulta inicial; pagos, egresos, recetas, consultas y sus archivos requieren acceso al tratamiento correspondiente. El listado y la búsqueda exigen una sucursal asignada y, para el rol 5, fuerzan el especialista de la sesión. El médico externo puede consultar sus egresos y comprobantes, pero no modificarlos ni acceder a los pagos del paciente. Las restricciones de operación por rol se aplican también en servidor.

Las consultas históricas se filtran por su propia empresa y sucursal, y los archivos de consulta exigen acceso a esa sucursal. Al crear una consulta se toman paciente, empresa y sucursal de la consulta inicial y se verifica que el podólogo esté activo en esa empresa y asignado a la sucursal; el formulario ya no permite seleccionar otra sucursal. Se ajustaron controles de egresos y manejo de errores de carga. Esto atiende el alcance de autorización de A2 y la consulta del rol vigente de A3 en este módulo; los hallazgos originales se conservan abajo como referencia histórica.

**Verificación:** `node --experimental-test-module-mocks --import tsx --test tests/treatment-access.test.ts` pasó con nueve pruebas: sesiones inválidas en las 27 acciones, vigencia, empresas, sucursales, especialistas, filtros manipulados, recursos hijos, roles, consultas y creación con datos derivados. También pasaron `npx tsc --noEmit` y ESLint de los archivos modificados. Las pruebas simulan la base de datos y las dependencias: no verifican SQL ni relaciones reales, solicitudes HTTP, navegación, ni revocaciones durante una operación en curso. No se comprobó la asignación efectiva de sucursales ni la consistencia de datos históricos en producción. Los controles de `proxy.ts`, otros módulos y la privacidad de las URL de archivos siguen fuera de este alcance; también permanecen los demás hallazgos de la auditoría salvo las partes identificadas expresamente aquí.

**Comprobación adicional:** con la sesión proporcionada se abrió en Chrome el listado de Tratamientos del servidor local, conectado a una base de pruebas. Las nueve pruebas, TypeScript y ESLint volvieron a pasar. La navegación comprobada se limita al listado con rol 4; no valida la interfaz del rol 5 ni las relaciones históricas reales. Queda pendiente comprobar la resolución de consultas con relaciones inconsistentes y el origen de los egresos antes de dar por verificado todo el aislamiento de recursos.

En la base de pruebas se consultó además el esquema de `Egresos` y se buscaron consultas iniciales cuyo `id_tratamiento` apunte a otro tratamiento: se encontraron cero casos. Esa ausencia no demuestra cómo se comportaría la autorización ante relaciones inconsistentes; tampoco se identificó en las columnas de `Egresos` un campo explícito que distinga la tabla referenciada.

### Seguimiento — SPEC 108

La SPEC 108 atiende A1 en las 27 acciones exportadas de Tratamientos: cada llamada verifica el JWT y consulta `dbo.users` para exigir un usuario activo y no eliminado antes del SQL de negocio o del consumo de inventario. Listado y búsqueda usan la empresa vigente de ese registro. Los hallazgos siguientes se conservan como evidencia del estado auditado originalmente.

La parte de A3 relativa a la vigencia del usuario y la empresa actual queda cubierta en estas acciones. Siguen pendientes la autorización por recurso, sucursal, especialista y operación de A2, la evaluación de cambios de rol y los controles de sesión en `proxy.ts` y otros módulos. Los datos de recursos procedentes de formularios no se validan por esta spec.

**Verificación:** `tests/treatment-access.test.ts` ejercita directamente las 27 acciones con dependencias simuladas: cookie ausente, JWT inválido o vencido, identidades inválidas, usuario inexistente, inactivo o eliminado y fallo de consulta. Comprueba ausencia de SQL de negocio y consumo tras el rechazo, además de sesiones válidas, contratos y consulta de vigencia por llamada. Pasaron las pruebas, `tsc --noEmit` y ESLint de los archivos modificados. Estas pruebas no sustituyen la verificación HTTP ni una prueba con base de datos real.

| Severidad | Cantidad | IDs |
|---|---|---|
| Alta | 3 | A1, A2, B1 |
| Media | 10 | A3, B2, B3, B4, B5, C1, C2, D1, D2, E1 |
| Baja | 1 | D3 |

La severidad expresa impacto potencial, no explotación demostrada. A1 y A2 describen capas distintas del mismo problema de autorización; sus impactos no deben sumarse. D1–D3 incluyen rendimiento y fiabilidad.

**Orden sugerido de atención**

1. A1–A3: sesión vigente y autorización por recurso en todas las acciones.
2. B1–B3: proteger pagos facturados, validar importes y transiciones clínicas en el servidor.
3. B4–B5: claves seguras ante concurrencia, operaciones atómicas y reintentos controlados.
4. C1–C2 y E1: procedencia y privacidad de archivos, y transporte SQL.
5. D1–D3: búsqueda acotada, carga de pestañas y manejo de fallos.

---

## Grupo A — Control de acceso y sesión

### A1 · ALTA · Lecturas y escrituras exportadas sin autenticar

- **Dónde:** `app/dashboard/tratamientos/actions.ts:133`, `:158`, `:239`, `:251`, `:263`, `:287`, `:395`, `:412`, `:449`, `:467`, `:541`, `:643`, `:704`, `:726`, `:762`, `:786`.
- **Qué pasa:** las acciones de detalle, antecedentes, fotos, pagos, recetas, egresos y consultas ejecutan SQL sin llamar a un verificador de sesión. Entre las escrituras están cambiar etapa, editar/borrar pagos, editar egresos, registrar archivos y crear consultas.
- **Impacto:** quien pueda invocar esas acciones y aportar un ID válido puede leer información clínica y financiera o modificarla sin un control propio de autenticación. La creación de consultas además dispara consumo de inventario con empresa, sucursal y usuario tomados del formulario (`:838-843`).
- **Límite de la evidencia:** `proxy.ts` exige JWT en `/dashboard`, pero eso no sustituye autenticar cada acción exportada. No se comprobó en ejecución el despacho de una acción desde una ruta pública ni se demuestra aquí acceso anónimo por HTTP; sí se demuestra que las acciones carecen de esa defensa y que cualquier sesión admitida en la ruta llega a ellas sin autorización adicional.
- **Corrección:** helper de acceso obligatorio antes de consultar o escribir, comprobando usuario vigente. Aplicarlo también a catálogos exportados. No depender de botones ocultos ni de la protección de la URL.
- **Verificación propuesta:** invocación directa sin cookie, token inválido y usuario inactivo debe fallar antes de ejecutar SQL de negocio, independientemente de la ruta de despacho.

### A2 · ALTA · Sin aislamiento de recursos; el especialista y la sucursal son parámetros del cliente

- **Dónde:** `actions.ts:23-30`, `:76-84`, `:158-222`, `:340-379`, `:596-635`, `:683-695`, `:786-843`; listado en `app/dashboard/tratamientos/page.tsx:23-27`.
- **Qué pasa:** listado y búsqueda filtran por la empresa del JWT, pero aceptan sucursal y especialista del cliente. El rol 5 puede omitir `id_especialista` o enviar otro; su restricción a tratamientos propios está en React. El detalle y las operaciones por ID no enlazan el recurso con empresa, sucursal autorizada o especialista. Incluso las altas que sí leen sesión (`createPagoTratamiento`, `createEgreso`) usan solo `id_user`, sin verificar el tratamiento destinatario.
- **Impacto:** una sesión válida puede consultar tratamientos ajenos, incluidos de otra empresa por ID, y registrar/modificar información sobre ellos. Un médico externo puede saltarse las restricciones financieras que oculta la interfaz. La creación de consultas acepta también paciente, podólogo y empresa arbitrarios sin verificar su relación.
- **Corrección:** resolver el contexto en servidor y enlazar tratamiento → consulta inicial → empresa/sucursal. Para pagos, egresos y archivos resolver primero su recurso padre. Derivar el especialista del usuario cuando sea rol 5 y definir permisos por operación; validar todas las relaciones del formulario. Confirmar la política de sucursales permitidas para cada rol.
- **Verificación propuesta:** matriz de dos empresas, sucursales autorizadas/no autorizadas y dos especialistas; rechazar IDs cruzados y comprobar que omitir filtros no amplíe el acceso.

### A3 · MEDIA · JWT de siete días sin comprobar vigencia del usuario

- **Dónde:** `actions.ts:15-21`; `app/actions/auth.ts:130` y `:259`.
- **Qué pasa:** el helper verifica firma y caducidad, devuelve el payload sin consultar `users` y no comprueba `status`. Las acciones que sí lo usan conservan el contexto del token tras desactivar, eliminar o cambiar de rol al usuario.
- **Impacto:** una sesión emitida previamente puede seguir operando hasta su expiración. El filtro de `proxy.ts` también usa el estatus del token, no el actual.
- **Corrección:** consultar por PK usuario activo/no eliminado y obtener rol y empresa actuales; rechazar ante fallo de consulta. Acortar JWT no sustituye la revocación efectiva. Usar como referencia el control actualizado de Nómina, no asumir que cualquier helper compartido ya relee la base.
- **Verificación propuesta:** emitir sesión, revocar usuario o cambiar rol/empresa y comprobar rechazo o aplicación inmediata del nuevo alcance.

---

## Grupo B — Integridad clínica, financiera y concurrencia

### B1 · ALTA · Los pagos facturados se pueden modificar o eliminar

- **Dónde:** `actions.ts:395-436`; `lib/billing/billableOperations.ts:313-325`, `:373-378`; `AccordionPagos.tsx:113-145`.
- **Qué pasa:** editar y borrar solo filtran por ID del pago. No comprueban `facturado`, `uuid_cfdi` ni que siga activo. La lectura del componente tampoco devuelve esos indicadores para bloquear controles. Facturación sí utiliza el importe y marca esos mismos pagos.
- **Impacto:** se puede cambiar importe/método o desactivar el respaldo local de un CFDI ya emitido, sin cancelar ni ajustar el comprobante. Esto permanece aun después de corregir el acceso de A1/A2.
- **Corrección:** rechazar mutaciones sobre pagos vinculados a comprobantes vigentes y coordinar este bloqueo con el flujo de timbrado. Verificar dentro de una transacción; definir ajustes/cancelaciones explícitos, no edición retroactiva.
- **Estado al 2026-11-28:** implementación de la SPEC 111 y pruebas realizadas; verificación integral aún pendiente por los límites descritos abajo. La reserva persistente coordina los escritores y el timbrado por tratamiento y tipo de pago; pagos inactivos, facturados o con UUID no admiten edición ni baja. Los intentos inciertos y las cancelaciones no confirmadas conservan el bloqueo. Tratamientos muestra el motivo y Facturación permite consultar intentos pendientes.
- **Evidencia en entorno de pruebas:** dos solicitudes completas concurrentes produjeron un solo CFDI Test por $2,500, coincidente con el pago capturado; su cancelación confirmada desde la interfaz liberó el pago. Se rechazaron solicitudes directas de edición y baja bloqueadas y se verificaron por separado los indicadores históricos y el estado inactivo. Una prueba de rechazo real del proveedor liberó la reserva solo tras un fallo definitivo. La recuperación ante pérdida de respuesta y el fallo de persistencia se simularon; otro proceso comprobó la reserva persistente tras terminar el proceso emisor. Detalle y comandos: `tests/spec111-procedimiento.md`.
- **Límites y pendientes:** no se probó una interrupción real de red, un reinicio del servidor de aplicación ni una respuesta pendiente real del proveedor. Los intentos `PREPARED` se muestran bloqueados, pero no tienen recuperación automatizada ni consulta de resultado. El intento de prueba `2c54daef-dafb-4adf-abe6-9649e716cebf` permanece `UNCERTAIN` y bloqueado por falta de evidencia concluyente. No cerrar el hallazgo como verificado integralmente hasta resolver los pendientes.

### B2 · MEDIA · Importes y catálogos sin validación de negocio en servidor

- **Dónde:** `actions.ts:340-379`, `:412-436`, `:596-635`, `:643-675`, `:786-823`.
- **Qué pasa:** los tipos TypeScript y las conversiones `Number`/`String` no validan la entrada en ejecución. No se exigen importes positivos/finitos, precisión o topes, referencias acotadas, métodos de pago activos ni tipos/etapas permitidos. Crear un egreso acepta cualquier tipo y editar permite cambiarlo. Las reglas de la base no se inspeccionaron.
- **Impacto:** solicitudes directas pueden intentar introducir importes negativos o inconsistentes y combinaciones que la UI no ofrece; su aceptación final depende de constraints de la base. No es evidencia de inyección SQL.
- **Corrección:** schemas de ejecución y comprobaciones referenciales; importes monetarios con precisión explícita y política de abonos/sobrepago. Derivar autor y fecha del servidor: `saveEgresoArchivo` hoy recibe ambos del cliente (`:726-748`).
- **Verificación propuesta:** rechazar negativos, no finitos, exceso de decimales, límites desbordados y catálogos inactivos, sin escrituras parciales.

### B3 · MEDIA · Etapas clínicas arbitrarias y avance aunque falle la receta

- **Dónde:** `actions.ts:251-260`, `:383-392`, `:786-843`; detalle `page.tsx:274-313`, `:377`, `:400`; `AccordionRecetas.tsx:145-149`.
- **Qué pasa:** `updateTratamientoStage` admite cualquier etapa sin transición, rol, estado previo ni requisitos. Las seis consultas para finalizar y la existencia de pago para crear consulta se comprueban solo en la UI; `hasPagoTipo2` solo acredita una fila activa, no que se cubra el total. Además, al cargar receta el `finally` avanza a etapa 3 para rol 5 en etapas 1/2 incluso si hubo error de formato, subida o guardado.
- **Impacto:** finalizar anticipadamente, reabrir por actualización directa, agregar consultas a tratamientos cerrados o avanzar sin receta. Dos clientes pueden sobrescribir etapas con información desactualizada.
- **Corrección:** comandos específicos con transiciones permitidas y requisitos bajo transacción; actualización condicionada al estado esperado. Avanzar por receta únicamente tras guardado exitoso. Confirmar si el requisito económico es primer abono o pago completo.
- **Verificación propuesta:** fallo de subida conserva etapa; transición inválida, tratamiento cerrado y finalización sin consultas elegibles deben rechazarse en servidor.

### B4 · MEDIA · Generación de IDs con MAX + 1 sin serialización

- **Dónde:** `actions.ts:352-354`, `:482`, `:612-613`, `:735-736`, `:806`, `:832`.
- **Qué pasa:** pagos, recetas, egresos, adjuntos, consultas y procesos calculan el próximo ID leyendo el máximo sin secuencia, identity ni bloqueo que reserve el valor.
- **Impacto:** dos solicitudes concurrentes pueden elegir el mismo ID. Con PK única una falla; sin esa garantía puede haber duplicados. No se verificaron constraints reales y no se afirma corrupción demostrada. Las tablas compartidas reciben también escrituras de otros módulos.
- **Corrección:** migrar coordinadamente todos los escritores de cada tabla a `IDENTITY`/`SEQUENCE`; si se conserva asignación manual, usar un asignador transaccional único y compatible con los demás escritores.
- **Verificación propuesta:** altas concurrentes con IDs distintos, incluyendo un escritor externo al módulo.

### B5 · MEDIA · Operaciones compuestas no atómicas y sin idempotencia

- **Dónde:** `actions.ts:474-499`, `:798-845`; `lib/inventory/consultationConsumption.ts:17-21`, `:46-78`; `EgresoArchivos.tsx:109-138`.
- **Qué pasa:** consulta y proceso se insertan por separado; si falla el segundo queda la consulta aunque se devuelva error. El consumo se ejecuta después, en otra transacción, y captura sus fallos sin propagarlos. Guardar receta y avisar se hace en dos consultas independientes. Adjuntar comprobante y avanzar egreso también son llamadas separadas; el avance reenvía monto y otros campos leídos anteriormente.
- **Impacto:** reintentar puede duplicar consultas o recetas, quedar consultas sin proceso/consumo, o adjuntos sin etapa actualizada. Un avance de egreso puede sobrescribir una edición financiera concurrente con valores antiguos.
- **Corrección:** transacción para escrituras locales relacionadas, clave de idempotencia por operación y comando exclusivo para cambiar etapa del egreso. Si el consumo debe seguir siendo best effort, registrar un pendiente durable, observable y reintentable sin duplicarlo. Para Cloudinary usar compensación/limpieza, no mantener una transacción SQL durante la subida.
- **Verificación propuesta:** fallos entre pasos, respuesta perdida y reintentos; una sola operación lógica, estado consistente y consumo recuperable.

---

## Grupo C — Archivos y privacidad

### C1 · MEDIA · Las acciones aceptan enlaces y metadatos sin acreditar una subida

- **Dónde:** `actions.ts:467-489`, `:726-748`; `AccordionRecetas.tsx:259`; `EgresoArchivos.tsx:252`.
- **Qué pasa:** guardar receta acepta `ruta`, `tipo` y fecha arbitrarios; adjuntar a egreso acepta URL, autor y fecha del cliente. No verifican un identificador de subida asociado al usuario/recurso. El enlace se guarda y se presenta para abrir o copiar.
- **Impacto:** pueden registrarse evidencias falsas o enlaces a sitios externos y suplantarse autor/fecha del adjunto. El endpoint de subida endurecido no lo evita, porque estas acciones pueden llamarse sin pasar por él. No se demuestra XSS: no se presupone que React permita esquemas peligrosos.
- **Corrección:** registrar en servidor el ID del activo subido, propietario y destino; consumirlo al adjuntar. Como defensa adicional validar HTTPS, cuenta/carpeta exacta y tipo permitido. Obtener fecha/autor del servidor.
- **Verificación propuesta:** URL de otra cuenta, host externo, activo de otro usuario y metadatos falsificados rechazados.

### C2 · MEDIA · Recetas en almacenamiento sin acceso autenticado configurado

- **Dónde:** `app/api/upload/route.ts:152-163`; `AccordionRecetas.tsx:121-140`, `:54-66`.
- **Qué pasa:** se sube con `resource_type: "auto"` y se devuelve `secure_url`, sin configurar entrega autenticada ni expiración. La receta comparte esa URL en el texto para copiar. Proteger la subida no protege la descarga.
- **Impacto:** bajo la entrega pública habitual del proveedor, quien obtenga la URL conserva acceso al documento clínico fuera de la sesión. UUID aleatorio dificulta adivinarlo, pero no revoca un enlace compartido. No se verificaron restricciones de entrega de la cuenta, en particular para PDF.
- **Corrección:** almacenamiento privado y descarga autorizada por recurso, con enlaces de corta duración y política explícita de compartición/retención. Revisar también fotos clínicas y comprobantes, cuyas URLs se exponen desde el módulo.
- **Verificación propuesta:** descarga sin sesión y enlace expirado rechazados; acceso autorizado funcional para los formatos admitidos.

---

## Grupo D — Optimización y fiabilidad de la interfaz

### D1 · MEDIA · Búsqueda sin límite y consultas correlacionadas

- **Dónde:** `actions.ts:31-69`, `:85-129`; `app/dashboard/tratamientos/page.tsx:49-58`.
- **Qué pasa:** listado inicial tiene `TOP 15`, búsqueda no tiene paginación ni límite ni longitud mínima/máxima en servidor. Acepta cadena vacía o `%`; `LIKE '%' + @q + '%'` busca sobre expresiones de nombre y otros campos. Cada fila calcula un conteo correlacionado; el listado también busca el último egreso.
- **Impacto:** búsquedas amplias aumentan trabajo SQL, transferencia y renderizado; los 15 iniciales tampoco permiten recorrer el resto sin buscar. No se midieron tiempos ni se inspeccionaron índices/planes: la magnitud del costo queda pendiente.
- **Corrección:** tamaño máximo y cursor estable `(created_at, id_tratamiento)`, normalizar y acotar término en servidor, definir tratamiento de comodines. Medir plan real antes de cambiar índices o agregaciones. Evaluar índices de consultas por tratamiento, egresos por referencia/fecha y pagos por tratamiento/tipo/estatus, según cardinalidad y planes existentes.
- **Verificación propuesta:** límites efectivos con términos vacíos/comodines y medición de lecturas lógicas, duración y tamaño de respuesta con datos representativos.

### D2 · MEDIA · Pestañas ocultas montadas y lectura duplicada de consultas

- **Dónde:** detalle `page.tsx:127-143`, `:334-362`; `AccordionConsultas.tsx:35`; `AccordionPagos.tsx:67-79`; `AccordionEgresos.tsx:50`; `AccordionRecetas.tsx:85`.
- **Qué pasa:** `hidden` conserva montados los componentes y ejecuta sus efectos aunque no se abra la pestaña. El padre descarga todas las consultas para contar y la pestaña las solicita otra vez. Catálogos se vuelven a pedir en cada montaje.
- **Impacto:** carga inicial con peticiones innecesarias y transferencia duplicada de datos clínicos. `Promise.all` en el cliente no garantiza que el transporte de server actions las ejecute simultáneamente.
- **Corrección:** cargar pestañas al primer acceso conservando su estado; usar una consulta resumen autorizada para contador/existencia de pago o compartir los datos entre padre e hijo. Cachear solo catálogos apropiados, respetando alcance y mecanismos de invalidación.
- **Verificación propuesta:** abrir detalle sin navegar pestañas no carga sus datos; Consultas se lee una sola vez y las mutaciones invalidan el resumen.

### D3 · BAJA · Errores y respuestas tardías pueden dejar estados engañosos

- **Dónde:** `app/dashboard/tratamientos/page.tsx:49-64`; `AccordionPagos.tsx:67-79`; `AccordionRecetas.tsx:85-90`; detalle `page.tsx:127-146`.
- **Qué pasa:** varios efectos no tienen `catch/finally`, de modo que un rechazo deja el indicador de carga activo. La búsqueda no identifica la solicitud vigente: si cambia sucursal o se lanzan dos búsquedas, una respuesta anterior puede reemplazar los resultados nuevos. La carga del detalle tampoco descarta respuestas del ID anterior.
- **Impacto:** bloqueos visuales o presentación de resultados que ya no corresponden al contexto seleccionado; no constituye por sí mismo una fuga entre empresas.
- **Corrección:** manejar rechazo, restablecer carga en `finally` y descartar respuestas obsoletas con identificador de solicitud o limpieza del efecto. Ofrecer reintento y reiniciar estado al cambiar recurso.
- **Verificación propuesta:** respuestas invertidas, cambio rápido de sucursal/ID y rechazo de cada carga no dejan resultados antiguos ni carga permanente.

---

## Grupo E — Infraestructura compartida

### E1 · MEDIA · Conexión SQL sin exigir cifrado ni validar certificado

- **Dónde:** `database/connection.ts:24-30`.
- **Qué pasa:** configura `encrypt: false`, `trustServerCertificate: true` y mínimo TLSv1. Afecta a antecedentes, diagnósticos, recetas y pagos. Ya estaba identificado en Nómina; es el mismo riesgo compartido, no otra falla independiente.
- **Impacto:** la aplicación no exige confidencialidad/autenticidad del transporte. La exposición efectiva depende de si SQL Server fuerza cifrado y de la topología, aspectos no verificados. No se afirma que todo tráfico real viaje en claro.
- **Corrección:** exigir cifrado, mínimo TLS 1.2 y certificado válido, comprobando compatibilidad del entorno antes del despliegue.
- **Verificación propuesta:** negociación cifrada y rechazo de certificados no válidos en un entorno representativo.

## Lo que está bien

- Los valores de entrada revisados se enlazan mediante `queryParams`; el filtro interpolado del especialista es texto fijo del servidor. No se encontró concatenación de entrada del usuario como SQL ejecutable.
- Listado y búsqueda sí filtran por empresa del token; es una defensa parcial útil que debe extenderse al detalle y escrituras.
- `/api/upload` ya comprueba JWT y usuario activo/no eliminado, limita a 5 MiB, restringe carpetas, inspecciona firmas de archivo, genera UUID y desactiva sobrescritura. No se repite el hallazgo antiguo de subida anónima de Nómina.
- El listado inicial limita a 15 registros y las fotos de consultas se solicitan al abrirlas.
- El borrado de egresos conserva fecha y usuario; falta autorización por recurso y una bitácora equivalente para otras mutaciones.

## Lo que no cubrió esta auditoría

- No hubo pruebas HTTP, navegación, concurrencia real, consultas SQL, inspección de PK/FK/checks/triggers/índices, planes de ejecución ni benchmarks. Las verificaciones propuestas no se han ejecutado.
- No se revisó en profundidad todo el módulo de facturación, el algoritmo de stock, Nómina ni los otros escritores de las tablas compartidas. Se siguieron solo las dependencias necesarias para sustentar estos hallazgos.
- No se auditó configuración efectiva de Cloudinary, permisos de infraestructura, secretos, dependencias ni TLS negociado en producción.
- No se evaluó la corrección médica de los tratamientos ni se presume una política definitiva de roles, cobro o transición: hay que confirmar esas reglas al implementar los controles.
- Se conservaron los cambios locales existentes. La revisión del documento fue de coherencia con el código y referencias; no corresponde ejecutar pruebas de aplicación para un cambio exclusivamente documental.
