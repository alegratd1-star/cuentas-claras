# Benchmark ampliado · plataformas internacionales (01/12/2026)

Complemento de `EVIDENCIAS.md`. No repite Monarch, YNAB, PocketSmith, Copilot (primera ronda), Piggy, Finy, Focus·Folio ni Gasti, salvo para comparar una función puntual. Tampoco vuelve a presentar como novedad las cinco funciones ya implementadas: dólares, presupuesto flexible, reglas que aprenden, recurrentes y metas.

## 0. Cómo se investigó (y qué NO se pudo hacer)

- **Ninguna aplicación fue usada.** No se crearon cuentas, no se instaló nada y no se compró nada. Todo sale de páginas oficiales públicas, centros de ayuda, novedades y fichas de tiendas.
- Etiquetas: **[PÁGINA]** = sitio comercial; **[DOCS]** = centro de ayuda o documentación; **[NOVEDADES]** = registro de cambios oficial; **[PLAY]** = ficha de Google Play; **[TÍTULO]** = solo se leyó el título del artículo de ayuda, no su contenido.
- Capturas y demos: solo se vieron las capturas que muestran las propias páginas. No se miraron videos.

| Plataforma | Páginas leídas | Problemas y direcciones alternativas | Aplicación web |
|---|---|---|---|
| Quicken Simplifi | 8 (producto, cash flow, presupuesto, inversiones, jubilación, ahorro, precios, índice de ayuda) | Ninguno. Los artículos de ayuda no se leyeron uno por uno | Requiere cuenta |
| Copilot Money | 10 (inicio, Dispatch con 29 entradas, colecciones de ayuda, 1 artículo completo) | Las colecciones de ayuda solo muestran títulos | Requiere cuenta |
| Wallet (BudgetBakers) | 6 (producto, funciones, descarga, índices de ayuda) | `web.budgetbakers.com` solo muestra el logo y pide iniciar sesión. Precios no encontrados en lo leído | Requiere cuenta |
| Spendee | 5 (inicio, funciones, precios, ayuda, artículo de monedas) | Ninguno | Requiere cuenta |
| Money Manager (Realbyte) | Inicio, política de privacidad y **ficha de Google Play** (leída en el navegador integrado; el lector simple la cortaba) | `help.realbyteapps.com` bloquea el acceso automático (403) | Edición desde PC por Wi-Fi (según la ficha) |
| Mobills | 8 (inicio, precios, cuentas digitales, 5 secciones de ayuda) | **`mobillsapp.com` es un dominio estacionado en GoDaddy, no el sitio oficial.** El oficial es **`mobills.com.br`** (ayuda: `ajuda.mobills.com.br`). `mobills.zendesk.com` devuelve 403 | `web.mobills.com.br` (requiere cuenta) |
| Fintonic | 8 (inicio, descarga, productos, score, seguridad, préstamos, ayuda, bancos) | La página de préstamos devolvió solo el título | — |
| Goodbudget | 8 (inicio, cómo funciona, qué incluye, precios, 4 de ayuda) | Ninguno | Requiere cuenta |
| Empower | 9 (`/tools` y sus herramientas) | **`empower.com/personal-dashboard` da 404.** La dirección vigente es **`empower.com/tools`** | Requiere registro |
| Tiller | 8 (inicio, precios, plantilla Foundation, AutoCat, correo diario, plantillas de la comunidad, ayuda) | `tillerhq.com` redirige a **`tiller.com`** (mismo producto) | Funciona sobre Google Sheets o Excel |

## 1. Lo más relevante de cada plataforma

- **Quicken Simplifi** [PÁGINA]:
  - Proyección del saldo de cada cuenta hasta un año hacia adelante, con ingresos recurrentes, facturas detectadas y gastos planeados, y alerta por umbral de saldo.
  - "Spending Plan" con cuánto queda por día.
  - Listas de seguimiento por categoría o comercio con tope mensual.
  - Inversiones con rendimiento ponderado por tiempo y por dinero.
  - Planificador de jubilación con hasta 15 variables y escenarios alto, esperado y bajo.
  - Puntaje de salud financiera de 9 áreas, marcado como "próximamente".
  - Asistente "Quicken AI".
  - Precio USD 3,99 o 6,99 por mes, facturado anual (no está claro cuál es el precio tachado). Aclaran que no funciona fuera de EE. UU. y Canadá.
- **Copilot Money**:
  - Asistente que trabaja en segundo plano, detecta cambios de gasto y deja sugerencias para aprobar [NOVEDADES].
  - Personalidades del asistente [PÁGINA].
  - Informes "Mes en revisión" y "Año en revisión" [NOVEDADES].
  - Dividir un gasto en 3, 6 o 12 meses [NOVEDADES].
  - Metas sugeridas a partir de pagos anuales recurrentes [NOVEDADES].
  - Alertas de saldo bajo y de gastos grandes [PÁGINA].
  - Conector MCP de solo lectura para Claude y ChatGPT [NOVEDADES].
  - Hogar de hasta 3 personas, todavía "próximamente" [PÁGINA].
  - USD 9 por mes o USD 109 por año [PÁGINA].
- **Wallet (BudgetBakers)** [PÁGINA]:
  - Pagos planificados con recordatorios.
  - Alertas proactivas de exceso de gasto.
  - Inversiones y cripto dentro del patrimonio.
  - Grupos compartidos.
  - Modo sin conexión.
  - Importación CSV, XLS y OFX.
  - API REST y conector MCP.
- **Spendee**:
  - Billeteras compartidas para el hogar o un viaje [PÁGINA].
  - Reconocimiento de transferencias propias para que no cuenten como gasto [PÁGINA].
  - Cotización editable por movimiento ("la que realmente obtuviste") [DOCS].
  - Ocultar importes al sacudir el teléfono [DOCS].
  - Tiene páginas para Argentina (`/es/ar/`), que no se leyeron.
  - De USD 0 a 7,99 por mes [PÁGINA].
- **Money Manager (Realbyte)** [PLAY]:
  - Contabilidad de doble entrada.
  - Tarjeta con importe a pagar e impago.
  - Transferencias programadas y repetidas.
  - Gráficos de evolución por activo.
  - **"Día base del mes" configurable.**
  - Exportación a Excel e importación CSV.
  - Edición desde la PC por Wi-Fi.
  - Puntaje 4,8 con 471 mil opiniones y más de 10 millones de descargas.
  - Dos pedidos de usuarios en las opiniones visibles: **conciliar el saldo de una cuenta a una fecha** y **dividir un gasto en dos categorías**.
- **Mobills (Brasil)**:
  - Tarjetas manuales con fecha de cierre y de vencimiento, compras en cuotas, adelantar cuotas, pagos parcial, total o adelantado, y límite de la tarjeta [DOCS-TÍTULO].
  - Proyección de saldo futuro [DOCS-TÍTULO].
  - Importación OFX y por notificaciones o SMS [DOCS-TÍTULO].
  - "Modo viaje" [DOCS-TÍTULO].
  - Open Finance Brasil [DOCS].
  - Asistente con IA por WhatsApp (Mobills PRO) [DOCS].
  - R$ 99,90 por año [PÁGINA].
- **Fintonic (España, México, Chile)**:
  - Agrega cuentas bancarias con las claves de banca online [PÁGINA].
  - "FinScore" de 0 a 900, que es un puntaje de crédito y no de salud financiera [PÁGINA].
  - No le cobra al usuario: gana dinero con las entidades conectadas y con la intermediación de préstamos y seguros [PÁGINA].
  - No figura Argentina.
- **Goodbudget**:
  - Método de **sobres**: los ingresos entran a "Disponible" y se reparten en sobres [DOCS].
  - **Sobres anuales**: se define el monto y la fecha de un gasto que ocurre cada año, y la app calcula cuánto apartar por período [DOCS].
  - Sobres de meta para gastos únicos [DOCS].
  - Cuentas de deuda con fecha estimada de libre de deudas, solo en la web [PÁGINA].
  - Sincronización del hogar entre dispositivos [PÁGINA].
  - Gratis con 20 sobres, o USD 10 por mes / USD 80 por año [PÁGINA].
- **Empower** [PÁGINA]:
  - Herramientas gratis de patrimonio neto (activos menos pasivos, con gráfico en el tiempo), análisis de cartera, planificador de jubilación con escenarios, planificador de ahorro, **fondo de emergencia con objetivo personalizado** y pago de deudas.
  - Su negocio es el asesoramiento patrimonial, desde USD 100.000 o 250.000 según la página. Orientado a EE. UU.
- **Tiller** [PÁGINA]:
  - Vuelca los bancos en planillas propias de Google Sheets o Excel.
  - Reglas AutoCat con condiciones de texto, institución y monto, aplicables a lo pasado.
  - Correo diario con saldos.
  - Plantillas de la comunidad: bola de nieve de deudas, patrimonio, impuestos trimestrales, comparación interanual.
  - USD 99 por año. Bancos de EE. UU.

## 2. Funciones nuevas evaluadas para Cuentas Claras

Para cada una:
1. Qué hace.
2. Dónde existe.
3. Cómo funciona.
4. Problema que resuelve.
5. Beneficio en Argentina.
6. Si funciona sin internet.
7. Si necesita servidor.
8. Si necesita una API externa.
9. Si genera costos.
10. Complejidad.
11. Prioridad.

### A · Incorporar al producto principal

**A1. Proyección del saldo día por día, con alerta de "te vas a quedar corto"**
1. Muestra cómo va a evolucionar el saldo de las cuentas en las próximas semanas o meses.
2. Simplifi (hasta un año) [PÁGINA]; Mobills [DOCS-TÍTULO]; PocketSmith (ya visto).
3. Saldo actual + ingresos recurrentes + vencimientos + resúmenes de tarjeta con sus cuotas futuras + gasto diario promedio, dibujados como una línea por fecha. Marca el primer día en que el saldo baja de un umbral.
4. El disponible real dice "cuánto tengo hoy", pero no "cuándo me falta".
5. Con cuotas, aguinaldo y vencimientos concentrados entre el 1 y el 10 de cada mes, saber qué día falta plata es clave. Cuentas Claras ya tiene lo que las referencias no: cuotas futuras por resumen.
6. Sí. 7. No. 8. No. 9. No.
10. Media: reutiliza disponible real, cuotas futuras y recurrentes.
11. **Alta.**

**A2. Calendario financiero del mes**
1. Una vista de calendario con vencimientos, cierres y vencimientos de tarjetas, cuotas, cobros esperados y aportes a metas.
2. Money Manager (calendario) [PLAY]; Mobills (calendario) [DOCS-TÍTULO]; Simplifi (facturas por fecha) [PÁGINA].
3. Junta en cada día lo que ya existe en la base. Al tocar un día, muestra el detalle.
4. Los pagos están repartidos en pantallas distintas.
5. Para monotributistas, junta en un solo lugar el pago del monotributo, el alquiler y las tarjetas.
6. Sí. 7. No. 8. No. 9. No.
10. Baja.
11. **Alta.**

**A3. Detección de aumentos, cargos inusuales y posibles duplicados**
1. Avisa cuando un servicio o suscripción subió, cuando una categoría se dispara contra su promedio y cuando hay dos cargos iguales en pocos días.
2. Copilot ("nota cuando cambia tu gasto") [PÁGINA]; Wallet (ejemplo "gastaste 15 % más") [PÁGINA]. Fintonic promete alertas, pero no publica la lista [PÁGINA].
3. Estadística local:
   - Último importe de un recurrente contra su mediana.
   - Gasto de la categoría en el mes contra el promedio de los 3 meses anteriores.
   - Mismo importe y comercio en 1 a 3 días.
4. Los aumentos pasan desapercibidos y los duplicados no se reclaman.
5. **Con inflación, prepagas, servicios y suscripciones aumentan seguido.** Ver "Edenor subió 18 % desde el mes pasado" es muy valioso. También resuelve el hallazgo de la auditoría: no hay aviso de duplicado al cargar a mano.
6. Sí. 7. No. 8. No. 9. No.
10. Media: reutiliza la clave de comercio y los recurrentes.
11. **Alta.**

**A4. Patrimonio neto y su evolución**
1. Activos (cuentas en pesos, dólares a la cotización elegida, inversiones e inmuebles cargados a mano) menos pasivos (tarjetas, préstamos), con un gráfico mes a mes.
2. Empower, Simplifi, Copilot, Wallet y Money Manager (gráficos por activo) [PÁGINA/PLAY].
3. Saldos a fin de cada mes desde los asientos. El valor de los activos manuales se actualiza a mano. Los dólares se valúan con la cotización vigente a cada fecha, para no mezclar con el disponible.
4. Ver si uno progresa de verdad, más allá del mes.
5. En Argentina mucha gente ahorra en dólares. **Ver el patrimonio en pesos y en dólares** muestra si se gana o se pierde frente a la inflación y el tipo de cambio.
6. Sí. 7. No. 8. No (cotizaciones manuales). 9. No.
10. Media.
11. **Alta.**

**A5. Plan para salir de deudas**
1. Ordena tarjetas y préstamos por estrategia (primero la más cara o primero la más chica), calcula la fecha en que quedás sin deudas y cuánto interés te ahorrás pagando un extra.
2. Empower (pago de deudas) [PÁGINA]; Goodbudget (cuentas de deuda) [PÁGINA]; Tiller (plantilla de bola de nieve) [PÁGINA]; YNAB (calculadora de préstamos, ya visto).
3. La persona carga la tasa de cada deuda (no se inventa). El cálculo se hace mes a mes con el pago elegido.
4. Pagar el mínimo de la tarjeta sin ver el costo real.
5. Las tasas de financiación de tarjetas y préstamos personales suelen ser altas y el "pago mínimo" es habitual. Mostrar el costo de financiarse es un servicio concreto.
6. Sí. 7. No. 8. No. 9. No.
10. Media.
11. **Alta.**

**A6. Provisión de gastos anuales y fondo de emergencia**
1. Para gastos que llegan una o dos veces por año (patente, seguro, ABL, inscripción escolar, vacaciones), calcula cuánto apartar por mes. Propone además un fondo de emergencia de N meses de gastos fijos.
2. Goodbudget (sobres anuales) [DOCS]; Copilot (metas sugeridas por pagos anuales) [NOVEDADES]; Empower (fondo de emergencia) [PÁGINA].
3. Usa las **metas existentes**: una meta "anual" con fecha que se renueva. Los recurrentes anuales detectados se ofrecen como meta. El fondo de emergencia toma el gasto fijo mensual desde los vencimientos.
4. Los gastos grandes que llegan de golpe desarman el mes.
5. Patente, ABL, seguros y vacaciones de enero o julio son golpes típicos. Para monotributistas, que no cobran aguinaldo, el fondo de emergencia es especialmente importante.
6. Sí. 7. No. 8. No. 9. No.
10. Baja: amplía metas y recurrentes.
11. **Alta.**

**A7. Simulador "¿Me conviene en cuotas?"**
1. Compara pagar de contado contra N cuotas (con o sin interés), con una inflación esperada que carga la persona. Muestra cómo impacta en el disponible y en la proyección (A1) de los próximos meses.
2. Ninguna referencia internacional lo tiene como herramienta. Lo más cercano son las conversaciones del asistente de Copilot [PÁGINA]; en Argentina, Piggy tiene una calculadora de cuotas con inflación y Finy responde "¿puedo pagarlo en 6 cuotas?".
3. Valor presente de las cuotas descontado por la inflación esperada, más la simulación sobre los resúmenes futuros de la tarjeta, que la app ya sabe calcular.
4. Decidir entre contado y cuotas a ojo.
5. **Las "cuotas sin interés" son una decisión diaria en Argentina.** Con inflación, a veces convienen y a veces no.
6. Sí. 7. No. 8. No (inflación manual). 9. No.
10. Media.
11. **Alta.** Es la función que más diferenciaría a Cuentas Claras de las referencias internacionales.

**A8. Conciliar el saldo y dividir un movimiento**
1. **Conciliar:** marcar "el saldo real de esta cuenta hoy es X". Si no coincide, propone un ajuste visible. **Dividir:** repartir un gasto en varias categorías (súper: comida y limpieza).
2. Pedidos explícitos de usuarios de Money Manager en Google Play [PLAY]; Goodbudget "Match" [DOCS]; Copilot divide gastos [NOVEDADES].
3. Conciliar: guarda el saldo verificado con fecha; la diferencia se registra como ajuste auditado. Dividir: la partida doble ya admite varios asientos por operación.
4. Con el tiempo los saldos se desvían de la realidad.
5. Mucho efectivo y billeteras virtuales hacen que el saldo de la app se aleje del real. También refuerza la auditoría de datos.
6. Sí. 7. No. 8. No. 9. No.
10. Baja.
11. **Alta.**

### B · Incorporar en futuras versiones

| # | Función | Dónde existe | Cómo funcionaría | Beneficio en Argentina | Sin internet | Servidor | API externa | Costo | Complejidad | Prioridad |
|---|---|---|---|---|---|---|---|---|---|---|
| B1 | **Inversiones manuales** (plazo fijo, FCI, CEDEAR, bonos, cripto) | Simplifi, Empower, Copilot, Wallet [PÁGINA] | Posiciones cargadas a mano, valuación manual, plazo fijo con tasa y vencimiento | Plazo fijo y FCI son el ahorro típico; avisa los vencimientos | Sí | No | No (con precios en vivo, sí) | No | Media | Media |
| B2 | **Salud financiera explicada** | Simplifi (9 áreas, "próximamente") [PÁGINA]; Fintonic (score de crédito) [PÁGINA] | Indicadores transparentes: meses de fondo de emergencia, deuda sobre ingresos, ahorro, gastos fijos sobre ingresos. Sin un número opaco | Da una guía sin parecer un score de crédito | Sí | No | No | No | Media | Media |
| B3 | **Informe anual y comparación interanual ajustada por inflación** | Copilot (año en revisión) [NOVEDADES]; Tiller (comparación interanual) [PÁGINA] | Totales por categoría y año; comparación real con un índice de precios que carga la persona o con tabla versionada con su fuente | Comparar en pesos nominales engaña; el ajuste muestra el gasto real | Sí | No | No | No | Media | Media |
| B4 | **Etiquetas** (viaje, negocio, deducible) | Money Manager, Copilot, Spendee, Simplifi [PLAY/NOVEDADES/DOCS/PÁGINA] | Etiquetas que cruzan categorías, con filtro en informes y exportación | Separar gastos del negocio y personales sirve al monotributista y al contador | Sí | No | No | No | Baja | Media |
| B5 | **Inicio de mes según el día de cobro** | Money Manager ("día base del mes") [PLAY]; Simplifi (plan) [PÁGINA] | Presupuesto e informes del 5 al 4, por ejemplo | Quien cobra los primeros días hábiles planifica por ciclo de cobro | Sí | No | No | No | Media (toca presupuesto e informes) | Media |
| B6 | **Adjuntar la foto del comprobante** | Money Manager, Wallet, Spendee [PLAY/PÁGINA/DOCS] | Imagen guardada en el teléfono junto al movimiento | Respaldo para garantías y para el contador | Sí | No | No | No (ocupa espacio) | Media | Media |
| B7 | **Intereses de tarjeta y pago mínimo** | Money Manager (importe a pagar e impago) [PLAY]; Mobills (pagos parcial, total y adelantado) [DOCS-TÍTULO] | Saldo financiado con la tasa que carga la persona; costo de pagar el mínimo | Hace visible el costo de financiarse | Sí | No | No | No | Media | Media (se complementa con A5) |
| B8 | **Precancelar cuotas** | Mobills ("adelantar cuotas") [DOCS-TÍTULO] | Pagar cuotas futuras de un plan y recalcular los resúmenes | Hay comercios con descuento por precancelar | Sí | No | No | No | Media | Baja |
| B9 | **Hogar compartido** (pareja o familia) | Simplifi (1 persona más), Copilot (3, "próximamente"), Goodbudget, Spendee, Wallet [PÁGINA] | Sincronización cifrada de extremo a extremo entre teléfonos | La economía familiar es una demanda real | Parcial | **Sí** | No | **Sí (hosting)** | **Alta** | Media: hay que decidir cómo no romper "tus datos no salen del teléfono" |
| B10 | **Cuentas por cobrar y gastos con terceros** | Gasti, Piggy, Spendee; ShareCost (BudgetBakers) [DOCS] | Registro local de "me deben" o "debo" a personas, sin que ellas usen la app | Préstamos entre amigos o familia, sin servidor | Sí | No | No | No | Baja | Media |
| B11 | **Asistente con IA externa** (ya aprobado como prueba) | Simplifi, Copilot, Mobills (WhatsApp), Wallet y Copilot (MCP) [PÁGINA/DOCS/NOVEDADES] | El modelo consulta herramientas que calculan sobre la base local; cada número citado se verifica contra esas herramientas; opcional y con aviso | Preguntas en lenguaje natural sobre la situación propia | No | **Sí (proxy para la clave)** | **Sí** | **Sí (≈ USD 0,0005 por pregunta con Haiku 5.5)** | Media | Media: después de que el producto principal esté sólido |

### C · No incorporar por ahora

| Función | Dónde existe | Por qué no ahora |
|---|---|---|
| Planificador de jubilación | Simplifi, Empower [PÁGINA] | Necesita supuestos de rendimiento e inflación a 30 años muy inciertos en Argentina, y es fácil que parezca asesoramiento. Mejor reforzar metas de largo plazo (A6) |
| Método de sobres completo | Goodbudget [DOCS] | Duplicaría el presupuesto flexible y el disponible real ya implementados. Se toma solo lo valioso: sobres anuales (A6) |
| Importar desde SMS o notificaciones | Money Manager (Android), Mobills [PÁGINA/DOCS-TÍTULO] | Una app web no puede leer SMS; haría falta una app nativa y permisos sensibles. Money Manager declara que puede enviar el contenido de los SMS a su servidor |
| Correo diario de saldos | Tiller [PÁGINA] | Necesita servidor de correo y manda datos financieros por email; Tiller mismo advierte que es información sensible. Lo reemplazan los avisos dentro de la app (A3) |
| Comparador de préstamos y seguros, score de crédito | Fintonic [PÁGINA] | Es un modelo de negocio con conflicto de interés y requiere regulación. No suma a la utilidad para la persona |
| Cotizaciones y precios en vivo | Wallet, Spendee (fuente no indicada) [PÁGINA/DOCS] | Requiere un servicio externo con condiciones a revisar. Por ahora se mantiene la carga manual con fecha y tipo |
| Integración con planillas (Sheets, Excel) en vivo | Tiller [PÁGINA] | La exportación CSV ya cubre el caso; sincronizar en vivo necesita servidor y OAuth |
| Modo viaje | Mobills [DOCS-TÍTULO] | Se cubre con cuentas en dólares y etiquetas (B4) |
| Conector MCP para asistentes externos | Copilot, Wallet [NOVEDADES/PÁGINA] | Expone los datos a terceros; contradice el diferenciador local. Se reevalúa después de B11 |

## 3. Orden recomendado

Si se aprueba, el orden recomendado para el grupo A es:
1. **A8 · Conciliar y dividir.** Es chico y refuerza la confianza en los datos; se conecta con la auditoría.
2. **A3 · Aumentos, inusuales y duplicados.**
3. **A2 · Calendario financiero.**
4. **A1 · Proyección diaria del saldo.**
5. **A7 · ¿Me conviene en cuotas?** Usa la proyección del punto 4.
6. **A6 · Gastos anuales y fondo de emergencia.**
7. **A5 · Plan de deudas.**
8. **A4 · Patrimonio neto.**

Todas funcionan sin internet, sin servidor y sin costo, y se apoyan en lo que ya existe (partida doble, cuotas, recurrentes, metas, dólares). Ninguna duplica un módulo.

## 4. Fuentes

Quicken: <https://www.quicken.com/products/simplifi/> · <https://www.quicken.com/features/projected-cashflow> · <https://www.quicken.com/products/pricing-comparison-products> · <https://support.simplifi.quicken.com/en/>
Copilot: <https://copilot.money/> · <https://www.copilot.money/dispatch> · <https://help.copilot.money/>
BudgetBakers: <https://budgetbakers.com/en/products/wallet/> · <https://budgetbakers.com/en/products/wallet/features/> · <https://help.budgetbakers.com/wallet>
Spendee: <https://www.spendee.com/features/> · <https://www.spendee.com/pricing/> · <https://www.spendee.com/help/currency-exchange-rate/>
Money Manager: <https://www.realbyteapps.com/> · <https://play.google.com/store/apps/details?id=com.realbyteapps.moneymanagerfree>
Mobills: <https://www.mobills.com.br/> · <https://www.mobills.com.br/pricing/> · <https://ajuda.mobills.com.br/>
Fintonic: <https://www.fintonic.com/> · <https://www.fintonic.com/es-ES/score-financiero/> · <https://fintonic.ladesk.com/>
Goodbudget: <https://goodbudget.com/how-it-works/> · <https://goodbudget.com/signup> · <https://goodbudget.com/help/customize-your-goodbudget/goals-and-annuals/>
Empower: <https://www.empower.com/tools> · <https://www.empower.com/tools/net-worth> · <https://www.empower.com/tools/emergency-fund> · <https://www.empower.com/tools/debt-paydown>
Tiller: <https://tiller.com/> · <https://tiller.com/pricing/> · <https://tiller.com/how-tiller-works/autocat/> · <https://tiller.com/community-templates/>
