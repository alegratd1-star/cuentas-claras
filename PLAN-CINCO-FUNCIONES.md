# Plan de implementación · Cinco funciones prioritarias

Fecha: 30/11/2026 · Estado: **implementado (01/12/2026)** · Rama base: `etapa-1/spike-base-local`

## Avance
- **Paso 1 · Dólares y multimoneda — hecho (30/11/2026).**
  - Migración v3 con todas las tablas del plan (reconstrucción segura de `operaciones` con claves foráneas apagadas solo durante la migración y verificación de integridad).
  - Partida doble por moneda; cotización fija en cada operación; compra y venta de dólares como "cambio".
  - Cotizaciones manuales (oficial, MEP, blue) con tipo preferido.
  - Cuentas en dólares; gastos, ingresos, vencimientos e importación en USD.
  - Reportes, Monotributo y asistente convierten con la cotización guardada.
  - Exportación con columnas Moneda y Cotización al final.
  - 15 pruebas nuevas, incluida la migración desde una base v2 con datos; 73 en total.
  - Verificado en el navegador: alta de cuenta en USD, cotización, gasto en USD, compra de dólares y bloque "Tus dólares" separado del disponible.
- **Paso 2 · Reglas de categorización — hecho (30/11/2026).**
  - `claveComercio()` compartida (la usarán los recurrentes).
  - Un único `categorizar()` con prioridad CUIT > exacta por cuenta > exacta > contiene más larga > palabras clave.
  - Lo usan la importación (gastos e ingresos), el registro por texto y voz, y el QR (por CUIT del emisor).
  - Al corregir una categoría se propone la regla con palabra clave editable, "que contenga" o "exacta" y opción "solo para esta cuenta". Se crea solo si se confirma.
  - Después ofrece corregir los anteriores que coinciden: elegidos uno por uno, auditado.
  - Pantalla de reglas para cambiar la categoría, pausar, borrar o agregar a mano.
  - 11 pruebas nuevas; 84 en total.
- **Paso 3 · Pagos recurrentes — hecho (30/11/2026).**
  - Detección local sobre los gastos de los últimos dos años, agrupados por la clave de comercio de las reglas y por cuenta.
  - Frecuencia semanal, mensual o anual; mínimo 3 veces (2 en las anuales); importe con variación de hasta 15 %; que siga vigente.
  - Excluye lo que ya es un vencimiento, lo descartado y las compras en cuotas registradas.
  - Sugerencias en Vencimientos:
    - con cuenta o efectivo → "Agregar" (nombre, importe y fecha editables) o "No es recurrente";
    - con tarjeta → suscripción informativa, sin vencimiento;
    - "cuota 3/12" → sugiere cargar cuotas en curso.
  - Nada se crea sin confirmar; lo confirmado no se vuelve a sugerir aunque se le cambie el nombre.
  - 10 pruebas nuevas; 94 en total.
- **Paso 4 · Presupuesto flexible — hecho (30/11/2026).**
  - Presupuesto mensual por categoría que vale desde su mes hasta que se cambie; editar un mes no toca los anteriores.
  - Saldo acumulable opcional: lo que sobra y, si se elige, también lo que falta.
  - Gastado con los dólares a su cotización guardada y las cuotas por el total.
  - Pantalla con navegación por meses, barras por categoría (verde, amarillo o rojo), gastos sin presupuesto e historial de 6 meses.
  - Tarjeta en Inicio; el asistente responde "¿Cómo voy con el presupuesto?" con citas.
  - 8 pruebas nuevas; 102 en total.
- **Paso 5 · Metas de ahorro — hecho (01/12/2026).**
  - Metas en pesos o dólares con objetivo, fecha deseada opcional e ícono.
  - Aportes y retiros (no se puede retirar más de lo juntado), avance y porcentaje; se marca lograda al llegar y se reabre si sube el objetivo.
  - Proyección: aporte mensual necesario según la fecha y fecha probable según el ritmo de los últimos 3 meses.
  - Lo apartado se descuenta del disponible real como línea propia; en dólares, de los dólares. Archivar libera lo apartado y conserva el historial.
  - Pantalla de metas, tarjeta en Inicio y pregunta del asistente con citas.
  - 8 pruebas nuevas; 110 en total.

**Las cinco funciones están implementadas.** Pendiente: probarlas en el celular con datos reales.

Las cinco funcionan en el teléfono, sin servidor, sin servicios pagos y sin IA externa: todo se resuelve con reglas y cálculos locales sobre la base SQLite del dispositivo.

---

## 0. Punto de partida (revisión del código actual)

| Hallazgo | Dónde | Consecuencia |
|---|---|---|
| `cuentas.moneda` ya admite `ARS`/`USD`, pero no hay pantalla para crear cuentas en dólares | `core/esquema.ts`, `core/libro.ts` | La base está a medio camino: no hay que inventar el concepto, sí completarlo |
| La partida doble exige **una sola moneda por operación** | `registrarOperacion` en `core/libro.ts` | Un gasto en dólares fallaría (las categorías son "en pesos") y comprar dólares es imposible |
| El disponible real, el catálogo y el formato de importes suponen pesos | `core/panel.ts`, `worker/base.worker.ts`, `lib/formato.ts`, `core/asistente.ts` | Hay que separar por moneda sin cambiar el comportamiento en pesos |
| La categorización es una tabla fija de palabras | `core/texto.ts` (`categoriaDeGastoMencionada`), usada por `importar.ts`, `asistente.ts` y el registro por texto | Las reglas aprendidas deben entrar **por el mismo punto**, no en paralelo |
| Ya existen: bandeja de revisión, `cambiarCategoria`, vencimientos (`crearCompromiso`), migraciones ordenadas, auditoría y copia automática | `core/libro.ts`, `core/esquema.ts`, worker | Se reutilizan tal cual |
| El `CHECK` de `operaciones.tipo` no admite un tipo nuevo | `core/esquema.ts` | Agregar "cambio de moneda" requiere reconstruir esa tabla en una migración (con cuidado, ver §3) |

---

## 1. Componentes que se reutilizan (sin duplicar)

| Componente existente | Se reutiliza para |
|---|---|
| `registrarOperacion` (validación de partida doble, auditoría, transacciones) | Gastos e ingresos en USD y compra/venta de dólares. Se **amplía** la validación: cuadra **por moneda** |
| `registrarTransferencia` | Compra/venta de dólares: una transferencia entre una cuenta en pesos y otra en dólares pide la cotización y se graba como "cambio" |
| `saldosPorCuenta`, `disponibleReal` | Saldos por moneda; el disponible en pesos no cambia. Se suma el bloque en dólares y lo apartado para metas |
| `normalizar` (`core/texto.ts`) | Clave de comercio común para reglas y recurrentes (una sola función, ver §4) |
| `categoriaDeGastoMencionada` | Pasa a ser el **último recurso** dentro de un único `categorizar()` |
| Bandeja de revisión + `cambiarCategoria` | Momento de aprender: al confirmar una corrección se ofrece crear la regla |
| `crearCompromiso` y pantalla Vencimientos | Las sugerencias de recurrentes confirmadas se graban como vencimientos comunes |
| Sistema de migraciones, copia automática (`MUTANTES`), Web Locks | Esquema v3, respaldo de las tablas nuevas, sin cambios de arquitectura |
| Componentes de UI (`Hoja`, `Tarjeta`, `Selector`, `MensajeError`, envío único) | Todas las pantallas nuevas |
| Asistente con citas | Se le suman preguntas ("¿cómo voy con el presupuesto?", "¿cuánto me falta para la meta?") reutilizando las consultas nuevas |

---

## 2. Pantallas nuevas y cambios en las existentes

**Nuevas (3):**
1. **Presupuesto** (`#presupuesto`): mes actual por categoría (asignado, acumulado, gastado, disponible) con barras; selector de meses anteriores (historial); hoja para editar monto y acumulación.
2. **Metas** (`#metas`): lista con avance, hoja de alta (nombre, moneda, objetivo, fecha), hoja de aporte o retiro, detalle con historial de aportes y proyección.
3. **Dólar y cotizaciones** (hoja desde Cuentas): cargar cotización oficial, MEP o blue de una fecha; historial; elegir cuál usar para mostrar equivalentes.

**Cambios en pantallas existentes (sin pantallas duplicadas):**
- **Inicio:** tarjeta "Presupuesto del mes" (resumen y acceso), tarjeta "Metas" (avance), bloque de saldos en USD con equivalente en pesos *mostrado aparte* del disponible real.
- **Cuentas:** alta de cuentas en dólares (selector de moneda), saldos por moneda, acceso a "Dólar y cotizaciones" y a **"Reglas de categorías"** (lista para editar, desactivar o borrar; sin pantalla nueva en la barra).
- **Registrar:** selector de moneda cuando la cuenta elegida es en dólares; en "Entre cuentas", si una cuenta es en pesos y la otra en dólares, pide la cotización (cambio).
- **Movimientos / Para revisar:** al corregir una categoría, propuesta "¿Usar siempre *Transporte* para *YPF*?"; los movimientos en USD muestran su moneda y la cotización guardada.
- **Vencimientos:** tarjeta "Posibles pagos recurrentes" con *Agregar* / *No es recurrente*.
- **Importar CSV:** usa `categorizar()` (con reglas) en lugar de solo palabras clave.

La barra inferior no cambia (Inicio, Movimientos, ＋, Vencimientos, Cuentas).

---

## 3. Cambios en la base de datos · migración v3

Una sola migración nueva (v3), aplicada en orden, sin borrar datos. Las copias de seguridad viejas (v1/v2) migran al restaurarse.

**3.1 Multimoneda**
- `asientos.moneda` (`ARS`|`USD`, por defecto `ARS`): se rellena con la moneda de la cuenta. Así las categorías y el patrimonio aceptan cualquier moneda sin duplicar categorías.
- `operaciones.cotizacion` (entero: centavos de peso por 1 USD, puede ser nulo) y `operaciones.tipo_cotizacion` (`oficial`|`mep`|`blue`|`manual`, nulo si es solo pesos). **Se guarda en el momento**: nunca se recalcula con cotizaciones posteriores.
- `operaciones.tipo` suma `cambio`; `operaciones.origen` suma `qr` (hoy el QR se registra como "importación").
  - SQLite no permite cambiar un `CHECK`: se reconstruye `operaciones` (crear nueva → copiar → reemplazar) **con `foreign_keys` desactivado durante la migración** (si no, borrar la tabla vieja eliminaría en cascada los asientos) y `PRAGMA foreign_key_check` antes de confirmar.
- Tabla `cotizaciones(fecha, tipo, compra, venta, nota, creada_en)`, única por `(fecha, tipo)`. Carga manual.
- `compromisos.moneda` (por defecto `ARS`).
- Cuenta de patrimonio nueva `pat-cambio` ("Cambio de moneda") para que la compra de dólares cuadre por moneda.

**Regla contable nueva:** cada operación suma 0 **en cada moneda**. Las cuentas de activo y pasivo solo reciben asientos de su moneda. Ejemplo de compra de USD 100 a $1.200:

| Cuenta | ARS | USD |
|---|---|---|
| Banco (ARS) | −120.000,00 | |
| Cambio de moneda | +120.000,00 | −100,00 |
| Caja en dólares (USD) | | +100,00 |
| **Suma por moneda** | **0** | **0** |

**3.2 Presupuesto**
- `presupuestos(categoria_id, mes 'AAAA-MM', monto, acumula 0/1, acumula_negativo 0/1)`, clave `(categoria_id, mes)`. Si un mes no tiene fila, rige la última anterior (no hay que cargarlo todos los meses). En pesos; los gastos en USD se convierten con **la cotización guardada en cada operación**.

**3.3 Reglas de categorización**
- `reglas_categoria(id, clave, alcance 'exacta'|'contiene', cuenta_id nulo, cuit nulo, categoria_id, origen 'aprendida'|'manual', activa, veces_aplicada, creada_en, actualizada_en)`.

**3.4 Recurrentes**
- `recurrentes_descartados(clave, cuenta_id, descartado_en)` para no volver a sugerir lo que la persona rechazó. Las sugerencias se calculan al vuelo, no se guardan.

**3.5 Metas**
- `metas(id, nombre, moneda, objetivo, fecha_objetivo, icono, creada_en, completada_en, archivada)`.
- `meta_aportes(id, meta_id → metas ON DELETE CASCADE, fecha, importe ±, nota)`.

Todas las tablas nuevas entran en la copia automática y en la copia de seguridad (es el mismo archivo SQLite).

---

## 4. Relación de cada función con los movimientos existentes

**Dólares.** Un movimiento en USD es un movimiento común con `moneda = USD` en sus asientos; si toca categorías se guarda la cotización elegida (sugerida: la última cargada del tipo preferido; editable). La compra/venta de dólares es una transferencia entre cuentas de distinta moneda → operación `cambio`. Los saldos de cada cuenta siguen saliendo de sus asientos. El **disponible real en pesos no cambia**; los dólares se muestran aparte, con equivalente informativo según la cotización elegida.

**Presupuesto.** No crea movimientos. Lee los gastos del mes por categoría (los mismos de "Gastos del mes", más los USD convertidos con su cotización guardada). Las compras en cuotas cuentan por el total en el mes de la compra, igual que en el resto de la app. Saldo acumulable: `disponible(mes) = asignado(mes) + arrastre(mes anterior) − gastado(mes)`, con arrastre solo si la categoría lo tiene activado (y negativo solo si se elige).

**Reglas.** Un único punto de entrada `categorizar(descripcion, cuenta, cuit?)` usado por el registro por texto, el QR, la importación y las sugerencias de recurrentes. Prioridad: (1) regla por CUIT (facturas de ARCA), (2) regla exacta para esa cuenta, (3) regla exacta, (4) regla "contiene" más larga, (5) tabla de palabras actual, (6) "Otros". La clave de comercio sale de una función común `claveComercio()` (minúsculas, sin acentos, sin números de sucursal, fechas, códigos ni "cuota 3/12"): "COTO SUC 45" y "Coto suc. 12" → `coto`. **Aprende** solo cuando la persona confirma ("¿Usar siempre…?" → Sí). **Nunca toca movimientos anteriores** salvo que lo pida: se ofrece "Aplicar también a 7 movimientos anteriores", con la lista, y se graba con auditoría.

**Recurrentes.** Analiza los gastos de los últimos 12 meses agrupados por `claveComercio` y cuenta: al menos 3 apariciones, intervalos regulares (semanal ≈7, mensual 25–35, anual ≈365 días), día del mes estable e importe estable (variación ≤ 15 % para servicios). Excluye lo que ya es un vencimiento, lo descartado y las compras en cuotas ya registradas. Sugerencias:
- **Pagado con cuenta o efectivo** → propone un vencimiento (nombre, importe promedio, próximo vencimiento estimado, categoría, cuenta) con `crearCompromiso`, **solo tras confirmar**.
- **Pagado con tarjeta** → se marca como *suscripción* informativa y **no** crea vencimiento (ya está incluido en el resumen; crearlo lo contaría dos veces).
- **Descripción con "cuota N/M"** → sugiere "Cargar cuotas que ya venías pagando" (función existente) en vez de un recurrente.

**Metas.** No mueven plata entre cuentas: un aporte **aparta** dinero (registro en `meta_aportes`). Lo apartado en pesos se descuenta del disponible real como línea propia ("Apartado para metas"), para no gastarlo dos veces; en dólares, del saldo en USD mostrado. Avance = aportes / objetivo. Proyección: lo que falta ÷ meses hasta la fecha deseada = aporte mensual necesario; con el ritmo de los últimos 3 meses se estima la fecha probable. Si se prefiere una cuenta de ahorro real, se usa una transferencia común y además se registra el aporte (sin automatismos que dupliquen).

---

## 5. Pruebas automáticas

Se suman a las 58 actuales (todas deben seguir pasando).

**Migración v3 (crítica)**
- Una base v2 con datos de ejemplo migra a v3 sin perder asientos (misma suma y cantidad), con `asientos.moneda = ARS` y `foreign_key_check` vacío.
- Restaurar una copia v1 o v2 la deja en v3 y el disponible del ejemplo sigue en $ 320.050.
- Migrar dos veces no cambia nada.

**Dólares**
- Gasto en USD: cuadra por moneda, guarda cotización, no altera el disponible en pesos.
- Compra de USD con cotización: banco ARS baja, caja USD sube, suma por moneda 0.
- Cargar una cotización nueva **no cambia** la conversión de movimientos anteriores.
- Rechazos: asiento USD en cuenta ARS; operación que cuadra en total pero no por moneda; cotización ≤ 0.
- Cotización vigente: la de la fecha o la última anterior, por tipo (oficial, MEP, blue).

**Presupuesto**
- Gastado del mes por categoría (incluye USD convertido con la cotización guardada; cuotas por el total).
- Acumulación activada, desactivada y con negativo permitido, a lo largo de 3 meses.
- Un mes sin fila hereda el monto anterior; editar un mes no cambia los anteriores (historial estable).

**Reglas**
- `claveComercio` normaliza sucursales, números y fechas.
- Prioridad: CUIT > exacta por cuenta > exacta > contiene más larga > palabras > Otros.
- Se aprende solo al confirmar; desactivar o borrar una regla deja de aplicarla.
- Crear una regla no modifica movimientos anteriores; "aplicar a anteriores" cambia solo los elegidos y audita.
- Importación y registro por texto usan las reglas.

**Recurrentes**
- Detecta un servicio mensual con importes variables (±15 %) y un pago anual.
- No sugiere: menos de 3 apariciones, intervalos irregulares, lo ya cargado como vencimiento, lo descartado ni compras en cuotas.
- Cargo con tarjeta → suscripción informativa, sin vencimiento.
- "Cuota 3/12" → sugiere cuotas en curso.
- Confirmar crea un vencimiento común con la próxima fecha estimada.

**Metas**
- Avance y porcentaje con aportes y retiros; meta completada.
- Aporte mensual necesario según la fecha; fecha estimada según el ritmo.
- Lo apartado en pesos reduce el disponible real como línea propia; en USD, no toca los pesos.
- No se puede retirar más de lo aportado.

**Regresión:** todo el conjunto actual (disponible real, cuotas, tarjetas, Monotributo, importación, asistente, copia y restauración).

---

## 6. Impacto en el funcionamiento sin conexión

| Función | Sin conexión | Notas |
|---|---|---|
| Dólares | **Total** | Las cotizaciones se cargan a mano. Una actualización automática desde una fuente pública queda **fuera de este plan**: necesitaría internet y revisar las condiciones de uso de la fuente |
| Presupuesto | **Total** | Cálculo local sobre la base del teléfono |
| Reglas | **Total** | Coincidencias de texto locales |
| Recurrentes | **Total** | Análisis local de fechas e importes; se recalcula al abrir Vencimientos |
| Metas | **Total** | Registro y cálculo locales |

Ninguna agrega dependencias de red. El tamaño de la base crece poco (tablas chicas) y la copia automática las incluye sin cambios.

---

## 7. Orden recomendado

1. **Dólares y multimoneda** (incluye la migración v3). Es la base: metas en USD y presupuestos con gastos en USD dependen de esto. Es el cambio de mayor riesgo, por eso va primero y con la migración probada.
2. **Reglas de categorización.** Crea `claveComercio()` y `categorizar()`, que después usan los recurrentes.
3. **Pagos recurrentes.** Reutiliza `claveComercio()` y los vencimientos.
4. **Presupuesto flexible.** Necesita los gastos en USD ya convertidos y las categorías bien asignadas (reglas).
5. **Metas de ahorro.** Necesita la moneda y el disponible real actualizado.

Cada paso termina con: pruebas automáticas, typecheck, build, verificación en el navegador en tamaño celular, commit y subida a GitHub. El esquema v3 se crea **una sola vez** al principio, con todas las tablas, para no encadenar migraciones.

**Riesgos y cómo se mitigan**
- *Reconstruir `operaciones`*: copia automática previa, `foreign_keys` desactivado solo durante la migración, verificación de integridad y prueba con una base v2 real.
- *Doble conteo de suscripciones con tarjeta*: las que se cobran con tarjeta nunca generan vencimientos.
- *Conversiones involuntarias*: la cotización queda fija en cada operación; los equivalentes "de hoy" se muestran como informativos y separados.
- *Reglas que se equivocan*: solo se crean con confirmación, se pueden editar o borrar y nunca reescriben el pasado sin permiso.
