# Plan de implementación · Grupo A + correcciones de la auditoría

Fecha: 01/12/2026 · Estado: **aprobado; **grupo A completo** (Fase 0, A8, A3, A2, A1, A7, A6, A5 y A4)** · Base: `AUDITORIA.md` §5 y `evidencias/BENCHMARK-AMPLIADO.md` §2-A

Todo funciona en el teléfono, sin servidor, sin servicios pagos y sin IA externa. La única excepción es la prueba real sin conexión en el celular (H-10), que necesita publicar en un hosting de prueba y queda **como decisión aparte**.

---

## Fase 0 · Integridad de datos primero (correcciones de la auditoría)

Antes de sumar funciones que proyectan y comparan (A1, A3, A4), los datos históricos tienen que ser estables.

| # | Corrige | Qué se hace | Por qué antes del grupo A |
|---|---|---|---|
| 0.1 | H-02 (alta) | **Días de cierre y vencimiento con vigencia:** cada cambio queda con su fecha "desde"; los resúmenes ya cerrados usan los días que regían entonces | A1 y A7 proyectan resúmenes: no pueden cambiar el pasado |
| 0.2 | H-01 | **Anular sin borrar:** la operación pasa a una papelera (tablas de anuladas) con fecha y motivo, se puede restaurar y deja de contar en saldos y reportes | A3 y A4 comparan contra el historial |
| 0.3 | H-03 | **Referencia de origen:** archivo y fila en CSV; CUIT, tipo, punto de venta y número en QR. Detecta "esta factura ya la cargaste" | A8 (conciliar) y A3 (duplicados) la usan |
| 0.4 | H-04 | Auditar cotizaciones, descartes de recurrentes, "revisado" y categoría de Monotributo | Trazabilidad completa |
| 0.5 | H-06 | Al archivar una cuenta usada por vencimientos, pedir otra cuenta de pago | — |
| 0.6 | H-07 | El asistente responde por dólares y cotizaciones | — |
| 0.7 | H-09 | Antes de aplicar una regla a anteriores, mostrar qué meses de presupuesto cambian | — |
| 0.8 | H-11 | Fuentes servidas desde el propio sitio | — |
| 0.9 | Prevención | El escenario combinado de la auditoría pasa a ser prueba permanente del proyecto | — |

H-05 (duplicados a mano) se resuelve dentro de **A3**.

**Avance de la Fase 0 (01/12/2026):** los nueve puntos están hechos, con migración v4 sobre bases existentes. Pruebas: 147 pasan (`fase0.test.ts` cubre migración v3→v4, vigencia de cierres, papelera, referencias, auditoría, archivado, dólares y presupuesto afectado; `escenario.test.ts` es el escenario de la auditoría, ahora permanente). En el navegador, en tamaño celular, se probaron anular → papelera → restaurar, archivar con reasignación y la carga local de fuentes, sin pedidos externos. Sigue sin probar en el celular: el aviso de factura repetida con una foto real del QR.

**Avance de A8 (01/12/2026):** hecho. *Conciliar* (Cuentas → tocar la cuenta → "Conciliar con el saldo real"): compara con el saldo de la app a la fecha elegida; si coincide solo deja constancia, y si no, registra un ajuste visible contra "Diferencias de conciliación", que no es gasto ni ingreso y se puede anular. La cuenta muestra "conciliada al …" y hay historial. *Dividir* (Movimientos → abrir un gasto o ingreso → "Dividir en varias categorías"): sigue siendo una sola operación, las partes tienen que sumar el total al centavo, y presupuesto y reportes reparten por categoría. Un movimiento dividido no enseña reglas, las reglas no lo pisan y "cambiar categoría" pide editar el reparto. Pruebas: 164 pasan (`a8.test.ts`, 18 casos). Probado en el navegador en tamaño celular.

**Avance de A3 (01/12/2026):** hecho. Tarjeta **Avisos** en Inicio, que solo lee el libro: *posible duplicado* (mismo comercio, cuenta e importe con 0 a 3 días; botón "Anular el del …", que lo manda a la papelera, o "Son dos gastos distintos"), *aumento* (un pago mensual o anual que sube más del 10 % sobre la mediana de sus pagos anteriores, que tienen que ser parecidos entre sí) y *gasto alto* (al menos el doble del promedio por vez de su categoría en los 3 meses anteriores, con 3 cargos previos como mínimo; un movimiento dividido se compara por su parte). Lo descartado no vuelve (o vuelve cuando vence el plazo) y lo anulado deja de avisarse solo. H-05 resuelto: al guardar un gasto a mano igual a otro (mismo importe, ±3 días) se avisa una vez y el botón pasa a "Guardar igual". Pruebas: 177 pasan (13 nuevas en `a3.test.ts`). Probado en el navegador en tamaño celular: aviso al guardar, duplicado anulado desde Inicio (el resumen de la tarjeta vuelve a su importe), aumento y gasto alto visibles y "Entendido" que lo descarta.
**Avance de A2 (01/12/2026):** hecho. Pantalla **Calendario** (`#calendario`, desde Inicio → "Calendario" y desde Vencimientos): el mes con puntos por día (rojo a pagar, verde a cobrar, gris cierre de tarjeta, amarillo meta), el detalle del día al tocarlo y lo que falta pagar y cobrar en el mes. Muestra vencimientos (pendientes, vencidos o pagados con el importe real), resúmenes de tarjeta el día que vencen con sus cuotas como detalle (las cuotas no se repiten como eventos sueltos), el día de cierre como informativo y la fecha objetivo de las metas. Respeta los cambios de días de cierre (vigencia). **Cobros esperados:** son vencimientos de tipo "cobro" (la misma tabla, sin módulo nuevo) en la tarjeta "Por cobrar" de Vencimientos; "Ya lo cobré" registra el ingreso y agenda el del mes siguiente, y anularlo lo reabre. No suman al disponible real hasta que se cobran. Pruebas: 185 pasan (8 nuevas en `a2.test.ts`). Probado en el navegador en tamaño celular: calendario con los datos de ejemplo (el total a pagar coincide con Inicio), resumen con cuotas, cobro esperado en verde sin cambiar el disponible y, al cobrarlo, el disponible sube y el día queda como cobrado. También se comprobó que los datos sobreviven a las recargas: los borrados vistos en las pruebas los produce el panel de vista previa entre turnos, no la app.
**Avance de A1 (01/12/2026):** hecho. Pantalla **Proyección del saldo** (`#proyeccion`, desde Inicio → "Ver día por día"): saldo en pesos día por día a 30, 90 días o 1 año, con gráfico (tocar muestra cada día), el primer día bajo el mínimo marcado en rojo, el punto más bajo y la lista de lo que viene con el saldo que queda. Fórmula: plata libre hoy (cuentas líquidas − apartado para metas) − vencimientos y resúmenes de tarjeta (atrasados, desde hoy) + cobros esperados (los atrasados no se cuentan) − gasto diario estimado × días. Los mensuales se repiten como los agendaría la app; cada resumen paga solo lo que suma sobre el anterior. Sin cobros ni gasto diario coincide con el disponible real de cada horizonte. **Gasto diario:** promedio de lo pagado con cuentas en los últimos 30 días (sin tarjeta ni vencimientos), o de los días que haya. **Alerta:** mínimo configurable (por defecto $ 0); si en 30 días se baja de él, Inicio lo avisa. La proyección de fin de mes de Inicio pasa a ser esta misma en su último día y menciona los cobros esperados que incluye. Pruebas: 195 pasan (10 nuevas en `a1.test.ts`). Probado en el navegador en tamaño celular con los datos de ejemplo: proyección a 30 días y 1 año, mínimo de $ 700.000 que marca el 9/12 y el aviso en Inicio.
**Avance de A7 (01/12/2026):** hecho. Hoja **¿Me conviene en cuotas?** (Registrar → En cuotas → "¿Me conviene en cuotas o de contado?") y pregunta en el asistente ("¿me conviene 12 cuotas de 10.000 o 100.000 de contado?"). Simula sin grabar: total y recargo, **costo implícito mensual** (la tasa que iguala cuotas y contado, que es el punto de equilibrio contra la inflación), **valor de hoy de las cuotas** con la inflación mensual que carga la persona (se puede recordar, con vigencia, en `supuestos`; nunca se inventa), cómo queda cada resumen (lo que ya trae → con la cuota) y la proyección del saldo (A1) con cada opción. "Cargar en cuotas" o "Cargar de contado" vuelven a Registrar con los datos puestos. Se presenta como una cuenta con los números de la persona, no como consejo financiero. Pruebas: 206 pasan (11 nuevas en `a7.test.ts`). Probado en el navegador en tamaño celular: $ 300.000 contra 6 × $ 60.000 (costo implícito 5,08 % mensual; con 2,5 % las cuotas valen hoy $ 328.440), recordar la inflación, volver a Registrar con los datos y la respuesta del asistente.
**Avance de A6 (01/12/2026):** hecho, dentro de Metas (sin módulo nuevo). Al crear una meta se elige *Una meta*, *Un gasto anual* o *Fondo de emergencia*. **Gasto anual:** necesita la fecha del pago, calcula el aporte mensual y, si se renueva, el día después de la fecha lo juntado se da por usado en el pago (un retiro "Usado en el pago del …", así deja de estar apartado) y la meta pasa al año siguiente desde cero; el ritmo se mide solo en el año en curso. La renovación corre al abrir Inicio o Metas y queda auditada. **Fondo de emergencia:** sugiere N meses (3, 6, 9 o 12) de gastos fijos, que son los vencimientos mensuales en pesos pendientes (uno por nombre), y muestra cuántos meses cubre lo juntado. **Gastos anuales detectados:** la detección de recurrentes propone los pagos que se repiten una vez por año ("Juntarlo" abre la meta ya completa). Lo apartado sigue descontándose del disponible. Pruebas: 214 pasan (8 nuevas en `a6.test.ts`). Probado en el navegador en tamaño celular: fondo de emergencia con los datos de ejemplo ($ 291.200 de gastos fijos, 3 meses = $ 873.600; con $ 436.800 cubre 1,5 meses), renovación de un seguro con fecha pasada y meta creada desde un gasto anual detectado.
**Avance de A5 (01/12/2026):** hecho. Pantalla **Plan para salir de deudas** (`#deudas`, desde Inicio → Tarjetas → "Plan para salir" y desde Cuentas → editar una tarjeta o préstamo). Cada deuda en pesos (tarjetas, préstamos, deudas) muestra su total y sus condiciones, que carga la persona: TNA y pago mínimo como % del saldo o **cuota fija**. Sin tasa no entra en el plan y se pide; nunca se inventa. Con lo que se puede pagar por mes, simula mes a mes (interés = TNA/12 sobre lo impago; las cuotas de tarjeta futuras no generan interés y entran el mes en que vencen) con dos estrategias: *primero la más cara* (avalancha) o *primero la más chica* (bola de nieve). Muestra el mes sin deudas, el interés total, el orden de cancelación, la comparación con la otra estrategia y con pagar solo el mínimo, y si el pago no alcanza, el interés que genera la deuda por mes. **Desvío del plan:** migración v5 chica para la cuota fija (`deuda_condiciones.pago_fijo`), porque simular un préstamo como % del saldo daría un plan falso; las bases v2 a v4 migran bien. Pruebas: 222 pasan (8 nuevas en `a5.test.ts`, con un cálculo de control). Probado en el navegador en tamaño celular con las tarjetas de ejemplo (85 % y 90 % anual, mínimo 5 %): con el mínimo de hoy la deuda no baja ($ 19.015 de interés por mes); con $ 120.000 por mes, sin deudas en julio de 2027 y $ 28.836 de interés.
**Avance de A4 (01/12/2026):** hecho. Pantalla **Patrimonio** (`#patrimonio`, desde los atajos de Inicio y desde Cuentas → "Bienes y patrimonio"): lo que tenés (cuentas y bienes) menos lo que debés, en pesos y en dólares por separado. El total combinado usa la cotización vigente a esa fecha del tipo de dólar elegido; sin cotización no se mezclan monedas y se pide cargarla. **Evolución** de los últimos 12 meses al cierre de cada uno, con los saldos, valuaciones y cotizaciones de ese momento (incluye cuentas archivadas; las operaciones anuladas no cuentan). **Bienes e inversiones** (inmueble, vehículo, inversión, otro) en `activos_valuados`: el valor lo carga la persona con fecha (nunca se busca ni se inventa un precio de mercado), se actualiza conservando la historia, y "Ya no lo tengo" lo pone en 0 desde esa fecha. No tocan el disponible. Un saldo a favor en una tarjeta cuenta como plata tuya. Inicio suma atajos a Calendario, Patrimonio y Deudas. Pruebas: 229 pasan (7 nuevas en `a4.test.ts`). Probado en el navegador en tamaño celular: patrimonio con los datos de ejemplo ($ 300.950), un departamento en dólares (sin cotización se muestra aparte; con el oficial a $ 1.400, total $ 119.300.950) y la evolución con el salto en junio.

**Decisión de diseño de 0.2:** en vez de marcar "anulada" en la misma tabla, que obligaría a filtrar en decenas de consultas con riesgo de olvidar alguna, la operación y sus asientos se **mueven** a tablas de papelera. Las consultas actuales quedan intactas y no hay posibilidad de que una anulada se cuele en un saldo.

---

## Fase 1 · Las ocho funciones, en orden

| Paso | Función | Se apoya en |
|---|---|---|
| 1 | **A8 · Conciliar el saldo y dividir un movimiento** | Fase 0 (referencia de origen, auditoría) |
| 2 | **A3 · Aumentos, cargos inusuales y posibles duplicados** | Clave de comercio, recurrentes, papelera |
| 3 | **A2 · Calendario financiero** | Vencimientos, resúmenes, cuotas, cobros esperados (nuevo) |
| 4 | **A1 · Proyección diaria del saldo + alerta de saldo bajo** | Calendario (mismos eventos), disponible real |
| 5 | **A7 · ¿Me conviene en cuotas?** | Proyección (A1), resúmenes futuros |
| 6 | **A6 · Gastos anuales y fondo de emergencia** | Metas, recurrentes anuales |
| 7 | **A5 · Plan para salir de deudas** | Tarjetas, préstamos, condiciones de cada deuda (nuevo) |
| 8 | **A4 · Patrimonio en pesos y dólares** | Saldos, cotizaciones, activos valuados (nuevo) |

Cada paso termina con pruebas, typecheck, build, revisión en el navegador en tamaño celular, commit, subida a GitHub y el enlace del celular actualizado.

---

## 1. Componentes que se reutilizan (sin duplicar)

| Existente | Para |
|---|---|
| Partida doble por moneda (`registrarOperacion`) | Dividir un gasto (varios asientos de categoría), ajuste de conciliación |
| `claveComercio`, `detectarRecurrentes` | A3: aumentos de servicios y duplicados |
| `posiblesDuplicados` (QR) y la conciliación de la importación | A3: aviso de duplicado al cargar a mano |
| `cuotasFuturas`, `aPagarHasta`, `vencimientoDeCierre` | A1, A2, A5, A7 |
| `disponibleReal`, `proyeccionCierre` | A1 (la proyección diaria generaliza la de fin de mes, que pasa a usarla) |
| Vencimientos (`compromisos`) | A2 y A1: se les suma el tipo "cobro" (ingreso esperado), en vez de crear otro módulo |
| Metas (`metas`, `meta_aportes`) | A6: meta anual que se renueva y fondo de emergencia. No es un módulo nuevo |
| Cotizaciones | A4 (valuar dólares) y A7 |
| Asistente con citas | Preguntas nuevas: "¿cuándo me quedo corto?", "¿me conviene en cuotas?", "¿cuánto valgo?" |
| Hojas, tarjetas, selector, campo de cotización | Todas las pantallas |

## 2. Pantallas

**Nuevas (4):**
- **Calendario** (`#calendario`): mes con puntos por día; al tocar un día, su detalle.
- **Proyección** (`#proyeccion`): línea de saldo a 30, 90 o 365 días, con el día de "te quedás corto" marcado.
- **Deudas** (`#deudas`): plan con estrategia, fecha libre de deudas e interés ahorrado.
- **Patrimonio** (`#patrimonio`): total en pesos y en dólares, evolución mensual, activos y pasivos.

**Hojas nuevas:**
- **Conciliar cuenta**, desde Cuentas.
- **Dividir movimiento**, desde Registrar o Movimientos.
- **¿Me conviene en cuotas?**, desde Registrar → En cuotas y desde el asistente.
- **Nuevo cobro esperado**, en Vencimientos.

**Cambios en lo existente:**
- **Inicio:** tarjeta de avisos (A3), aviso de "te quedás corto el día X" (A1) y accesos a calendario, patrimonio y deudas.
- **Movimientos:** papelera con anuladas y restaurar; movimientos divididos como "Varias categorías".
- **Metas:** tipos "anual" y "fondo de emergencia".
- **Cuentas:** conciliar, condiciones de cada deuda (tasa, pago mínimo) y activos valuados (inmuebles, autos, inversiones).

## 3. Base de datos · migración v4 (una sola)

Mismo procedimiento que la v3: copia automática previa, claves foráneas apagadas solo durante la migración, verificación de integridad antes de confirmar y prueba con una base v3 con datos.

| Tabla o columna | Para |
|---|---|
| `tarjeta_ciclos(tarjeta_id, desde, cierre_dia, vencimiento_dia)` | 0.1. Se carga con los días actuales "desde siempre"; cada edición agrega una fila |
| `operaciones_anuladas`, `asientos_anulados` (+ `anulada_en`, `motivo`) | 0.2. Papelera restaurable |
| `operaciones.ref_tipo`, `operaciones.ref_valor` (con índice) | 0.3. Origen (`csv`: archivo#fila; `qr`: CUIT-tipo-pv-número) |
| `conciliaciones(cuenta_id, fecha, saldo_declarado, saldo_app, diferencia, operacion_ajuste_id)` | A8 |
| `avisos_descartados(clave, hasta)` | A3. "No mostrar más" o "posponer" |
| `compromisos.tipo` (`pago`/`cobro`) | A1 y A2. Al cobrarlo se registra un ingreso |
| `metas.tipo` (`normal`/`anual`/`emergencia`), `metas.renovar` | A6 |
| `deuda_condiciones(cuenta_id, desde, tasa_nominal_anual, pago_minimo_pct)` | A5. Tasas que carga la persona, con vigencia |
| `activos_valuados(id, nombre, tipo, moneda)` + `valuaciones(activo_id, fecha, valor)` | A4. Bienes e inversiones fuera del disponible, con historial de valores |
| `supuestos(clave, valor, desde)` | A7. Inflación mensual esperada que carga la persona; nunca se inventa |

La partida doble no cambia. Los activos valuados quedan fuera del libro, porque no son plata disponible ni movimientos, y solo suman al patrimonio.

## 4. Relación con los movimientos

- **0.1 · Ciclos de tarjeta:** cada resumen usa el ciclo vigente a la fecha de su cierre. Cambiar los días afecta desde el próximo cierre.
- **0.2 · Anular:** la operación sale de los saldos (se mueve a la papelera) y restaurarla la devuelve igual, con el mismo identificador.
- **A8 · Conciliar:** registra un **ajuste** visible por la diferencia, contra la cuenta "Diferencias de conciliación", con referencia a la conciliación.
- **A8 · Dividir:** un solo movimiento con varios asientos de categoría, que suman el total. Presupuesto, reportes y reglas ya lo soportan. "Cambiar categoría" pasa a "editar reparto".
- **A3 · Avisos:** no crean movimientos; solo leen. Un duplicado se resuelve anulándolo (papelera) o descartando el aviso.
- **A2 y A1 · Calendario y proyección:** solo leen; los cobros esperados pasan a ingresos al confirmarlos.
- **A7 · ¿Me conviene en cuotas?:** simula sin grabar. Si se decide, se registra con el formulario de cuotas que ya existe.
- **A6 · Gastos anuales y fondo:** son metas; lo apartado sigue descontándose del disponible.
- **A5 · Plan de deudas:** solo calcula. Los pagos se registran como hasta ahora ("Entre cuentas").
- **A4 · Patrimonio:** saldos del libro + activos valuados − pasivos. Los dólares se valúan con la cotización vigente a cada fecha, siempre aparte del disponible.

## 5. Pruebas automáticas (además de las 110 actuales)

- **Migración v4:** una base v3 con datos (dólares, metas, presupuesto, reglas, cuotas) migra sin perder nada; el escenario combinado sigue cuadrando.
- **0.1:** cambiar el día de cierre no cambia el importe de un resumen ya cerrado; los nuevos usan los días nuevos.
- **0.2:** anular saca la operación de saldos, presupuesto, patrimonio y exportación; restaurar la devuelve idéntica; anular un pago de vencimiento sigue reabriendo el vencimiento.
- **0.3:** el mismo QR dos veces avisa "ya cargada"; la referencia se exporta.
- **A8:** conciliar con diferencia crea el ajuste exacto; sin diferencia no crea nada. Dividir: la suma de partes es igual al total; el presupuesto reparte por categoría; no se acepta un reparto que no suma.
- **A3:** detecta un aumento de servicio mayor al umbral; un gasto inusual contra el promedio de 3 meses; dos cargos iguales en 1 a 3 días. No avisa lo descartado ni lo anulado.
- **A2:** cada evento aparece una vez en su día (vencimientos, cobros, cierres, vencimientos de resumen, cuotas, aportes).
- **A1:** el saldo proyectado del día N es igual al saldo de hoy más los eventos hasta N menos el gasto diario estimado. Detecta el primer día bajo el umbral. Coincide con el disponible real del horizonte.
- **A7:** con inflación 0 y sin interés, contado y cuotas valen lo mismo; con inflación mayor a 0, las cuotas sin interés valen menos hoy; el impacto por resumen coincide con los resúmenes futuros simulados.
- **A6:** la meta anual calcula el aporte mensual y se renueva al cumplirse la fecha; el fondo de emergencia es igual a N meses de vencimientos fijos.
- **A5:** las estrategias "primero la más cara" y "primero la más chica" ordenan bien; la fecha libre de deudas y el interés coinciden con un cálculo de control; sin tasa cargada, no inventa ninguna y lo pide.
- **A4:** patrimonio = activos − pasivos en pesos y en dólares; evolución mensual con valuaciones históricas; anuladas excluidas.

## 6. Sin conexión

| Función | Sin internet | Notas |
|---|---|---|
| Fase 0 completa | Total | — |
| A1 a A8 | Total | Inflación, tasas, valuaciones y cotizaciones se cargan a mano |
| Avisos (A3, A1) | Total, **dentro de la app** | Se ven al abrirla. Las notificaciones del sistema con la app cerrada requieren servicios del navegador que no son confiables en iPhone: quedan para más adelante |

## 7. Decisión aparte: prueba real sin conexión (H-10)

Para verificar la instalación y el uso sin conexión en Android e iPhone hace falta HTTPS real, es decir, publicar en un hosting de prueba. **No lo hago sin tu aprobación.** Opciones:
- Vercel Hobby: gratis, solo para uso personal y no comercial según sus condiciones.
- Otro proveedor que elijas.

Mientras tanto, la app ya recomienda instalarla y hacer copias. En iPhone, Safari puede borrar los datos de sitios no instalados después de días sin uso, así que **instalarla es importante.**

## Orden y estimación

Fase 0 completa → A8 → A3 → A2 → A1 → A7 → A6 → A5 → A4. Cada paso se presenta terminado y probado antes de pasar al siguiente, como con las cinco funciones.
