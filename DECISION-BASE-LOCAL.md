# Decisión: base de datos local · Etapa 1 (27/11/2026)

**Recomendación: SQLite-WASM** (`@sqlite.org/sqlite-wasm` 3.54.1, almacenamiento OPFS con el VFS `opfs-sahpool`, dentro de un *worker*).
**Alternativa descartada:** IndexedDB con Dexie 4.4.7.

## Cómo se probó
- Código en `spikes/base-local/` (Vite 8.4). Para correrlo: `npm install` y `npm run dev` dentro de esa carpeta, y abrir `http://127.0.0.1:4322`.
- Mismo libro de partida doble en los dos motores: cuentas, operaciones y asientos, con importes en centavos enteros.
- Datos ficticios generados con semilla fija: 2024 a 2026, 8 % ingresos y el resto gastos, 2 asientos por operación.
- **Entorno:** navegador integrado de la app Claude (Chromium) en una PC con Windows 11. **No se probó en celular.**

## Resultados

| Prueba | SQLite-WASM 20.000 op | Dexie 20.000 op | SQLite-WASM 50.000 op | Dexie 50.000 op |
|---|---|---|---|---|
| Carga inicial | 599 ms | 2.268 ms | 1.450 ms | 5.777 ms |
| Saldos por cuenta | **15 ms** | 590 ms | **34 ms** | 1.455 ms |
| Gastos por categoría de un mes | 2 ms | 11 ms | 3 ms | 26 ms |
| 200 búsquedas de conciliación (importe ± $50, fecha ± 3 días) | 55 ms | 163 ms | 55 ms | 253 ms |
| Registrar 1 gasto con control de partida doble | 14 ms | 1 ms | 13 ms | 1 ms |
| Operación desbalanceada | rechazada y deshecha | rechazada y deshecha | — | — |
| Datos después de recargar la página | 20.001 op / 40.002 asientos / suma 0 | ídem | — | — |
| Resultados iguales entre motores | sí | sí | sí | sí |

**Peso descargado (comprimido con gzip):**
- SQLite-WASM: ≈ 410 KB del `.wasm` más unos 70 KB de JavaScript. Se descarga una vez y queda en caché de la PWA.
- Dexie: ≈ 31 KB.

**Compilación de producción:** `vite build` funciona sin errores.

### Prueba en celular Android (27/11/2026, Chrome, red local por HTTPS)
| Prueba (20.000 op) | SQLite-WASM | IndexedDB (Dexie) |
|---|---|---|
| Carga inicial | 1.587 ms | seguía corriendo al momento de la captura |
| Operación desbalanceada | rechazada y deshecha | — |
| Registrar 1 gasto con control | 7 ms | — |
| Saldos por cuenta | 43 ms | — |
| Gastos por categoría de un mes | 4 ms | — |
| 200 búsquedas de conciliación | 23 ms | — |
| Datos guardados | 20.001 op / 40.002 asientos / suma 0 | — |

**Conclusión:** SQLite-WASM con OPFS **funciona en Android** con tiempos aptos para la interfaz (todo por debajo de 50 ms, salvo la carga inicial, que es única). Pamela confirmó el 30/11/2026 que la prueba completa (incluida la columna de IndexedDB) "salió bien"; no se registraron esos valores. **iPhone: pendiente** — se probará con el MVP; si falla, se activa el plan B.

**Decisión tomada: SQLite-WASM para la Etapa 1.**

## Por qué SQLite-WASM
1. **Los totales, que son el corazón de la app, salen entre 7 y 40 veces más rápido.** IndexedDB no sabe sumar ni agrupar: hay que leer cada asiento y sumar en JavaScript. A 50.000 operaciones, el saldo por cuenta tarda 1,5 s con Dexie y 34 ms con SQLite. En un celular de gama media la diferencia sería mayor **[EST]**.
2. **SQL se ajusta al libro contable.** Hay claves foráneas, `SUM`, `GROUP BY` y transacciones explícitas. Las consultas del asistente (§7.4) son SQL directo y auditable.
3. **El paso a la nube es más corto.** El mismo modelo y casi las mismas consultas sirven para Postgres/Supabase en la Etapa 5.
4. **Backup simple.** La base es un solo archivo que el usuario puede exportar cifrado.
5. **`opfs-sahpool` no exige cabeceras COOP/COEP.** La app se puede publicar en cualquier hosting estático.

## Costos y riesgos aceptados
- **Unos 450 KB más de descarga inicial.** Mitigación: caché del service worker; se carga en segundo plano mientras se ve el Inicio.
- **Registrar un gasto tarda ~13 ms en lugar de ~1 ms.** No se nota al tocar.
- **`opfs-sahpool` admite una sola conexión a la vez:** si la app está abierta en dos pestañas, la segunda no puede escribir. Mitigación: una pestaña "líder" mediante Web Locks y aviso en las demás. **A implementar y probar en la Etapa 1.**
- **No verificado en iPhone ni en Android.** OPFS con acceso sincrónico en workers depende de la versión del navegador. **Criterio:** antes de construir el núcleo, abrir esta misma prueba en un iPhone y en un Android de gama media. Si falla en alguno, plan B: Dexie con totales precalculados por cuenta y mes.

## Qué queda fijado para la Etapa 1
- Toda la base vive en un worker; la interfaz le pide datos por mensajes.
- Importes en centavos enteros (`INTEGER`), fechas ISO `YYYY-MM-DD`, índices `(fecha)`, `(importe, fecha)`, `(cuenta_id)` y `(operacion_id)`.
- Cada operación se graba en una transacción que verifica que sus asientos sumen 0; si no, se deshace.
