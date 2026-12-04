# Auditoría integral · Cuentas Claras

Fecha: 01/12/2026 · Versión auditada: commit `07bda84` (rama `etapa-1/spike-base-local`) · Estado: **hallazgos presentados; correcciones pendientes de aprobación**

No se modificó código de la app durante la auditoría.

## Cómo se auditó

| Método | Alcance | Resultado |
|---|---|---|
| Pruebas automáticas del proyecto | Todos los módulos | **110 de 110 pasan** |
| Escenario combinado de auditoría (prueba aparte, fuera del repositorio) | Ejemplo + dólares + cambio de moneda + presupuesto + metas + reglas + recurrentes + Monotributo, todo junto | **26 verificaciones pasan** y dejaron 9 hallazgos |
| Revisión de código | Conexiones externas, almacenamiento local, auditoría de acciones | Ver §3 |
| Navegador (vista previa, tamaño celular) | Recorridos de cada módulo | Hecho durante el desarrollo de cada paso |
| Celular real | Android | Persistencia confirmada por Pamela (capturas del 30/11). **iPhone sin probar** |

---

## 1. Auditoría funcional

| Área | Estado | Evidencia |
|---|---|---|
| Ingresos y gastos | ✅ Funciona | Partida doble validada por moneda; doble toque bloqueado; texto, voz, QR e importación entran por el mismo camino |
| Cuentas y saldos | ✅ Funciona | Saldo = suma de asientos (una sola fuente); archivar exige saldo 0 |
| Pesos y dólares | ✅ Funciona | Cotización fija por operación; compra y venta como "cambio"; dólares nunca se suman al disponible en pesos |
| Tarjetas y cuotas | ✅ Funciona · ⚠ con límites | Resumen, pago parcial, anulación del pago, cuotas nuevas y en curso verificados. Solo tarjetas en pesos (H-08) |
| Presupuestos | ✅ Funciona | Arrastre positivo y negativo en varios meses; historial estable al editar |
| Categorías y reglas | ✅ Funciona | Prioridades verificadas; nada se aprende ni se reescribe sin confirmar |
| Pagos recurrentes | ✅ Funciona | Mensual, anual, tarjeta sin doble conteo, cuotas, descartes |
| Metas de ahorro | ✅ Funciona | Aportes, retiros, proyección; lo apartado se descuenta del disponible |
| Monotributo | ✅ Funciona | Tabla de ARCA versionada (vigente desde el 1/08/2026); cobros en USD convertidos |
| Asistente | ✅ Funciona · ⚠ incompleto | Responde las 8 preguntas sugeridas con citas; no cubre dólares (H-07) |
| Exportar, copia de seguridad y restauración | ✅ Funciona | El CSV incluye todas las operaciones del período; restaurar valida el archivo y vuelve atrás si falla |
| Funcionamiento sin conexión | ⚠ **Sin verificar en un dispositivo** | El service worker no se pudo registrar en el navegador de vista previa; falta probarlo en el celular con HTTPS real (H-10) |

## 2. Auditoría de datos

| Verificación | Resultado | Cómo se comprobó |
|---|---|---|
| Cada operación suma 0 en cada moneda | ✅ | Consulta sobre todas las operaciones del escenario combinado: 0 desbalanceadas |
| La base entera suma 0 por moneda | ✅ | ARS = 0 y USD = 0 |
| Sin asientos huérfanos, operaciones vacías ni referencias rotas | ✅ | `PRAGMA foreign_key_check` vacío; 0 huérfanos |
| Cuentas propias solo con asientos de su moneda | ✅ | 0 casos |
| Todo gasto o ingreso en USD tiene cotización | ✅ | 0 sin cotización |
| Saldos consistentes con el detalle | ✅ | Saldo mostrado = suma de asientos de la cuenta |
| Cálculos determinísticos | ✅ | Disponible, gastos, presupuesto, metas, recurrentes, Monotributo y proyección dan idéntico resultado en dos corridas. Las únicas lecturas del reloj son la fecha de creación y la auditoría; los cálculos reciben "hoy" como dato |
| Sin duplicados | ⚠ Parcial | La importación concilia (mismo importe ±3 días) y el QR avisa; **la carga a mano no avisa** (H-05) |
| Historial conservado | ⚠ Parcial | La cotización queda fija y editar un presupuesto no toca meses anteriores. Pero **anular borra la operación** (H-01) y **cambiar el día de cierre recalcula resúmenes pasados** (H-02) |
| Rastreable hasta su origen | ⚠ Parcial | Toda operación tiene origen (manual, texto, voz, QR, importación, vencimiento) y queda en la auditoría. Falta la referencia estructurada al archivo o comprobante (H-03) y algunas acciones no se auditan (H-04) |

## 3. Auditoría de privacidad

### Qué sale del dispositivo

| Qué | Cuándo | A dónde | Estado |
|---|---|---|---|
| **Audio del dictado** | Solo al tocar 🎤 | Al servicio de reconocimiento de voz del navegador. En Chrome lo procesa Google | Avisado en la pantalla. Escribir no envía nada |
| Apertura de la página de ARCA | Solo si se toca "Ver en ARCA" en Monotributo | arca.gob.ar (el navegador abre el enlace) | No envía datos de la app |
| Nada más | — | — | **Sin analytics, sin publicidad, sin cuentas de usuario, sin servidor de datos.** El código no hace pedidos a internet: no hay `fetch` a sitios externos, el service worker solo atiende archivos del mismo sitio, el QR se lee en el teléfono (lector del navegador o jsQR) y no se consulta a ARCA |

Fuera de la app, sin datos del usuario:
- **nip.io:** el enlace de prueba consulta un DNS público que traduce el nombre a la IP local. Es solo para probar en el celular, no es parte del producto.
- **Telemetría del CLI de Next.js:** anónima, en la PC de desarrollo. No toca datos del usuario. Se puede apagar con `npx next telemetry disable`.
- **GitHub:** el repositorio privado contiene código y datos de ejemplo ficticios. El certificado de prueba (`web/.certs`) y las copias no se suben.

### Qué queda guardado en el teléfono

| Dónde | Qué | Cifrado |
|---|---|---|
| OPFS · `.cuentas-claras/` | Base SQLite completa: cuentas, movimientos, vencimientos, cotizaciones, presupuestos, reglas, metas, preferencias y registro de auditoría | No (lo protege el aislamiento del navegador por sitio) |
| OPFS · `respaldo-automatico.sqlite3` y `.json` | Copia automática completa y su resumen (fecha, cantidad de cuentas y de movimientos) | No |
| Cache Storage · `cc-v1` | Archivos de la app (código, SQLite, íconos). Sin datos personales | — |
| Descargas (solo si la persona las pide) | CSV de movimientos y copia `.sqlite3` | **No** (la app lo avisa) |

No se guardan claves bancarias, claves fiscales, números de tarjeta ni credenciales de ningún tipo.

---

## 4. Errores y hallazgos

Severidad: **Alta** = puede llevar a números equivocados o pérdida de información; **Media** = confunde o deja un hueco de trazabilidad; **Baja** = mejora.

| ID | Hallazgo | Severidad | Cómo se reprodujo |
|---|---|---|---|
| H-01 | **Anular elimina físicamente la operación.** El rastro queda solo como texto en la auditoría; no hay papelera ni "deshacer" | Media | Registrar un gasto, anularlo: la operación desaparece de la base; queda una fila `anular_operacion` con la copia en JSON |
| H-02 | **Cambiar el día de cierre de una tarjeta recalcula resúmenes ya cerrados.** Un resumen pasado puede cambiar de importe | Alta | Escenario combinado: cambiar Visa de cierre 26 a 20 cambia el importe del resumen de noviembre |
| H-03 | **Importados (CSV) y escaneados (QR) no guardan una referencia estructurada a su origen** (archivo y fila; CUIT, tipo y número de comprobante). Solo quedan en la descripción | Media | Revisión del esquema: no hay columna de referencia |
| H-04 | **Acciones que no quedan auditadas:** cargar o borrar cotizaciones, descartar recurrentes, marcar como revisado, elegir categoría de Monotributo | Media | Escenario combinado: esas acciones no generan fila en `auditoria` |
| H-05 | **Sin aviso de posible duplicado al registrar a mano** (sí lo hay al importar y al escanear) | Media | Dos gastos idénticos el mismo día se aceptan sin advertencia |
| H-06 | **Se puede archivar una cuenta que es la cuenta de pago de vencimientos pendientes**; al pagarlos se sigue proponiendo la archivada | Baja | Crear vencimiento con cuenta de pago, archivar la cuenta (saldo 0) |
| H-07 | **El asistente no responde por los dólares** ("¿cuánto tengo en dólares?" contesta con el disponible en pesos) | Media | Escenario combinado |
| H-08 | **Tarjetas solo en pesos:** los consumos en dólares de la tarjeta (saldo en USD del resumen) no se pueden registrar como tales | Media | Limitación de diseño: el alta de tarjeta no ofrece moneda y `registrarCambio` excluye tarjetas |
| H-09 | **Aplicar una regla a movimientos anteriores cambia el "gastado" de presupuestos de meses pasados** sin avisarlo en esa pantalla | Baja | Escenario combinado: regla "service" → Súper, aplicada a anteriores, cambia noviembre |
| H-10 | **Uso sin conexión sin verificar en un dispositivo real.** Además, Safari en iPhone puede borrar los datos de sitios **no instalados** después de varios días sin uso | Alta (riesgo) | El navegador de vista previa rechaza registrar el service worker. El riesgo de Safari es una política conocida del navegador, no algo observado en la app |
| H-11 | Las fuentes Inter y Fraunces se nombran pero no se cargan: en teléfonos que no las tienen, se usan las del sistema | Baja | Revisión de `globals.css` y `layout.tsx` |

Observaciones que no son errores de la app:
- El navegador de vista previa borró la base varias veces **al abrir un sitio externo en la misma pestaña** (GitHub, Gasti). En el celular los datos persistieron.
- La copia automática se probó borrando la base a mano: recuperó todo.

---

## 5. Plan de corrección propuesto (requiere aprobación)

Ordenado por severidad y por cuánto protege los datos. Cada punto se cierra con pruebas automáticas nuevas y sin romper las 110 existentes.

| # | Corrige | Propuesta | Esfuerzo |
|---|---|---|---|
| 1 | H-02 | Guardar el día de cierre y de vencimiento **con vigencia desde una fecha** (historial de cambios de la tarjeta), para que los resúmenes cerrados no cambien. Migración v4 sin perder datos | Medio |
| 2 | H-10 | Probar en Android e iPhone con HTTPS real: instalar como app, usar sin conexión, persistencia después de varios días. Requiere publicar en un hosting de prueba: **necesita tu aprobación** (Vercel Hobby, uso personal no comercial, o el proveedor que elijas). En la app: recomendar instalarla en iPhone y recordar la copia de seguridad si pasan muchos días sin una | Bajo en código; publicar requiere aprobación |
| 3 | H-01 | **Anular sin borrar:** marcar la operación como anulada (deja de contar en saldos y reportes, se ve tachada y se puede restaurar). Migración v4 | Medio |
| 4 | H-05 | Aviso de posible duplicado al registrar a mano (mismo importe, cuenta y ±3 días), reutilizando la conciliación existente | Bajo |
| 5 | H-03 | Columna de referencia de origen: archivo y fila para CSV; CUIT, tipo, punto de venta y número para QR (con detección de "esta factura ya la cargaste") | Bajo |
| 6 | H-04 | Auditar las acciones faltantes | Bajo |
| 7 | H-07 | Preguntas del asistente sobre dólares y cotizaciones | Bajo |
| 8 | H-09 | Avisar, antes de aplicar una regla a anteriores, qué meses de presupuesto cambian | Bajo |
| 9 | H-06 | Al archivar una cuenta con vencimientos que la usan, pedir que se elija otra cuenta de pago | Bajo |
| 10 | Prevención | Sumar el escenario combinado de esta auditoría como prueba permanente del proyecto | Bajo |
| — | H-08 | Tarjetas con saldo en dólares: es una función nueva, no una corrección. Va a la lista de pendientes | Alto |
| — | H-11 | Cargar las fuentes desde el propio sitio (sin pedidos externos) | Bajo |

Los puntos 1 y 3 comparten una única migración v4.

---

## 6. Diseño del asistente financiero

**Objetivo:** que pueda consultar toda la información y explicar la situación económica, sin inventar números y sin dar asesoramiento.

**Principio:** el modelo de lenguaje **nunca calcula ni lee la base**. Elige qué consultar, llama a herramientas determinísticas que corren en el teléfono y redacta con sus resultados.

### Herramientas (sobre funciones que ya existen y están probadas)

| Herramienta | Usa | Devuelve |
|---|---|---|
| `disponible_real(dias)` | `disponibleReal` | Saldos, vencimientos, resúmenes, apartado para metas, dólares |
| `gastos(periodo, categoria?)` | `gastosPorCategoria`, consulta de gastos | Totales y movimientos que los componen |
| `buscar_movimientos(texto, periodo)` | `movimientos` + filtro | Lista con id, fecha, importe, moneda |
| `presupuesto(mes)` | `estadoPresupuesto` | Por categoría: asignado, arrastre, gastado, disponible |
| `metas()` | `estadoMetas` | Avance, falta, aporte necesario, fecha estimada |
| `tarjetas()` | `resumenTarjetas`, `aPagarHasta` | Deuda, resúmenes, cuotas futuras |
| `vencimientos(dias)` | `compromisosPendientes` | Lista con fechas e importes |
| `monotributo()` | `semaforo` | Cobrado en 12 meses, tope, margen, fuente de ARCA |
| `dolares()` | Saldos USD + `cotizacionVigente` | Saldos y equivalente informativo |
| `recurrentes()` | `detectarRecurrentes` | Sugerencias |
| `proyeccion()` | `proyeccionCierre` | Cierre de mes estimado |

### Dos modos

1. **Local (ya existe, siempre disponible, sin internet):** el asistente de reglas actual, ampliado con las herramientas de arriba y preguntas nuevas (dólares, proyección, recurrentes). Es el modo por defecto.
2. **Con IA (opcional, lo activa la persona):** Claude Haiku 5.5.
   - **Clave fuera de la app:** un intermediario chico guarda la clave del servicio. Nunca va en el teléfono. Necesita un servidor: en la prueba, en la PC; para usuarios, un hosting que hay que aprobar.
   - **Minimización:** al modelo solo viajan la pregunta y los resultados de las herramientas que pidió, no la base. Opción para ocultar los nombres de comercios.
   - **Verificación:** cada número de la respuesta se compara con los resultados de las herramientas. Si alguno no coincide, se descarta la respuesta y se usa el modo local.
   - **Citas obligatorias:** cada cifra enlaza al movimiento o reporte de donde sale, igual que hoy.
   - **Límites:** sin recomendaciones de inversión ni asesoramiento contable o impositivo; lo mantiene un filtro previo, como el actual.
   - **Explicar la situación:** "informe del mes" redactado a partir de hechos ya calculados (ingresos, gastos por categoría, presupuesto, metas, deuda, Monotributo, dólares), cada uno citado.
   - **Costo estimado:** unos 3.000 tokens de entrada y 400 de salida por pregunta. A la tarifa oficial de Haiku 5.5 (USD 0,10 por millón de entrada y 0,50 por millón de salida), da **≈ USD 0,0005 por pregunta**. 100 preguntas por mes cuestan unos USD 0,05 por usuario. La prueba con tope de USD 5 ya está aprobada.
   - **Privacidad:** se avisa en cada activación que las preguntas y los resultados viajan a Anthropic. Antes de ofrecerlo a otras personas hay que revisar la política de datos del proveedor, que todavía no se leyó.

---

## 7. Informe final

### Funciones terminadas
- Núcleo contable de partida doble por moneda, con auditoría.
- Cuentas, billeteras, efectivo y préstamos, en pesos y en dólares.
- Tarjetas en pesos con resúmenes, pagos y cuotas (nuevas y en curso).
- Disponible real y proyección de cierre de mes.
- Registro manual, por texto, por voz y por QR de factura de ARCA.
- Importación CSV con conciliación.
- Bandeja de revisión, reglas que aprenden y detección de pagos recurrentes.
- Vencimientos, presupuesto flexible y metas de ahorro.
- Semáforo de Monotributo y asistente local con citas.
- Exportación a Excel, resumen en PDF, copia de seguridad, restauración y copia automática.
- App instalable y aviso de otra pestaña.

### Errores encontrados
H-01 a H-11 (§4). Ninguno rompe la partida doble ni los saldos actuales. El más importante es **H-02**, porque un resumen ya cerrado puede cambiar.

### Funciones pendientes
- Uso sin conexión e instalación verificados en el celular (H-10).
- Tarjetas con saldo en dólares (H-08).
- Lectura de tickets y resúmenes en PDF con IA (aprobada la prueba, no implementada).
- Asistente con IA (§6).
- Sincronización con Mercado Pago y gastos compartidos: requieren servidor.
- Prueba de aceptación de la Etapa 1: un mes real en menos de 10 minutos por semana.
- Búsqueda de la marca en el INPI.

### Riesgos técnicos
1. **Pérdida de datos locales:** si se borran los datos del navegador, o en iPhone por la política de Safari, se pierde todo. Hoy lo mitigan la copia automática, el almacenamiento persistente y la copia descargable. Para mitigarlo de verdad hacen falta instalar la app y, más adelante, una copia cifrada opcional en la nube.
2. **Una sola conexión a la base:** SQLite en el teléfono admite una pestaña por vez. Ya está resuelto con el aviso y la activación automática.
3. **Migraciones:** cada cambio de esquema toca datos reales. La v3 se probó sobre una base v2 con datos; las próximas tienen que seguir el mismo procedimiento.
4. **Cambios de tablas oficiales:** cuando ARCA publique la próxima tabla de Monotributo hay que cargarla y citar su fuente.
5. **Dependencia del navegador:** el dictado depende de la API de voz del navegador (en Chrome, Google), y el modo sin conexión del service worker.
6. **El navegador de vista previa** borra datos al visitar sitios externos. Solo afecta las pruebas de desarrollo, no a la app.

### Mejoras prioritarias
Las del plan de corrección (§5), en este orden: **1 (H-02) → 2 (prueba real en el celular) → 3 (anular sin borrar) → 4 a 10**.

### Próximo módulo recomendado
**Primero las correcciones (§5), después el asistente financiero (§6).** Motivos:
- El asistente se apoya en las mismas herramientas determinísticas que ya están probadas, así que da valor rápido.
- Arranca en modo local, sin internet ni costo, y suma la IA solo si la prueba aprobada confirma calidad y costo.
- Es la pieza que convierte todos los módulos en una explicación de la situación económica, que es lo que pediste.

La ampliación del benchmark internacional que pediste en paralelo puede cambiar esta prioridad. Conviene decidir el próximo módulo con sus resultados a la vista.
