# PLAN-PRODUCTO · Contador Personal Inteligente (Alegra)

**Metodología:** Alegra · Ingeniería de Producto por Referencia
**Versión:** 0.1 — borrador para aprobación
**Fecha:** 27/11/2026
**Estado:** ⏸️ Esperando aprobación. No se programó nada, no se contrató ni se publicó nada.

> **Cómo leer las etiquetas de evidencia**
> - **[OBS]** Observado: comprobado en documentación oficial o en la fuente citada.
> - **[SEC]** Fuente secundaria: reseña, comparativa o prensa; razonablemente confiable pero no oficial.
> - **[INF]** Inferido: deducido a partir de la evidencia, no comprobado.
> - **[DESC]** Desconocido: no se pudo comprobar en esta ronda.
> - **[EST]** Estimación propia (costos, plazos).

---

## Índice

0. Enfoque de investigación y limitaciones de esta ronda
1. Resumen ejecutivo
2. Público objetivo
3. Auditoría del proyecto existente (lo que ya tiene Alegra)
4. Referencias investigadas (investigación internacional)
5. Benchmark y matriz de funcionalidades
6. Integraciones argentinas reales (ARCA, bancos, billeteras)
7. Propuesta de producto: mapa funcional y módulos
8. Función diferencial: conciliación inteligente
9. Propuesta visual propia
10. Arquitectura técnica (sin contratar hosting)
11. Seguridad y privacidad
12. Modelo comercial y costos
13. Roadmap por etapas
14. Validación y criterios de aceptación
15. Diferenciadores competitivos
16. Riesgos y limitaciones
17. Recomendación estratégica
18. Decisiones que necesito de vos
19. Fuentes consultadas

---

## 0. Enfoque de investigación y limitaciones de esta ronda

**Enfoque.** Investigar → seleccionar → diseñar → integrar. Para cada referencia busqué documentación oficial primero y, cuando no la hubo, fuentes secundarias identificadas como tales. Para Argentina priorizé los sitios de ARCA, BCRA y Mercado Pago Developers.

**Limitaciones que tenés que conocer antes de aprobar:**

1. **Buffolio no se pudo identificar como app de finanzas personales.** La única coincidencia es *Buffolio Limited* (Hong Kong) y el sitio buffol.io (水牛網), un servicio de análisis bursátil en chino que anunció su cierre el 5/10/2024. **[OBS]** No encontré ninguna app de contador personal con ese nombre. Puede ser un error de escritura o una app de nicho. **Necesito el enlace o la tienda donde la viste** (ver §18). Mientras tanto, tomé a **Monarch Money** como referencia principal provisoria, porque es la que mejor cubre la "visión financiera integral" que pediste.
2. **REA (morluto/rea) no se usó todavía.** Existe como proyecto MIT en GitHub y npm **[SEC]**, pero está orientado a apps nativas y binarios (automatiza Hopper Disassembler) y hay copias falsas con troyanos circulando **[SEC]**. Además, las apps de referencia requieren cuenta y, en general, conexión bancaria de EE. UU. **No afirmo haber hecho ingeniería inversa de ninguna pantalla.** Propongo, después de tu aprobación, una ronda de observación con navegador sobre las versiones web/demos públicas (y con cuentas de prueba que vos autorices), guardando capturas en `/evidencias`. Ver §13, Etapa 0.
3. **No pude verificar en esta ronda:** precios de Quicken Simplifi, Mobills y Fintonic; cobertura real de Belvo/Prometeo en bancos argentinos; endpoints del "Account Money Report" de Mercado Pago para cuentas personales. Están marcados **[DESC]** donde corresponde.
4. **Precios en USD de apps extranjeras** provienen mayormente de reseñas de 2026 **[SEC]**; confirmar en el sitio oficial antes de citarlos públicamente.

---

## 1. Resumen ejecutivo

**Qué se construye.** Un *contador personal inteligente* para personas que viven en Argentina: un único lugar para ver cuánto dinero hay, cuánto se debe, qué vence, cómo viene el mes y qué pasa con la situación fiscal ante ARCA — con registro por texto, voz y foto de comprobantes, y una IA que responde con los datos reales del usuario y muestra los movimientos que respaldan cada respuesta.

**Qué problema resuelve.** Las apps líderes del mundo (Monarch, YNAB, Copilot, PocketSmith, Rocket Money) dependen de agregadores bancarios de EE. UU./Europa (Plaid, MX, etc.) que **no cubren bancos argentinos**. En Argentina no existe todavía un sistema de finanzas abiertas operativo **[SEC]**. Las apps locales y las billeteras (por ejemplo, el asistente *Mago* de Mercado Pago **[SEC]**) ven solo su propio ecosistema. Resultado: el argentino tiene su información repartida entre bancos, tarjetas con cuotas, Mercado Pago, efectivo, dólares y ARCA, y nadie la une.

**La apuesta de producto.**
- **Funcionar sin integraciones automáticas** desde el día 1 (registro conversacional + lectura de comprobantes + importación de archivos), y sumar integraciones solo donde existan de verdad.
- **Núcleo contable de partida doble** (cada peso tiene origen y destino), para que nada se duplique entre módulos.
- **Conciliación inteligente** como diferencial: ticket + resumen de tarjeta + Mercado Pago + factura = una sola compra.
- **Cuotas, tarjetas y bimonetario (ARS/USD)** como ciudadanos de primera, no como "categorías".
- **IA como capa de interpretación**, nunca como calculadora: los números salen de consultas determinísticas.

**Recomendación de arranque.** MVP *local-first* (datos en el dispositivo del usuario, ejecución local), reutilizando el stack ya probado en Aula Fácil. Sin hosting pago hasta validar.

---

## 2. Público objetivo

| Segmento | Necesidad principal | Prioridad |
|---|---|---|
| **Monotributista / autónomo** (incluye dueños de pequeños negocios — el público de *Cuentas Claras*) | Separar lo personal de lo del negocio, controlar topes de facturación del Monotributo, vencimientos | **1 (núcleo)** |
| **Asalariado con tarjetas en cuotas** | Saber cuánto debe realmente, cuánto le queda después de los compromisos | 1 |
| **Hogar / familia** | Gastos compartidos, presupuestos por integrante, servicios, escolares | 2 |
| **Persona con ahorro en USD o inversiones** | Patrimonio neto bimonetario, evolución | 3 |

Hipótesis de lanzamiento **[INF]**: empezar por *monotributista + tarjetas en cuotas*, porque es donde las apps extranjeras no sirven y donde Alegra ya tiene público (Alegra Organiza / Cuentas Claras).

---

## 3. Auditoría del proyecto existente

Revisé el equipo, las sesiones anteriores de Claude y la memoria de Alegra.

### 3.1 Qué encontré

| Elemento | Dónde | Estado | Clasificación |
|---|---|---|---|
| **Proyecto de software "contador personal"** | — | **No existe en el disco** ni en sesiones anteriores. Sólo aparece mencionado como ejemplo en la skill de metodología. | **DESARROLLAR** |
| **Investigación competitiva previa** (Monarch, YNAB, Buffolio…) | Sesiones anteriores | **No hay registros.** Búsquedas por "Buffolio", "Monarch", "finanzas personales", "contador personal": sin resultados. | Se inicia en este plan |
| **Cuentas Claras** | Memoria Alegra §5.3; tienda Tiendanube | Producto propio vigente: control de gastos personales para dueños de negocio. Formatos: Excel, impreso/anillado y PDF A4 de 80 páginas. Se vende en la tienda **solo en PDF**, $4.900 lanzamiento / $6.500 regular (1/11/2026). | **CONSERVAR + INTEGRAR**: es la estructura de categorías y el público semilla. La app puede ser su "versión inteligente". No se modifica el producto actual. |
| **Alegra Organiza** | Memoria Alegra §5.2 | Planillas/cuadernos para comercios: ventas, gastos, medios de pago. | **INTEGRAR (futuro)**: puente "negocio ↔ personal" para monotributistas. |
| **Alegra Cotiza** | Repo privado `alegra-cotiza` | Estado y stack no registrados. | **AUDITAR** cuando se conecte GitHub (el conector falló en esta sesión). |
| **Stack de Aula Fácil** | `C:\Users\User\aula facil` (solo lectura del `package.json`) | Next.js 16, React 19, TypeScript, Tailwind 4, Supabase (SSR), Anthropic SDK, zod, exceljs, @react-pdf/renderer. Despliegue en Vercel. | **REUTILIZAR patrones** (no el código del dominio educativo): estructura, validación con zod, exportación a Excel/PDF, llamadas a IA desde el servidor. **No se toca Aula Fácil.** |

### 3.2 Conclusión de auditoría
No hay funcionalidades instaladas que eliminar, reemplazar o romper. El nuevo proyecto se crea **en una carpeta propia**, sin modificar Aula Fácil, Cuentas Claras ni la tienda.

---

## 4. Referencias investigadas

> Para cada una: lo que importa para nuestro producto. Precios en USD salvo aclaración.

### 4.1 Monarch Money — *referencia principal provisoria (visión integral)*
- **Funciones:** cuentas, presupuesto, flujo de caja, patrimonio neto, objetivos, acceso compartido para el hogar. **[SEC]**
- **IA:** "AI Assistant" anunciado en su *Winter Release* (18/12/2025): preguntas en lenguaje natural sobre gastos, flujo y patrimonio, más resumen semanal. **[OBS — blog oficial]**
- **Precio:** Core USD 14,99/mes o 99,99/año; un nivel superior "Plus" ~USD 199/año con proyección de retiro. **[SEC]** Sin plan gratuito permanente. **[SEC]**
- **Aprendizaje:** el valor está en *una sola foto de todo* + hogar compartido + asistente conversacional.
- **Limitación para Argentina:** depende de agregadores de EE. UU.; no conecta bancos argentinos. **[INF]**

### 4.2 YNAB — *asignación del dinero*
- **Método:** "cada peso tiene un trabajo" (presupuesto base cero). **[SEC]**
- **Precio:** USD 14,99/mes o 109/año; 34 días de prueba sin tarjeta; una suscripción cubre hasta 6 personas. **[SEC]**
- **Aprendizaje:** el presupuesto como *asignación del saldo disponible*, no como pronóstico. Muy valorado, curva de aprendizaje alta. **[SEC]**

### 4.3 Copilot Money — *UX y categorización*
- **Precio:** ~USD 13/mes o 95/año; sin Android (iPhone, iPad, Mac, web). **[SEC]**
- **Aprendizaje:** categorización automática que aprende de correcciones; revisión de movimientos nuevos como "bandeja de entrada". **[SEC/INF]**

### 4.4 Rocket Money — *suscripciones*
- **Modelo:** plan gratuito + Premium "pagá lo que quieras" ~USD 7–14/mes; negociación de facturas cobrada aparte por resultado. **[SEC]**
- **Aprendizaje:** detección de cargos recurrentes y alertas de suscripciones. La negociación de facturas no aplica a Argentina. **[INF]**

### 4.5 PocketSmith — *proyecciones*
- **Planes (captura de mayo 2026):** Free (manual, sin bancos), Foundation USD 14,95/mes (9,99 anual) con 10 años de proyección, Flourish USD 24,95/mes con 30 años, Fortune USD 39,95/mes con 60 años. **[SEC]**
- **Aprendizaje:** calendario de ingresos/gastos futuros y proyección de saldo día por día; escenarios "¿qué pasa si…?".

### 4.6 Wallet by BudgetBakers, Spendee, Money Manager
- **Wallet:** freemium; premium ~€4,49 (varía por país). **[SEC]** Fuerte en multi-cuenta y multi-moneda.
- **Spendee:** Premium USD 5,99/mes o 35,99/año; plan Plus USD 1,99/mes sin sincronización bancaria. **[OBS — página oficial]** Billeteras compartidas.
- **Money Manager (Realbyte):** gratis con publicidad + €4,99 pago único sin publicidad. **[SEC]** Muy usado en Latinoamérica para registro manual rápido. **[INF]**

### 4.7 Quicken Simplifi, Mobills, Fintonic
- **[DESC]** Precios y funcionalidades no verificados en esta ronda. Fintonic (España) y Mobills (Brasil) son relevantes como referencias hispano/lusoparlantes; quedan para la ronda de evidencias.

### 4.8 Argentina y Latinoamérica
- **Mercado Pago:** relanzó su asistente con IA *Mago* (más de 100 funciones, set. 2026) y antes un Asistente Personal para pagar, transferir, crear recordatorios y consultar gastos **[SEC — iProfesional]**. Lanzó tarjeta de crédito sin costo de mantenimiento (jul. 2026) **[SEC]**. **Implicancia:** competir en "IA dentro de la billetera" no tiene sentido; nuestro valor es **unir todas las billeteras, bancos, tarjetas y ARCA**, que Mago no hace. **[INF]**
- **Apps nuevas con IA en la región** (Finvot: categoriza desde email/WhatsApp/Apple Pay; Finno; Finanfy) **[SEC — App Store]**: confirman la tendencia de registro automático por canales alternativos.

### 4.9 Patrones de usuarios (quejas recurrentes en reseñas) **[SEC/INF]**
- Conexiones bancarias que se cortan y obligan a reconectar.
- Duplicados al cruzar cuentas o transferencias entre cuentas propias.
- Precios altos y aumentos sucesivos (YNAB).
- Curva de aprendizaje alta (YNAB) vs. apps simples que no dan visión de conjunto.
- Ausencia de Android (Copilot).
→ **Nuestras respuestas:** no depender de conexiones frágiles, conciliación anti-duplicados, onboarding guiado, PWA para cualquier celular.

---

## 5. Benchmark y matriz de funcionalidades

### 5.1 Matriz comparativa (resumen)

| Funcionalidad | Monarch | YNAB | PocketSmith | Rocket | Copilot | Wallet/Spendee | MP (Mago) | **Proyecto Alegra** |
|---|---|---|---|---|---|---|---|---|
| Visión integral (cuentas+deudas+patrimonio) | ✅ | Parcial | ✅ | Parcial | ✅ | Parcial | Solo MP | **Sí — núcleo** |
| Presupuesto por asignación | Parcial | ✅ | Parcial | Parcial | Parcial | Parcial | — | **Sí (modo opcional)** |
| Proyección de saldo futuro | Parcial | — | ✅ | — | Parcial | — | — | **Sí (cierre de mes + 12 meses)** |
| Suscripciones/recurrentes | Parcial | — | Parcial | ✅ | Parcial | Parcial | DESC | **Sí** |
| Asistente IA conversacional | ✅ | DESC | DESC | DESC | DESC | DESC | ✅ (solo MP) | **Sí, con citas a movimientos** |
| Lectura de tickets/facturas | DESC | — | — | — | DESC | DESC | DESC | **Sí — diferencial** |
| Cuotas de tarjeta argentinas | — | — | — | — | — | — | Parcial | **Sí — diferencial** |
| Bimonetario ARS/USD (oficial/MEP) | — | — | Multi-moneda | — | — | Multi-moneda | Parcial | **Sí** |
| ARCA / Monotributo | — | — | — | — | — | — | — | **Sí — diferencial** |
| Conexión bancos argentinos | — | — | — | — | — | DESC | — | **Por archivo; API cuando exista** |
| Hogar compartido | ✅ | ✅ (6) | Parcial | — | DESC | ✅ | — | **Sí (Etapa 5)** |

(— = no lo ofrece o no aplica a Argentina; DESC = no verificado.)

### 5.2 Tabla de incorporación

| Funcionalidad | Mejor resuelta por | Cómo funciona | Problema que soluciona | Qué incorporamos | Complejidad | Prioridad |
|---|---|---|---|---|---|---|
| Visión integral | Monarch | Panel único con cuentas, flujo, patrimonio, objetivos | Información dispersa | Panel con *disponible real = saldos − compromisos* | Media | **P1** |
| Asignación del dinero | YNAB | Presupuesto base cero sobre saldo disponible | Gastar lo que ya está comprometido | Modo "sobres" opcional + presupuesto simple por defecto | Media | P2 |
| Proyecciones | PocketSmith | Calendario de eventos futuros → saldo proyectado | Sorpresas a fin de mes | Proyección de cierre de mes (P1) y escenarios (P3) | Media/Alta | P1/P3 |
| Suscripciones | Rocket Money | Detección de cargos periódicos | Pagos olvidados | Detector de recurrentes + alertas de aumento | Media | P2 |
| UX de categorización | Copilot | Bandeja de revisión + aprendizaje de correcciones | Categorizar es tedioso | Bandeja "Para revisar" + reglas aprendidas | Media | **P1** |
| Registro conversacional | MP Mago / apps IA | Texto o voz → movimiento | Fricción de carga | "Gasté 12.500 en el súper con la Visa en 3 cuotas" → borrador para confirmar | Media | **P1** |
| Lectura de comprobantes | Apps IA regionales | Foto/PDF → datos estructurados | Tickets que se pierden | Ticket, factura AFIP/ARCA (con QR), resumen de tarjeta en PDF | Alta | P2 |
| Conciliación | (nadie lo resuelve bien en AR) | Agrupar evidencias de una misma operación | Duplicados | Motor de conciliación (§8) | Alta | P2 |
| Adaptación Argentina | (nadie) | Cuotas, ARCA, USD MEP, Monotributo | Apps extranjeras no sirven | Módulos D y E | Alta | **P1–P3** |

---

## 6. Integraciones argentinas reales

> **Principio:** no existe una API universal de ARCA ni de los bancos. Toda función debe tener un **camino manual o por archivo** que funcione sin integración.

### 6.1 Resumen por fuente

| Fuente | Integración oficial | Requisitos / restricciones | Camino sin integración | Estado |
|---|---|---|---|---|
| **ARCA – facturación electrónica (emitir)** | Web services `wsfev1` (A, B, C, M sin detalle de ítems; CAE/CAEA), `wsmtxca` (con ítems), `wsfexv1` (exportación) **[OBS]** | Certificado X.509 emitido por ARCA; alta en homologación vía WSASS y en producción vía "Administrador de Certificados Digitales" con clave fiscal; asociar el certificado al servicio; autenticación con WSAA **[OBS]** | El usuario factura en "Comprobantes en línea" y nosotros importamos | Técnicamente posible. **No es prioridad** (somos contador personal, no facturador). Etapa 3+, opcional |
| **ARCA – comprobantes emitidos y recibidos** | **No hay web service público equivalente a "Mis Comprobantes"** en el catálogo **[OBS — catálogo de WS]** | Portal "Mis Comprobantes" con clave fiscal; descarga CSV/Excel/PDF hasta 365 días **[SEC]**. Advertencias: notas de crédito que figuran sumando, moneda extranjera a revisar, formato de CSV que cambió **[SEC]** | **Importador del CSV/Excel de Mis Comprobantes** con normalización de signos | **P1 por archivo** |
| **ARCA – constatación de comprobantes** | `WSCDCV1`: verifica si un comprobante recibido está autorizado **[OBS]** | Certificado propio + autorización del servicio | Validación por QR del comprobante (datos impresos) | Etapa 3 |
| **ARCA – situación fiscal / padrón** | `ws_sr_constancia_inscripcion`, `ws_sr_padron_a4/a10/a13/a100` **[OBS]**. Desde 11/2/2026 `getPersona_v2` suma `fechaSolicitud` opcional **[OBS]** | Pensados para organismos/sistemas externos; requieren certificado y autorización. **Alcance exacto para una app personal: [DESC]**, a verificar en homologación | El usuario carga CUIT, régimen y categoría; o sube la constancia en PDF | Manual P1; WS Etapa 3 |
| **Monotributo – categoría, topes, recategorización** | No hay WS de "estado del monotributo" en el catálogo **[OBS]**. Escalas públicas actualizadas semestralmente (recategorizaciones de feb. y ago. 2026) **[SEC]** | Las escalas cambian dos veces por año: deben cargarse como **tabla versionada** con fecha de vigencia y fuente | Tabla de escalas mantenida por Alegra + facturación importada → semáforo de tope | **P1 (manual) — diferencial** |
| **Vencimientos** | No hay WS de vencimientos en el catálogo **[OBS]** | Calendario publicado por ARCA según terminación de CUIT | Calendario cargado por Alegra (versionado) + vencimientos propios del usuario | P1 |
| **Pago de obligaciones (VEP)** | `SETIWS-PAGO-API` existe, pero para **organismos externos** **[OBS]** | No aplica a una app personal **[INF]** | Recordatorio + enlace a ARCA; registrar el pago | No automatizable |
| **Ganancias / IVA / Bienes Personales** | Hay servicio de presentación de DDJJ para casos específicos **[OBS]** | Fuera del alcance: implicaría actuar como contador | Reportes de apoyo (ingresos, gastos, patrimonio) para llevar al contador | Solo reportes |
| **Bancos** | Sistema de Finanzas Abiertas creado por Decreto 353/2025 (BCRA autoridad de aplicación, con ARCA, CNV, SSN, ANSES) **[SEC]**; a 2026 **sin estándares técnicos ni cronograma publicados** según Fiskil **[SEC]** | No hay API de cuentas de clientes disponible para terceros **[SEC/INF]**. Las APIs públicas del BCRA son estadísticas (cotizaciones, etc.) **[SEC]** | **Importación de extractos CSV/Excel/PDF** por banco (plantillas de mapeo) | Archivo P1; API cuando el SFA opere |
| **Agregadores (Belvo, Prometeo)** | Mencionados como agregadores regionales **[SEC]** | **Cobertura de bancos argentinos [DESC]**; probablemente mediante credenciales del usuario (scraping), lo cual **no vamos a hacer** (ver §11) | — | Evaluar solo si ofrecen consentimiento sin entregar la clave |
| **Tarjetas de crédito** | Sin API pública **[INF]** | — | **Lector de resumen PDF** (cierre, vencimiento, pago mínimo, cuotas pendientes) + carga manual de compras en cuotas | **P1 manual / P2 PDF** |
| **Mercado Pago** | Reports API: `release_report` (dinero liberado/disponible, CSV/XLSX, generación asíncrona) **[OBS]**; "Account Money Report" para movimientos del saldo **[OBS existencia / DESC endpoints]** | Pensado para **vendedores/integradores** con credenciales de aplicación; uso para una cuenta personal mediante OAuth: **[DESC]**, verificar | **Importar el reporte descargado desde la app/web de MP** | Archivo P1; OAuth Etapa 3 |
| **Otras billeteras** (Ualá, Naranja X, Brubank, Personal Pay, Modo) | **[DESC]** sin APIs públicas de movimientos conocidas | — | Importación de exportes, captura de comprobantes de transferencia (imagen), notificaciones reenviadas por email | Archivo/OCR |
| **Transferencias** | Sin API | — | Captura de comprobante de transferencia (imagen) → OCR → conciliación con extracto | P2 |
| **Préstamos y financiación** | Sin API | — | Alta manual con sistema francés/alemán, TNA/CFT → cronograma de cuotas generado | P1 manual |

### 6.2 Lo que hoy **no** puede automatizarse (declaración honesta)
- Descarga automática de movimientos bancarios y de tarjetas.
- Lectura automática de "Mis Comprobantes" sin intervención del usuario.
- Estado de deuda fiscal del contribuyente desde una app personal.
- Pago de VEP desde la app.
- Cálculo oficial de Ganancias o de la recategorización: **solo estimaciones orientativas**, con aviso de que no reemplazan a un contador matriculado.

---

## 7. Propuesta de producto: mapa funcional

### 7.1 Navegación (móvil primero)
Barra inferior de 5 destinos:
1. **Inicio** (panel)
2. **Movimientos** (lista + bandeja "Para revisar")
3. **➕ Registrar** (botón central: hablar · escribir · foto · importar)
4. **Compromisos** (tarjetas, cuotas, préstamos, vencimientos, ARCA)
5. **Más** (patrimonio, planificación, hogar, reportes, ajustes)

El **asistente** está disponible desde cualquier pantalla (botón flotante "Preguntar").

### 7.2 Módulos y alcance

| Módulo | Contenido | Etapa |
|---|---|---|
| **A. Panel** | Disponible real (saldos − compromisos del mes), saldos por cuenta, ingresos/gastos del mes, deuda total de tarjetas, próximos vencimientos (7 días), ahorro, patrimonio neto, **proyección de cierre de mes** | 1 |
| **B. Ingresos y gastos** | Manual, texto conversacional, voz (dictado → texto → borrador), foto de ticket, importación, categorización inteligente, recurrentes, compartidos, transferencias entre cuentas propias | 1–2 |
| **C. Cuentas y billeteras** | Bancos (caja de ahorro/cuenta corriente), efectivo, Mercado Pago y otras, inversiones, cuentas en USD | 1 |
| **D. Tarjetas y deudas** | Tarjetas con fecha de cierre y vencimiento, compras en cuotas (cuota X de N), cuotas pendientes por mes, resúmenes, préstamos con cronograma, intereses, deudas personales (a quién le debo / quién me debe) | 1 |
| **E. Centro fiscal ARCA** | Perfil fiscal (CUIT, régimen, categoría), facturación acumulada 12 meses vs. tope de categoría, vencimientos, historial documental, alertas, reportes para el contador. **Aviso permanente: no es asesoramiento contable profesional.** | 1 (manual) – 3 |
| **F. Patrimonio** | Propiedades, vehículos, ahorros, inversiones, bienes, deudas, evolución en ARS y USD | 5 |
| **G. Planificación** | Presupuesto mensual, objetivos, fondo de emergencia, compras planificadas, proyección 12 meses, escenarios | 4–5 |
| **H. Economía familiar** | Integrantes, gastos compartidos, presupuestos por integrante, rubros (escolares, servicios, alimentación, vivienda, salud, transporte) | 5 |
| **I. Asistente IA** | Preguntas en lenguaje natural respondidas con consultas determinísticas y **citas a los movimientos**; interpretación de comprobantes con pedido de confirmación | 1 (básico) – 4 |

### 7.3 Recorridos clave
1. **Primer uso (5 minutos):** crear cuentas → cargar tarjetas con fecha de cierre → cargar cuotas vigentes → ver "disponible real". Sin conexión bancaria.
2. **Gasto diario:** "Pagué 18.900 de nafta con débito Galicia" → borrador → confirmar (1 toque).
3. **Fin de mes de tarjeta:** subir PDF del resumen → la app concilia con las compras ya cargadas → muestra solo las diferencias.
4. **Monotributo:** importar CSV de Mis Comprobantes → semáforo de tope de categoría → alerta antes de la recategorización.
5. **Pregunta:** "¿Cuánto me queda después de pagar todo?" → respuesta con desglose y enlaces a cada compromiso.

### 7.4 Asistente IA — reglas de diseño
- La IA **traduce la pregunta a una consulta** sobre un catálogo cerrado de herramientas (p. ej. `gastos_por_categoria(periodo, categoria)`, `compromisos_pendientes(hasta)`, `comparar_periodos(a, b)`), que se ejecutan con SQL/código. **La IA no suma ni resta.**
- Toda respuesta incluye **"Basado en N movimientos"** con enlace a la lista filtrada.
- Si la pregunta es ambigua ("¿cuánto gasté en el súper?" sin período) usa un valor por defecto explícito ("este mes") y lo dice.
- Para comprobantes: devuelve datos con **nivel de confianza por campo**; por debajo del umbral, pide confirmación.
- Sin respuestas fiscales prescriptivas: ante "¿me tengo que recategorizar?" muestra los datos y la escala vigente, y recomienda consultar a un contador.

---

## 8. Función diferencial: conciliación inteligente

### 8.1 Modelo
Separar **evidencias** de **operaciones**:
- **Evidencia:** cualquier registro que prueba algo (ticket, línea del resumen de tarjeta, movimiento de Mercado Pago, factura electrónica, línea de extracto bancario, carga manual).
- **Operación:** el hecho económico único (la compra en el súper). Solo las operaciones impactan saldos y reportes.
- **Grupo de conciliación:** vínculo entre 1 operación y N evidencias, con estado (`automático`, `sugerido`, `confirmado`, `rechazado`) y puntaje.

Así, cuatro documentos de una misma compra **no pueden duplicar el gasto**: el gasto es la operación, no los documentos.

### 8.2 Datos utilizados
| Señal | Fuente | Peso [EST] |
|---|---|---|
| Importe exacto (en centavos) | todas | alto |
| Importe con tolerancia (propina, redondeo, percepciones, diferencia de cambio en USD) | ticket vs. tarjeta | medio |
| Fecha (ventana: ±3 días; tarjeta usa fecha de operación, no de cierre) | todas | alto |
| CUIT del comercio | factura, ticket con QR | muy alto |
| Nombre del comercio normalizado ("COTO CICSA 123" ≈ "Coto") | resumen, MP, ticket | medio |
| Medio de pago (últimos 4 dígitos, billetera) | ticket, resumen | alto |
| Número de operación / autorización / CAE | MP, ticket, factura | definitivo |
| Plan de cuotas (importe total = cuota × N) | resumen | alto para cuotas |

### 8.3 Algoritmo (determinístico, auditable)
1. **Normalizar** cada evidencia nueva (importe en centavos, moneda, fecha, comercio canónico, CUIT).
2. **Buscar candidatos** por bloqueo: misma moneda, ventana de fecha, importe ±tolerancia.
3. **Puntuar** con reglas ponderadas (tabla anterior). Coincidencia en ID de operación o CAE = 100.
4. **Decidir:**
   - ≥ 90 → vincular automáticamente (reversible).
   - 60–89 → **sugerencia** en la bandeja "Para revisar": *"¿Este ticket de Coto es la compra de la Visa del 12/11?"* Sí / No / Es otra.
   - < 60 → nueva operación.
5. **Casos especiales:**
   - **Cuotas:** 1 compra ↔ N líneas de resumen (una por mes). La operación se registra una vez con su plan; cada cuota es un *devengamiento* del pasivo, no un gasto nuevo.
   - **Pago de tarjeta:** transferencia banco → tarjeta es **movimiento entre cuentas propias**, no gasto.
   - **Mercado Pago con tarjeta:** el movimiento de MP y la línea de la tarjeta son la misma operación.
   - **Reintegros/devoluciones:** se vinculan a la operación original y la neutralizan.
6. **Aprender:** cada confirmación/rechazo ajusta alias de comercios y reglas del usuario (no se reentrena ningún modelo).
7. **Trazabilidad:** todo vínculo guarda quién/qué lo creó, puntaje y señales; se puede deshacer.

La IA solo interviene para **extraer** datos de imágenes/PDF y **normalizar nombres** difíciles; la decisión de vincular es del motor de reglas y del usuario.

---

## 9. Propuesta visual propia

### 9.1 Identidad
- **Nombre de trabajo:** "Cuentas Claras" (extensión natural del producto Alegra ya existente) — **decisión tuya** (§18). Alternativa neutra: "Mi Contador".
- **Personalidad:** calma, claridad, confianza. "Un contador amable que te explica, no que te reta."
- **Principios:** el número importante primero; cada número es tocable y lleva a su detalle; los colores comunican estado, no decoran.

### 9.2 Paleta (propia; no tomada de ninguna referencia)
| Rol | Color | Uso |
|---|---|---|
| Tinta principal | `#14342B` verde petróleo profundo | Títulos, barra, botones primarios |
| Fondo | `#F7F4EE` papel cálido | Fondo general (modo claro) |
| Superficie | `#FFFFFF` | Tarjetas |
| Acento positivo | `#2E8B6E` | Ingresos, metas alcanzadas |
| Atención | `#C98A1B` ámbar | Vencimientos próximos, revisar |
| Alerta | `#B4443A` terracota | Deuda vencida, tope superado |
| Neutro texto | `#3B3F3C` / `#6E736F` | Texto y secundarios |
| Modo oscuro | fondo `#0F1A17`, superficie `#17241F` | Mismos roles, contraste AA verificado al implementar |

Nunca se comunica estado **solo** con color: siempre ícono + texto ("Vence en 2 días").

### 9.3 Tipografía (licencias abiertas)
- **Inter** (UI) con **cifras tabulares** activadas para que los importes alineen.
- **Fraunces** solo para títulos grandes del panel (calidez editorial, coherente con Alegra).
- Importes: Inter semibold tabular; signo y moneda siempre visibles ("−$ 12.500,00", "US$ 300").
- Formato es-AR: punto de miles, coma decimal.

### 9.4 Componentes
Tarjeta de saldo · Fila de movimiento (ícono de categoría, comercio, cuenta, importe, chip de estado de conciliación) · Chip de cuota ("3/6") · Barra de tope de Monotributo · Tarjeta de vencimiento con cuenta regresiva · Sheet inferior de confirmación de borrador · Respuesta del asistente con "Ver N movimientos" · Estados vacíos con acción ("Todavía no cargaste tarjetas. Agregá la primera en 1 minuto") · Esqueletos de carga · Toasts de confirmación con "Deshacer".

### 9.5 Pantalla Inicio (jerarquía)
1. **Disponible real** (número grande) + "después de compromisos de noviembre".
2. Proyección de cierre de mes (línea simple con banda).
3. Próximos vencimientos (3).
4. Tarjetas: deuda total y próximo cierre.
5. Gastos del mes por categoría (barras horizontales, máximo 5 + "otros").
6. Patrimonio neto (ARS y USD) — compacto.

Se construirá un **prototipo navegable con datos ficticios** antes de la lógica (Etapa 1, paso 1), para que lo apruebes visualmente.

---

## 10. Arquitectura técnica (sin contratar hosting)

### 10.1 Decisión principal: *local-first*
Los datos financieros viven **en el dispositivo del usuario** durante la validación. Ventajas: costo cero de hosting, máxima privacidad, sin obligación de registrar una base en la nube con datos sensibles de terceros. La nube se suma después, como sincronización opcional cifrada.

### 10.2 Stack propuesto

| Capa | Tecnología | Justificación |
|---|---|---|
| Frontend | **Next.js 16 + React 19 + TypeScript + Tailwind 4**, como **PWA** instalable | Mismo stack que Aula Fácil (curva cero, patrones reutilizables); PWA = Android e iPhone sin tiendas |
| Base de datos local | **SQLite en el navegador (WASM, con OPFS)** o **IndexedDB vía Dexie** — elegir en Etapa 1 con una prueba técnica | SQL permite consultas determinísticas, reportes y el motor de conciliación; IndexedDB es más simple pero peor para consultas complejas |
| Validación | **zod** | Ya usado en Aula Fácil; un esquema único para formularios, importadores y salidas de IA |
| Servidor local | Rutas API de Next.js ejecutadas en la PC (`npm run dev`) | Guarda la clave de IA en `.env.local`, nunca en el navegador |
| IA | **Claude vía Anthropic SDK** (ya en Aula Fácil): Haiku 5.5 para extracción de comprobantes y categorización; Sonnet 5.5 u Opus 5.5 para el asistente | Lectura nativa de imágenes y PDF; salidas estructuradas; uso de herramientas para el asistente |
| OCR | La propia IA multimodal (sin OCR separado al inicio); QR de facturas ARCA decodificado localmente | Menos piezas; el QR da datos exactos (CUIT, CAE, importe) sin IA |
| Voz | Dictado del teclado del sistema / Web Speech API → texto → mismo flujo conversacional | Sin costo adicional; transcripción en servidor solo si hace falta |
| Exportes | **exceljs** y **@react-pdf/renderer** | Ya probados en Aula Fácil; reportes para el contador |
| Futuro nube | **Supabase** (Postgres + Auth + Storage + RLS) | Ya conocido; RLS por usuario; activar solo tras validar y con plan que permita uso comercial |
| Despliegue de prueba | Local. Vercel Hobby **solo** para demos personales no comerciales y **sin datos reales** | Respeta condiciones de Vercel Hobby |

### 10.3 Núcleo de datos consistente (sin módulos aislados)
Un único libro contable de **partida doble**:

```
usuario ─┬─ cuenta (tipo: banco | efectivo | billetera | tarjeta | préstamo | inversión | bien | deuda_personal; moneda)
         ├─ operacion (fecha, descripción, comercio, categoría, estado)
         │     └─ asiento (cuenta, importe_centavos, moneda, cotización)   ← la suma de asientos de una operación = 0
         ├─ plan_cuotas (operacion, n_cuotas, importe_cuota, primera_fecha)
         ├─ evidencia (tipo, archivo, datos_extraídos, confianza, origen)
         ├─ conciliacion (operacion ↔ evidencia, puntaje, señales, estado, autor)
         ├─ compromiso (vencimiento de tarjeta, cuota, servicio, obligación fiscal)
         ├─ perfil_fiscal (CUIT, régimen, categoría, vigencia)
         ├─ tabla_versionada (escalas monotributo, calendario de vencimientos; fuente + fecha)
         └─ auditoria (quién, qué, cuándo, antes/después)
```

- Todos los módulos (panel, tarjetas, patrimonio, hogar, ARCA) **leen del mismo libro**; ninguno guarda saldos propios.
- Importes en **enteros de centavos**; nunca `float`.
- Cotizaciones USD (oficial/MEP) registradas por fecha y fuente; los informes en USD declaran qué cotización usan.

### 10.4 Motores
- **Categorización:** reglas del usuario → alias de comercio → reglas por defecto (derivadas de las categorías de Cuentas Claras) → sugerencia IA (solo si nada coincide) → bandeja de revisión.
- **Conciliación:** §8.
- **Notificaciones:** locales del navegador/PWA (vencimientos, cierres, topes). Email/WhatsApp solo en etapa con nube.
- **Auditoría:** registro inmutable de cambios en la base local; exportable.

---

## 11. Seguridad y privacidad

### 11.1 Marco legal
- **Ley 25.326** de Protección de Datos Personales; la **AAIP** es la autoridad de aplicación **[OBS]**. Hay un proyecto de reforma en debate en el Congreso, **no sancionado** a nov. 2026 **[SEC]**. Diseñamos para cumplir la ley vigente y, en lo posible, los principios del proyecto (consentimiento, minimización, portabilidad, supresión).
- Datos financieros y fiscales: tratarlos como **sensibles en la práctica** aunque la ley no los liste como "datos sensibles" en sentido estricto **[INF]**.
- Cuando haya base en la nube con datos de terceros: evaluar **inscripción de la base de datos ante la AAIP**, política de privacidad y términos — **consultar con abogado antes del lanzamiento**.

### 11.2 Reglas técnicas
1. **Nunca pedir ni guardar clave fiscal ni claves bancarias.** Nada de scraping con credenciales del usuario.
2. Integraciones ARCA solo por mecanismos oficiales (certificado + autorización del servicio), con consentimiento explícito y revocable.
3. **Consentimiento explícito por fuente** ("Autorizo leer mis comprobantes importados para conciliarlos") con registro de fecha y alcance; revocación con un toque y borrado de lo obtenido.
4. Cifrado: local (almacenamiento del navegador + exportes cifrados con contraseña del usuario); en nube, cifrado en reposo y en tránsito, y cifrado adicional de documentos.
5. Control de accesos: un usuario = un espacio; en hogar, permisos por integrante (ver, cargar, administrar).
6. Registro de actividad visible para el usuario.
7. Documentos (tickets, facturas): guardar solo lo necesario; opción de conservar datos extraídos y descartar la imagen.
8. Retención: el usuario elige; borrado total de la cuenta en un paso con confirmación.
9. Clave de IA solo en servidor; nunca en el frontend ni en el repositorio; `.env*` fuera de Git.
10. IA: enviar solo el mínimo necesario (p. ej. la imagen del ticket, no todo el historial); revisar las políticas de retención del proveedor antes del lanzamiento.
11. Datos de prueba: **siempre ficticios**.

---

## 12. Modelo comercial y costos

### 12.1 Valores verificados vs. estimados
**Verificados (fuentes en §19):**
- Precios de competidores (§4): Monarch USD 99,99/año, YNAB USD 109/año, Copilot ~USD 95/año, PocketSmith desde USD 9,99/mes anual, Spendee USD 35,99/año. **[SEC/OBS]**
- Precio propio de referencia: **Cuentas Claras PDF $4.900 / $6.500** (tienda Alegra, 1/11/2026).
- Precios de IA (Anthropic, tabla al 3/11/2026), por millón de tokens: **Haiku 5.5** USD 0,10 entrada / 0,50 salida; **Sonnet 5.5** USD 2 / 10; **Opus 5.5** USD 4 / 20.

**Estimaciones [EST]** (supuestos explícitos; validar con mediciones reales en Etapa 2):
| Acción | Modelo | Tokens aprox. | Costo por acción |
|---|---|---|---|
| Leer un ticket (foto) | Haiku 5.5 | 2.000 entrada + 400 salida | ≈ USD 0,0004 |
| Leer un resumen de tarjeta (PDF 4 págs.) | Haiku 5.5 | 10.000 + 2.000 | ≈ USD 0,002 |
| Pregunta al asistente | Sonnet 5.5 | 6.000 + 600 | ≈ USD 0,018 |
| Registro conversacional de un gasto | Haiku 5.5 | 1.000 + 200 | ≈ USD 0,0002 |

**Usuario activo típico/mes [EST]:** 60 tickets + 4 resúmenes + 60 registros por texto + 40 preguntas ≈ **USD 0,8–1,0** de IA. Usuario intensivo: ≈ USD 3. Con caché de instrucciones se reduce.

### 12.2 Costos por etapa [EST]
| Concepto | Validación local | Lanzamiento pequeño (≤ 500 usuarios) |
|---|---|---|
| Hosting | USD 0 (local) | Plan de pago con uso comercial: **verificar precios vigentes** de Vercel Pro / alternativas antes de decidir |
| Base de datos/almacenamiento | USD 0 (en el dispositivo) | Supabase: **verificar** plan gratuito vs. Pro y si el gratuito admite producción con datos sensibles |
| IA | USD 5–20/mes (pruebas propias) | ≈ USD 1/usuario activo/mes |
| Integraciones ARCA | USD 0 (WS sin costo de uso conocido) [INF] | Igual; costo es de desarrollo y certificados |
| Agregadores bancarios | No se usan | **[DESC]** solo si aparece uno con consentimiento real |
| Dominio | No necesario | Costo anual bajo |
| Legal (privacidad, términos) | — | Honorarios a presupuestar |

### 12.3 Planes propuestos (precios a validar, no inventados)
| Plan | Incluye | Precio |
|---|---|---|
| **Gratis** | Registro manual y por texto, 3 cuentas, 1 tarjeta, panel, vencimientos | $0 |
| **Personal** | Cuentas/tarjetas ilimitadas, cuotas, lectura de comprobantes (cupo mensual), asistente (cupo), importadores | **A definir con encuesta** |
| **Integral** | Personal + Centro fiscal ARCA/Monotributo + conciliación avanzada + reportes para el contador | A definir |
| **Familiar** | Integral para hasta N integrantes con permisos | A definir |

Mensual y anual (anual con descuento). **Recomendación:** validar disposición a pagar con el público de Cuentas Claras/Alegra Organiza antes de fijar precios; usar como piso el costo de IA por usuario ×3–5 y como techo la percepción frente al PDF de Cuentas Claras y a una consulta con contador.

---

## 13. Roadmap por etapas

### Etapa 0 — Evidencias y prototipo visual (antes de programar lógica)
- **Funciones:** ronda de observación con navegador sobre Monarch/YNAB/PocketSmith/Copilot (web y demos públicas) y apps argentinas; capturas en `/evidencias` con etiqueta OBS/INF/DESC; resolver Buffolio; prototipo navegable con datos ficticios.
- **Complejidad:** baja. **Dependencias:** tu aprobación + enlace de Buffolio. **Costo:** USD 0. **Riesgo:** apps que exigen cuenta bancaria de EE. UU. → evidencia parcial.
- **Terminada cuando:** aprobás el prototipo visual y la matriz queda sin "DESC" críticos.
- **Avance al 27/11/2026:**
  - Hecho: evidencias públicas de Monarch, YNAB, PocketSmith y Copilot en `evidencias/EVIDENCIAS.md` (OBS/INF/DESC).
  - Hecho: prototipo navegable en `prototipo/index.html` (Inicio, Movimientos con bandeja "Para revisar", Registrar por texto, detalle con 3 comprobantes unidos, Compromisos con cuotas y Monotributo, Más, Preguntar con citas, modo oscuro). Datos ficticios; no guarda nada.
  - **Diseño aprobado por Pamela el 27/11/2026** (paleta, tipografía, navegación y pantallas del prototipo).
  - Pendiente: Buffolio (otra búsqueda sin resultados), apps argentinas/LatAm, capturas desde adentro de las apps (requiere cuentas de prueba autorizadas).

### Etapa 1 — MVP: núcleo financiero y registro
- **Funciones:** libro de partida doble local; cuentas/billeteras; registro manual + por texto conversacional + dictado; categorías (base Cuentas Claras) y bandeja de revisión; tarjetas con cierre/vencimiento y **cuotas**; préstamos simples; vencimientos; panel con disponible real y proyección de cierre; perfil fiscal manual + semáforo de Monotributo con escalas versionadas; asistente básico (5–8 preguntas soportadas con citas); exportar Excel/PDF.
- **Complejidad:** media. **Dependencias:** Etapa 0. **Costo:** USD 0 + IA de pruebas. **Riesgos:** modelo de cuotas mal resuelto; elección SQLite-WASM vs. IndexedDB.
- **Terminada cuando:** un usuario de prueba carga 1 mes real (con datos ficticios equivalentes) en < 10 min/semana y el panel coincide al centavo con una planilla de control.
- **Avance al 30/11/2026** (proyecto en `web/`, Next.js 16 + SQLite-WASM en un worker):
  - Hecho: núcleo contable en `web/src/core/` (partida doble con control y deshacer, cuentas, gastos, ingresos, transferencias y pagos de tarjeta, compras en cuotas, resúmenes con cierre/vencimiento, vencimientos mensuales, saldo inicial, auditoría, disponible real). 15 pruebas automáticas pasan; el disponible real del ejemplo coincide al centavo con el prototipo ($ 320.050).
  - Hecho: pantalla Inicio conectada a la base del dispositivo (disponible real con desglose, vencimientos, deuda de tarjetas, gastos del mes) y formulario para registrar un gasto. Probado en el navegador: los datos se conservan al recargar.
  - Hecho (segundo tramo): alta de cuentas propias (banco, billetera, efectivo y tarjeta con el saldo del último resumen y los consumos desde el cierre, sin pedir claves ni números de tarjeta); registrar gasto, ingreso, movimiento entre cuentas o pago de tarjeta, y compra en cuotas; pantalla Movimientos (por día, buscador, anular); pantalla Vencimientos (agregar, pagar, quitar); pantalla Cuentas (saldos, deuda de tarjetas, empezar de cero); barra de navegación inferior. 20 pruebas automáticas pasan. Corregido: anular el pago de un vencimiento mensual duplicaba el del mes siguiente.
  - Hecho (tercer tramo): cuotas de compras anteriores (solo las que faltan facturar, sin doble conteo); editar nombre y días de cierre/vencimiento, archivar y recuperar cuentas; registro por texto (intérprete propio, sin internet ni IA) y por voz (dictado del navegador; se avisa que en Chrome el audio pasa por Google); semáforo de Monotributo con tabla versionada de ARCA vigente desde el 1/08/2026 (leída de arca.gob.ar el 30/11/2026), cobros de "Ventas y cobros" de los últimos 12 meses; asistente de consultas con reglas fijas que muestra de dónde sale cada número y se niega a dar consejos de inversión; exportar movimientos a CSV para Excel; copia de seguridad y restauración de la base completa (valida el archivo y vuelve atrás si no sirve); aviso de "otra pestaña" con Web Locks (la pestaña en espera se activa sola). 39 pruebas automáticas pasan. Corregido: tras restaurar una copia, la app seguía usando la conexión cerrada.
  - Hecho (cuarto tramo, cierre del alcance de la Etapa 1): app instalable (manifiesto, íconos propios, service worker para abrir sin conexión); bandeja de revisión (lo dictado, escrito o cargado en "Otros") y cambio de categoría desde Movimientos; préstamos y deudas; proyección de cierre de mes; resumen mensual imprimible / "Guardar como PDF"; esquema v2 con migraciones ordenadas; almacenamiento persistente y copia automática fuera del pool de SQLite con recuperación si la base aparece vacía. 48 pruebas automáticas pasan. Subido a GitHub (repositorio privado alegratd1-star/cuentas-claras).
  - Incidente: en el navegador de vista previa la base apareció vacía dos veces sin causa reproducible (recargar y restaurar copias se probaron y conservan los datos). Por eso se agregó la copia automática con recuperación, probada borrando la base a mano.
  - Pendiente: probar en Android y iPhone esta versión (instalación, uso sin conexión y persistencia; el navegador de vista previa no permite registrar el service worker), prueba de aceptación "1 mes real en < 10 min/semana", tablas de Monotributo futuras cuando ARCA las publique.

### Etapa 2 — Documentos y conciliación
- **Funciones:** foto de ticket, factura con QR de ARCA, resumen de tarjeta PDF, comprobante de transferencia; motor de conciliación con bandeja de sugerencias; importadores CSV (Mis Comprobantes, Mercado Pago, 2–3 bancos).
- **Complejidad:** alta. **Costo:** IA ≈ medido. **Riesgos:** variedad de formatos de resumen; calidad de fotos.
- **Terminada cuando:** sobre un set de 100 documentos de prueba, ≥ 90 % de campos clave correctos y **0 gastos duplicados** tras conciliar.
- **Avance al 30/11/2026:**
  - Hecho (sin servicios pagos): importar movimientos desde CSV de cualquier banco o billetera (detecta separador, encabezado y columnas, incluido débito/crédito separados, y deja corregirlas; lee fechas e importes en formatos comunes y archivos en Windows-1252); conciliación antes de grabar (mismo importe y ±3 días contra lo ya cargado en esa cuenta, repetidos dentro del archivo, pagos de tarjeta apartados para no contarlos dos veces); todo lo importado pasa por la bandeja de revisión. Lectura del QR de facturas electrónicas de ARCA desde una foto (lector del navegador o jsQR, Apache-2.0), con aviso si ya hay un gasto igual en fechas cercanas y notas de crédito como devolución. 58 pruebas automáticas.
  - Sin verificar todavía: lectura de un QR real impreso (la interpretación del contenido está probada con datos armados según el formato publicado; falta una factura real); formatos reales de bancos y de Mercado Pago (no se asumió ninguno: falta probar con archivos reales).
  - Pendiente y con costo (requiere aprobación): lectura de fotos de tickets y de resúmenes de tarjeta en PDF con IA. Importador específico de "Mis Comprobantes" de ARCA cuando haya un archivo de ejemplo.

### Etapa 3 — Integraciones (según disponibilidad real)
- **Funciones:** ARCA en homologación (constatación WSCDCV1, padrón/constancia si el alcance lo permite); Mercado Pago por OAuth si la documentación lo habilita para cuentas personales; seguimiento del SFA del BCRA.
- **Complejidad:** alta. **Dependencias:** certificados, posible necesidad de servidor (ya no puramente local). **Riesgos:** alcance de WS restringido a organismos; cambios normativos.
- **Terminada cuando:** cada integración tiene prueba en homologación, consentimiento y revocación funcionando, y su camino manual sigue vigente.

### Etapa 4 — Inteligencia
- **Funciones:** asistente completo con catálogo de consultas ampliado; detector de recurrentes y suscripciones; alertas inteligentes (aumentos, gastos atípicos); resumen semanal; reglas aprendidas.
- **Terminada cuando:** las preguntas de la lista de §7 se responden correctamente en un set de evaluación (≥ 95 % exactas, 100 % con citas).

### Etapa 5 — Patrimonio, planificación y hogar
- **Funciones:** módulos F, G, H; sincronización en nube opcional (Supabase con RLS) para compartir el hogar.
- **Terminada cuando:** dos integrantes comparten un hogar con permisos distintos y los totales coinciden en ambos dispositivos.

---

## 14. Validación y criterios de aceptación (transversales)
- Exactitud contable: suma de asientos = 0 en toda operación (prueba automática).
- Ninguna cifra mostrada sin trazabilidad a movimientos.
- Pruebas de punta a punta de los 5 recorridos de §7.3.
- Móvil: Android de gama media e iPhone (PWA instalada).
- Accesibilidad básica: contraste AA, tamaños táctiles ≥ 44 px, lector de pantalla en flujos principales.
- Seguridad: sin claves en el frontend, `.env` fuera de Git, datos ficticios en pruebas.
- **No se declara terminada una pantalla que solo tiene diseño.**

---

## 15. Diferenciadores competitivos
1. **Hecho para Argentina:** cuotas, cierre/vencimiento de tarjetas, ARS/USD (oficial/MEP), Monotributo.
2. **Funciona sin conexiones bancarias** (que hoy no existen) y no pide claves.
3. **Conciliación anti-duplicados** entre ticket, tarjeta, Mercado Pago y factura.
4. **IA que muestra su evidencia**: cada respuesta enlaza a los movimientos. *Corrección Etapa 0:* PocketSmith ya ofrece algo similar vía su servidor MCP ("Check every answer"), así que es un requisito, no un diferenciador único; lo propio es hacerlo dentro de la app, en español y sobre datos argentinos.
5. **"Disponible real"**: lo que queda después de cuotas, tarjetas y vencimientos.
6. **Puente con el contador**: reportes listos para entregar, sin pretender reemplazarlo.
7. **Ecosistema Alegra**: continuidad con Cuentas Claras y Alegra Organiza.

---

## 16. Riesgos y limitaciones
| Riesgo | Impacto | Mitigación |
|---|---|---|
| Referencia "Buffolio" no identificada | Plan apoyado en referencia provisoria | Resolver en Etapa 0 |
| Sin APIs bancarias en Argentina | Carga más manual | Conversacional + OCR + importadores; seguir el SFA |
| Escalas/calendarios fiscales cambian 2 veces por año | Alertas incorrectas | Tablas versionadas con fuente y fecha; aviso de "última actualización" |
| Responsabilidad por información fiscal | Legal/reputacional | Aviso permanente; solo estimaciones; derivar a contador |
| Errores de IA en extracción | Datos erróneos | Confianza por campo + confirmación; QR cuando exista |
| Datos locales se pierden (cambio de celular) | Pérdida de información | Exportación/backup cifrado guiado; sync en nube en Etapa 5 |
| Privacidad al pasar a la nube | Legal | Asesoría legal, AAIP, cifrado, RLS |
| Competencia de billeteras con IA (Mago) | Menor diferenciación | Posicionarse como el lugar que **une** todo |
| Costos de IA si crece el uso | Margen | Haiku para extracción, cupos por plan, caché |

---

## 17. Recomendación estratégica
**La mejor combinación para una persona en Argentina:**

> **Panel integral de Monarch** + **"disponible real" inspirado en la asignación de YNAB** (sin obligar al método) + **proyección de cierre de mes de PocketSmith** + **bandeja de revisión y categorización de Copilot** + **detector de suscripciones de Rocket Money** + **registro conversacional al estilo de los asistentes de billetera** — todo montado sobre **un libro de partida doble con cuotas y bimonetario**, **lectura de comprobantes argentinos (QR de ARCA, resúmenes de tarjeta)** y **conciliación anti-duplicados**, con un **Centro fiscal de Monotributo** basado en importación y tablas versionadas.

Orden recomendado: núcleo + cuotas + Monotributo manual (Etapa 1) → comprobantes y conciliación (Etapa 2) → recién después integraciones. Lo que diferencia al producto no son las integraciones (que hoy casi no existen), sino **resolver bien lo que nadie resuelve sin ellas**.

---

## 18. Decisiones que necesito de vos

**Resueltas el 27/11/2026:**
- Plan aprobado; Etapa 0 iniciada y diseño del prototipo aprobado.
- Nombre: **Cuentas Claras** (versión inteligente del producto existente).
- Público inicial: **monotributistas y dueños de negocio**.
- Carpeta del proyecto: `C:\Users\User\Documents\contador-personal`.
- Alcance del producto principal (01/12/2026): **aprobado el grupo A** del benchmark ampliado (`evidencias/BENCHMARK-AMPLIADO.md`):
  - A1 · Proyección diaria del saldo.
  - A2 · Calendario financiero.
  - A3 · Aumentos, cargos inusuales y duplicados.
  - A4 · Patrimonio en pesos y dólares.
  - A5 · Plan de deudas.
  - A6 · Gastos anuales y fondo de emergencia.
  - A7 · ¿Me conviene en cuotas?
  - A8 · Conciliar y dividir.
  
  Plan de implementación en `PLAN-GRUPO-A.md`, integrado con las correcciones de `AUDITORIA.md`.
- Base local: **sí** a la prueba técnica SQLite-WASM vs. IndexedDB al inicio de la Etapa 1. **Hecha el 27/11/2026: se recomienda SQLite-WASM (OPFS, opfs-sahpool, en un worker).** Ver `DECISION-BASE-LOCAL.md`. Falta confirmarla en iPhone y Android.
- Sigue abierto: enlace de Buffolio.

*Preguntas originales:*
1. **Buffolio:** ¿me pasás el enlace (web o tienda)? Si no es una app de finanzas personales, ¿confirmás Monarch como referencia principal?
2. **Nombre:** ¿la app es la versión inteligente de **Cuentas Claras** o una marca nueva?
3. **Público inicial:** ¿arrancamos por *monotributistas y dueños de negocio* (público de Cuentas Claras) o por *asalariados con tarjetas*?
4. **Carpeta del proyecto:** ¿dónde querés crear el proyecto (p. ej. `C:\Users\User\contador-personal`)?
5. **Base local:** ¿aprobás hacer una prueba técnica corta SQLite-WASM vs. IndexedDB en la Etapa 1?
6. **Aprobación general** de este plan para empezar por la Etapa 0 (evidencias + prototipo visual).

---

## 19. Fuentes consultadas

**Oficiales**
- ARCA – Catálogo de web services de negocio: https://www.arca.gob.ar/ws/documentacion/catalogo.asp
- ARCA – Web services de factura electrónica: https://arca.gob.ar/ws/documentacion/ws-factura-electronica.asp
- ARCA – WSAA (autenticación y autorización): https://www.afip.gob.ar/ws/documentacion/wsaa.asp
- ARCA – Certificados digitales: https://www.arca.gob.ar/ws/programadores/certificados-digitales.asp
- ARCA – Homologación de web services: https://www.arca.gob.ar/fe/ayuda/webservice.asp
- ARCA – Autorización para emitir comprobantes electrónicos: https://arca.gob.ar/fe/emision-autorizacion/solicitud-autorizacion.asp
- ARCA – Novedad primera recategorización 2026: https://servicioscf.afip.gob.ar/publico/sitio/contenido/novedad/ver.aspx?id=5497
- Mercado Pago Developers – Reports API: https://www.mercadopago.com.ar/developers/en/reference/reports/overview
- Mercado Pago Developers – Released money (API): https://www.mercadopago.com.ar/developers/en/docs/reports/released-money/api
- AAIP – Proyecto de ley de datos personales: https://www.argentina.gob.ar/aaip/datospersonales/proyecto-ley-datos-personales
- Resolución AAIP 179/2025: https://www.argentina.gob.ar/normativa/nacional/norma-418053/texto
- Monarch – Winter Release (AI Assistant): https://www.monarch.com/blog/winter-release
- Spendee – Premium: https://www.spendee.com/premium
- Anthropic – Precios de la API: https://platform.claude.com/docs/en/about-claude/pricing

**Secundarias (reseñas, prensa, comparativas)**
- The Penny Hoarder – Monarch: https://www.thepennyhoarder.com/budgeting/monarch-money-review/
- Sacra – Monarch Money: https://sacra.com/research/monarch-money
- The Penny Hoarder – YNAB: https://www.thepennyhoarder.com/budgeting/ynab-review/
- Getfinny – YNAB pricing 2026: https://getfinny.app/blog/ynab-pricing-2026
- The Penny Hoarder – Copilot Money: https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/
- The Penny Hoarder – Rocket Money: https://www.thepennyhoarder.com/budgeting/rocket-money-review/
- PricingSaaS – PocketSmith: https://pricingsaas.com/companies/pocketsmith
- Getfinny – Wallet by BudgetBakers 2026: https://getfinny.app/blog/wallet-budgetbakers-review-2026
- Getfinny – Money manager apps 2026: https://getfinny.app/blog/best-money-manager-apps-2026
- iProfesional – Mago de Mercado Pago: https://www.iprofesional.com/finanzas/465587-mercado-pago-relanza-mago-con-ia-para-gestionar-las-finanzas.amp
- iProfesional – Asistente personal con IA de Mercado Pago: https://www.iprofesional.com/tecnologia/445528-mercado-pago-lanza-un-asistente-personal-con-ia-para-gestionar-finanzas-desde-la-app
- iProfesional – Tarjeta de crédito Mercado Pago: https://www.iprofesional.com/finanzas/440431-tarjeta-de-credito-sin-costo-de-mercado-pago-como-funciona-y-quienes-pueden-acceder
- Fiskil – Open banking Argentina: https://www.fiskil.com/es/open-finance/solutions/argentina/overview
- Infobae – Open Finance BCRA: https://www.infobae.com/economia/2025/09/01/open-finance-en-la-argentina-como-es-el-plan-del-bcra-para-facilitar-el-acceso-al-credito/
- Contadores en Red – Mis Comprobantes 365 días: https://contadoresenred.com/mis-comprobantes-permite-consultar-y-descargar-en-excel-periodos-de-hasta-365-dias/
- Consejo Salta – Info general Mis Comprobantes: https://www.consejosalta.org.ar/wp-content/uploads/INFO.-GRAL.-MIS-COMPROBANTES.pdf
- iProfesional – Recategorización agosto 2026: https://www.iprofesional.com/impuestos/461048-monotributo-recategorizacion-agosto-2026-nuevas-cuotas
- Ámbito – Escalas monotributo 2026: https://www.ambito.com/informacion-general/arca-confirmo-las-nuevas-escalas-del-monotributo-2026-previo-la-recategorizacion-n6235004
- Diario Judicial – ¿Sigue siendo suficiente la Ley 25.326 en 2026?: https://www.diariojudicial.com/news-103126-proteccion-de-datos-personales-sigue-siendo-suficiente-la-ley-25326-en-2026
- REA (morluto) – socket.dev: https://socket.dev/npm/package/@morluto/rea/overview/0.2.1 · verificación: https://pasqualepillitteri.it/en/news/23845/rea-reverse-engineer-anything-github-true-false
- Buffolio – buffol.io: https://buffol.io/ · registro societario: https://www.compadb.com/companies/buffolio-limited/

**Internas de Alegra**
- Memoria Alegra §5.2–5.3 (Alegra Organiza, Cuentas Claras) y decisiones 1/11/2026.
- `package.json` de Aula Fácil (solo lectura).
