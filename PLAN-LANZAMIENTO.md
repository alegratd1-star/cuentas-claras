# Plan de lanzamiento — Cuentas Claras

Estado: **borrador para revisar** (3/12/2026). Nada de este plan se contrata ni se publica sin tu aprobación.

Cómo leerlo:

- **Quién:** "Vos" son las decisiones, cuentas y trámites que hacés vos. "Claude" es el trabajo técnico en el proyecto.
- **Estado:** ✅ hecho · 🔶 en curso · ⬜ pendiente.
- **Precios:** no se anotan de memoria. Se revisan en la página oficial de cada servicio en el momento de decidir.

---

## Dónde estamos hoy

| | |
|---|---|
| Versión de prueba | https://cuentas-claras-dusky-phi.vercel.app (Vercel, plan gratuito Hobby) |
| Cómo se publica | A mano, desde la computadora (`npx vercel deploy --prod` en `web/`). Vercel no tiene acceso al repositorio privado de GitHub, así que no se publica solo. |
| Probado | En el navegador, en tamaño celular: carga, guarda al recargar, sin errores. 229 pruebas automáticas pasan. |
| Sin probar | En un iPhone con Safari y en un celular real con la versión publicada. |
| Datos de los usuarios | Quedan solo en cada teléfono (SQLite en el almacenamiento del navegador). No hay servidor de datos. |
| Aviso legal | "No es asesoramiento contable ni reemplaza a un contador matriculado" aparece en Inicio y en el asistente. |

---

## Etapa 1 — Validar con conocidos (ahora)

| # | Tarea | Quién | Estado |
|---|---|---|---|
| 1.1 | Mandar el enlace a los primeros que prueban | Vos | ✅ |
| 1.2 | Juntar lo que te cuenten: qué no entendieron, qué falló, qué pedirían. Con capturas, si pueden | Vos | 🔶 |
| 1.3 | Corregir lo que aparezca y volver a publicar | Claude | ⬜ |
| 1.4 | Usarla un mes real completo con tus cuentas (prueba de aceptación) | Vos | ⬜ |
| 1.5 | Probar en un iPhone con Safari, instalada y sin instalar | Vos + Claude | ⬜ |
| 1.6 | Repetir 1.2 y 1.3 hasta que no aparezcan problemas importantes (2 o 3 rondas) | Vos + Claude | ⬜ |

**Para pasar a la etapa 2:** nadie perdió datos, nadie se trabó en lo básico (cargar una cuenta, un gasto, un vencimiento) y tu mes real cerró bien.

---

## Etapa 2 — Cuidar los datos de cada usuario

El riesgo principal de una app local: si alguien borra los datos del navegador, cambia de teléfono o el sistema libera espacio, pierde todo. No hay copia en un servidor.

| # | Tarea | Quién | Estado |
|---|---|---|---|
| 2.1 | Pedir al navegador almacenamiento persistente, para que no borre los datos solo cuando falta espacio. El pedido ya se hacía al abrir; ahora Cuentas → Tus datos muestra si el navegador lo concedió | Claude | ✅ |
| 2.2 | Recordar en Inicio que conviene descargar una copia: a los 7 días de lo primero cargado si nunca se descargó una, y después cada 30 días si se cargó algo nuevo. "Más tarde" lo pospone una semana | Claude | ✅ |
| 2.3 | Explicar en la app por qué conviene instalarla en la pantalla de inicio, con los pasos para Android y para iPhone. Invitación en Inicio (se oculta 14 días con ✕) y enlace en Cuentas; en Chrome, botón "Instalar ahora" | Claude | ✅ |
| 2.4 | Verificar en la documentación vigente de Apple cuándo Safari borra los datos de sitios no instalados, y ajustar los textos según eso | Claude | ✅ |
> **Qué dicen las fuentes (revisado el 3/12/2026):** Safari borra el almacenamiento creado por el sitio (IndexedDB, localStorage, caché) después de 7 días de uso del navegador sin que la persona toque el sitio; las apps agregadas a la pantalla de inicio quedan exceptuadas (webkit.org/tracking-prevention). Safari 17 o posterior concede el almacenamiento persistente sobre todo a las apps abiertas desde la pantalla de inicio, y Chrome lo concede sin preguntar según el uso, por ejemplo si está instalada (webkit.org/blog/14403, web.dev/articles/persistent-storage). Ninguna fuente nombra explícitamente el sistema de archivos privado (OPFS) que usa la app, así que se asume que corre la misma suerte: por eso la recomendación es instalarla y descargar copias.

| 2.5 | Probar restaurar una copia en otro teléfono (cambio de celular) | Vos + Claude | ⬜ |

---

## Etapa 3 — Parte legal y marca

| # | Tarea | Quién | Estado |
|---|---|---|---|
| 3.1 | Buscar "Cuentas Claras" en la base del INPI, en la clase que corresponde al software. Es un nombre común: puede estar tomado | Vos | ⬜ |
| 3.2 | Si está libre, registrar la marca. Si no, elegir otro nombre **antes** de comprar el dominio o hacer difusión | Vos | ⬜ |
| 3.3 | Borrador de términos de uso y política de privacidad: qué guarda la app (nada en un servidor), qué nunca pide (claves fiscales ni bancarias) y que no es asesoramiento contable | Claude (borrador) | ⬜ |
| 3.4 | Revisión de esos textos por un abogado | Vos | ⬜ |
| 3.5 | Si vas a cobrar: definir con tu contador cómo facturás (monotributo, categoría) y por dónde cobrás | Vos | ⬜ |
| 3.6 | Mostrar los términos y la privacidad en la app (enlace al pie y en la primera pantalla) | Claude | ⬜ |

---

## Etapa 4 — Dominio y hosting para uso comercial

El plan gratuito de Vercel (Hobby) es para uso personal y no comercial. Alcanza para la prueba con conocidos, pero no para una publicación abierta con fines comerciales.

| # | Tarea | Quién | Estado |
|---|---|---|---|
| 4.1 | Comparar, con precios y condiciones vigentes: Vercel Pro, Cloudflare Pages y Netlify. Se elige uno que permita uso comercial | Claude (comparación) + Vos (decisión) | ⬜ |
| 4.2 | Crear la cuenta en el hosting elegido, si no es Vercel | Vos | ⬜ |
| 4.3 | Comprar el dominio (por ejemplo, un .com.ar en NIC Argentina o un .com), después de 3.2 | Vos | ⬜ |
| 4.4 | Unir la rama `etapa-1/spike-base-local` con `main` (PR #1) | Claude, con tu aprobación | ⬜ |
| 4.5 | Darle al hosting acceso al repositorio en GitHub para que cada cambio en `main` se publique solo | Vos (permiso) + Claude (configuración) | ⬜ |
| 4.6 | Conectar el dominio y verificar https, la instalación como app y el funcionamiento sin conexión | Claude | ⬜ |
| 4.7 | Activar la verificación en dos pasos en GitHub y en el hosting | Vos | ⬜ |

---

## Etapa 5 — Antes de abrir

| # | Tarea | Quién | Estado |
|---|---|---|---|
| 5.1 | Página de presentación simple: qué es, para quién es, "tus datos quedan en tu teléfono" y un botón para abrir la app | Claude | ⬜ |
| 5.2 | Canal de contacto para errores y sugerencias (un mail o un formulario) | Vos (elegir) + Claude (enlazar) | ⬜ |
| 5.3 | Opcional: estadísticas de uso que no identifiquen a nadie. Solo si lo decidís, y declarado en la política de privacidad | Vos (decisión) | ⬜ |
| 5.4 | Opcional, más adelante: evaluar publicar en Google Play empaquetando la app web. El App Store de Apple es más exigente con este tipo de apps | Vos + Claude | ⬜ |

---

## Etapa 6 — Lanzar de a poco

1. Un grupo más grande de conocidos.
2. Tus redes.
3. Difusión más amplia.

Entre etapa y etapa: mirar qué falla, corregir y recién después seguir.

---

## Fuera de este plan (pendientes ya conocidos)

- Prueba del asistente con IA (Haiku, tope de USD 5): necesita tu propia cuenta y clave de Anthropic, guardada en un archivo local que no se sube.
- Enlace con Buffolio.
