# Evidencias · Etapa 0 (27/11/2026)

Método: páginas públicas de cada producto, leídas con el navegador integrado de la app (Chrome no estaba conectado). No se crearon cuentas ni se conectaron bancos. Etiquetas: **OBS** = está escrito o se ve en la página oficial; **INF** = deducido; **DESC** = no se pudo comprobar.

> Límite: lo observado es lo que cada empresa **dice** de su producto en su web. No es uso real de la app.

## Buffolio
- **DESC** — Nueva búsqueda web ("Buffolio app finanzas personales"): sin resultados de una app de finanzas con ese nombre. Sigue pendiente el enlace.

## Monarch — monarch.com/features/tracking y /planning
- **OBS** Patrimonio neto que suma cuentas, inmuebles, inversiones, tarjetas y préstamos; filtros por activos/pasivos.
- **OBS** Categorización de transacciones con IA; revisión con gesto de deslizar a medida que entran.
- **OBS** Recurrentes (facturas y suscripciones) en vista **calendario o lista**, con recordatorios.
- **OBS** Panel personalizable con widgets que se arrastran; "monthly review" para deslizar.
- **OBS** Informes por categoría y diagrama Sankey.
- **OBS** Objetivos con monto, aporte mensual e imagen; se asignan cuentas a cada objetivo.
- **INF** La pantalla de inicio prioriza patrimonio y movimientos recientes, no "cuánto me queda este mes".
- Aplicado al prototipo: recurrentes en lista con fecha; revisión rápida de movimientos (bandeja "Para revisar").

## YNAB — ynab.com/features
- **OBS** Importación bancaria, uso sin conexión, suscripción compartida hasta 6 personas.
- **OBS** Objetivos ("targets"), planificador de préstamos (interés y tiempo ahorrado por pago extra), informes de gasto y patrimonio.
- **INF** El valor central sigue siendo asignar cada peso a un destino; lo tomamos como "disponible real" sin obligar al método.

## PocketSmith — pocketsmith.com/features
- **OBS** Proyección de saldos diarios hasta 60 años y escenarios "qué pasa si".
- **OBS** Calendario de presupuesto con facturas programadas; multi-moneda con tipo de cambio diario.
- **OBS** Gestor de archivos (etiquetas, documentos importantes, destacados).
- **OBS** **Servidor MCP** para conectar ChatGPT, Claude y otros asistentes; las respuestas enlazan a las cifras e informes de origen ("Check every answer").
- **Impacto en el plan:** la idea de "IA que muestra su evidencia" **ya existe** en PocketSmith. Deja de ser un diferenciador único; sigue siendo un requisito. Lo propio pasa a ser hacerlo dentro de la app, en español y sobre datos argentinos.

## Copilot Money — copilot.money
- **OBS** Asistente que propone arreglos de transacciones, por ejemplo **"Match as refund of Dec 23"** (vincular un reintegro con la compra original) y recategorizar.
- **OBS** "Instrucciones" que corren en segundo plano (p. ej. etiquetar gastos de un viaje entre dos fechas).
- **OBS** Botón de pregunta contextual desde cualquier transacción, cuenta o categoría.
- **OBS** Elección de la "personalidad" del asistente; hogar compartido de hasta 3 personas.
- **OBS** Funciona con instituciones de EE. UU. (16.000+); no hay mención de Argentina.
- **Impacto en el plan:** la vinculación de reintegros ya existe. Lo nuestro es la conciliación entre **ticket + resumen de tarjeta + Mercado Pago + factura**, con cuotas.
- Aplicado al prototipo: pregunta contextual desde un movimiento; tarjetas de sugerencia con "Sí / No".

## Segunda ronda · 30/11/2026 (portada, precios y funciones que faltaban)

Páginas leídas: monarch.com (inicio, /pricing, /features/budgeting, /tracking, /planning, /security); ynab.com (inicio, /pricing, /features, /ynab-method); pocketsmith.com (inicio, /features, /ai, /tour/cash-flow-forecasts) y my.pocketsmith.com/plans. Mismo método y mismas etiquetas que arriba. Textos parafraseados.

### Monarch
- **OBS** Dos formas de presupuestar: "flexible" (fijos, flexibles y no mensuales, con foco en un solo número: lo flexible) y por categoría. Arrastre del saldo no gastado al mes siguiente.
- **OBS** Reglas para categorizar automáticamente, además de la categorización con IA. Marcar movimientos como revisados.
- **OBS** Detecta pagos recurrentes **a partir del historial** y deja revisarlos antes de agregarlos; ayuda a encontrar suscripciones para cancelar.
- **OBS** Metas que también sirven para pagar deudas; colaboración con pareja o asesor sin costo extra.
- **OBS** Más de 13.000 instituciones (países no indicados; hay una página de Canadá). Sin asistente conversacional en las páginas leídas.
- **OBS** Seguridad: permisos de solo lectura, no guarda credenciales bancarias, 2FA, cifrado, sin publicidad. Datos para IA: mínimos, sin entrenar modelos.
- **OBS** Precio: Core USD 14,99/mes o USD 99,99/año; Plus USD 199,99/año; 7 días gratis. Aclara que no da asesoramiento financiero, impositivo ni legal.
- **OBS** Sin menciones a Argentina, Latinoamérica, otras monedas ni cuotas.

### YNAB
- **OBS** Método basado en preguntarse "¿para qué es esta plata?" cada vez que entra, con secciones para ahora, para después (gastos no mensuales), adelantarse un mes, objetivos propios y cambiar el plan cuando haga falta.
- **OBS** Importación automática solo de bancos seleccionados de EE. UU., Canadá, Reino Unido y UE (vía Plaid); en el resto, importación de archivos. Una sola moneda por plan.
- **OBS** Fotos y notas en cada movimiento; plantillas de categorías; calculadora de préstamos (interés y tiempo ahorrado por pago extra); funciona sin conexión.
- **OBS** No hay explicación de cómo maneja tarjetas de crédito en las páginas leídas (solo importación de Apple Card). Sin IA mencionada.
- **OBS** Precio: USD 14,99/mes o USD 109/año; 34 días gratis sin tarjeta; un año gratis para universitarios; hasta 6 personas por suscripción.
- **OBS** Sin menciones a Argentina ni Latinoamérica.

### PocketSmith
- **OBS** "Safe Balance": cuánto se puede gastar considerando ingresos y gastos futuros. Es la misma idea que nuestro **disponible real**.
- **OBS** Presupuestos por día, semana, quincena, mes o trimestre, con arrastre; calendario con saldo esperado para cualquier día.
- **OBS** Reglas y filtros para categorizar a futuro; etiquetas, notas y adjuntos; gestor de archivos.
- **OBS** Multimoneda con conversión diaria (fuente del tipo de cambio no indicada). Bancos: "más de 12.000" en una página y "más de 14.000" en otra; países listados: Australia, Reino Unido, Canadá, Nueva Zelanda, EE. UU. y "global".
- **OBS** Proyección: "hasta 60 años" en inicio y funciones, "hasta 30 años" en la página de flujo de caja (contradicción entre páginas; en precios, 60 años es el plan más caro).
- **OBS** IA por MCP con Claude y ChatGPT; las respuestas enlazan a la cifra de origen **cuando existe un reporte**; acceso de solo lectura o completo; reconocen que el deshacer completo todavía no está terminado. El usuario paga su propia suscripción de IA.
- **OBS** Precio (USD): Free (2 cuentas, 12 presupuestos, 6 meses de proyección); Foundation 9,99/mes anual o 14,95 mensual; Flourish 16,66 o 24,95; Fortune 26,66 o 39,95. Garantía de devolución de 14 días.
- **OBS** Sin menciones a Argentina, pesos, Latinoamérica ni cuotas.

### Matriz frente a Cuentas Claras (estado al 30/11/2026)

| Función | Monarch | YNAB | PocketSmith | Cuentas Claras hoy |
|---|---|---|---|---|
| Cuánto puedo gastar de verdad | INF (foco en patrimonio) | Método de asignar | Safe Balance | **Disponible real** con tarjetas y cuotas |
| Tarjetas con cierre, vencimiento y cuotas | No indicado | No indicado | No indicado | **Sí** (cuotas nuevas y en curso) |
| Monotributo / ARCA | No | No | No | **Semáforo + QR de facturas** |
| Presupuesto por categoría | Sí (flexible y por categoría) | Sí (método) | Sí (varios períodos) | **No** |
| Reglas de categorización propias | Sí | No indicado | Sí | Parcial (palabras clave fijas) |
| Recurrentes detectados del historial | Sí | No | No indicado | **No** (carga manual) |
| Metas de ahorro | Sí | Sí | No indicado | **No** |
| Multimoneda | No indicado | Una por plan | Sí | **No** (el esquema admite USD; falta la interfaz) |
| Adjuntar comprobante al movimiento | No indicado | Fotos | Sí | Parcial (QR; no guarda la imagen) |
| Compartir con pareja o contador | Sí | Hasta 6 | Sí | No (requiere nube) |
| Conexión bancaria automática | 13.000+ (sin AR) | EE. UU./CA/UK/UE | 12–14 mil (sin AR) | Importar CSV con conciliación |
| Asistente con respuestas citadas | No indicado | No | Sí, vía MCP externo | **Sí, dentro de la app y sin internet** |
| Funciona sin conexión | No indicado | Sí | No indicado | Sí (PWA, datos en el teléfono) |
| Precio | USD 99,99/año | USD 109/año | Gratis a USD 39,95/mes | A definir |

### Conclusiones de esta ronda
- **Confirmado:** ninguna de las tres trabaja con Argentina, pesos ni cuotas. Lo que diferencia a Cuentas Claras sigue siendo tarjetas argentinas con cuotas, Monotributo, ARCA y datos en el teléfono.
- **Brechas que valen la pena** (todas las referencias las tienen y no requieren nube): presupuesto flexible por categoría, reglas propias que aprenden de tus correcciones, detección de recurrentes desde el historial, metas de ahorro y **cuentas en dólares** (muy relevante en Argentina).
- **Requieren nube o servicios** (etapas posteriores): compartir con pareja o contador, conexión bancaria automática.

## Pendiente para cerrar la Etapa 0
- Buffolio: sigue sin enlace.
- Apps argentinas y de Latinoamérica (no revisadas todavía).
- Capturas de las apps por dentro: requieren cuentas de prueba que vos autorices.
