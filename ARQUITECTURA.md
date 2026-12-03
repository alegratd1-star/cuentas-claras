# Arquitectura — Cuentas Claras

Resumen técnico de cómo están armadas las cuentas y los saldos, para no romper la lógica financiera al sumar funciones.

## Base local

- **Dónde viven los datos:** SQLite (sqlite-wasm) en el almacenamiento privado del navegador (OPFS). Corre en un worker: `web/src/worker/base.worker.ts`.
- **Servidor:** no hay ninguno. Los datos no salen del teléfono.
- **Esquema:** está en `web/src/core/esquema.ts`. Cada versión es una migración que se aplica una sola vez y nunca borra datos. La versión actual es la 6.

## Cuentas y saldos (partida doble)

- **Cuentas:** cada cuenta es una fila de `cuentas`.
  - `tipo`: activo, pasivo, gasto, ingreso o patrimonio.
  - `subtipo`: banco, billetera, efectivo, inversión, tarjeta o préstamo.
  - `moneda`: ARS o USD.
  - `tipo_cuenta` (desde la v6): caja de ahorro o cuenta corriente. Solo para bancos y solo informativo.
- **Movimientos:** cada movimiento es una `operacion` con dos o más `asientos`.
  - Los asientos de una operación siempre suman 0.
  - Los importes van en centavos enteros.
- **Saldos:** **nunca se guardan.** Se calculan sumando los asientos de cada cuenta.
  - En los pasivos (tarjetas, préstamos) el saldo que se muestra es la suma con signo invertido, o sea lo que se debe.
  - Registrar un gasto, un ingreso o una transferencia actualiza los saldos solo, sin otro paso.
- **Saldo inicial:** es una operación de tipo `ajuste` contra "Saldos iniciales".
- **Corregir un saldo:** se hace conciliando (`core/conciliacion.ts`). La persona escribe el saldo real y se registra un `ajuste` visible por la diferencia, que se puede anular. Nunca se sobrescribe un saldo.
- **Transferencias entre cuentas propias:** son **una** operación que resta en una cuenta y suma en la otra. No cuentan como gasto ni como ingreso, y no se pueden duplicar.
  - `core/transferencias.ts` detecta el error de cargarlas como un gasto más un ingreso, y las une sin cambiar los saldos.
  - Los dos movimientos originales van a la papelera.

## Grupos de la pantalla Cuentas (`core/cuentas-vista.ts`)

| Grupo | Cuentas | ¿Cuenta como disponible? |
|---|---|---|
| Disponible | banco, billetera, efectivo | Sí (es la misma regla que usa el disponible real de Inicio) |
| Ahorros e inversiones | inversión | No |
| Deudas | tarjetas (deuda total, con las cuotas por venir) y préstamos | Se restan |

- Pesos y dólares nunca se suman entre sí.
- El total en pesos solo se muestra con una cotización cargada por la persona. La app no consulta precios de mercado.
- El patrimonio (`core/patrimonio.ts`) suma todas las cuentas más los bienes valuados a mano.

## Preparación para Open Finance

**Estado: no hay ninguna conexión.** Qué existe y qué no en Argentina está en PLAN-PRODUCTO.md §6.

- **El contrato ya está definido** en `core/fuentes.ts`. Todo lo que entra desde afuera es un `MovimientoExterno` (fecha, descripción, importe con el signo del libro y, si la fuente lo da, una referencia).
- **La importación CSV ya sigue ese camino:**
  1. Convierte cada fila.
  2. La compara contra lo cargado (mismo importe, hasta 3 días de diferencia) para no duplicar.
  3. La persona confirma antes de grabar.
- **Una conexión futura** con un banco, una billetera o un agregador entregaría `MovimientoExterno` y pasaría por el mismo comparar, revisar y confirmar. Lo que llega nunca pisa lo cargado a mano.
- **Autorización:** solo por el mecanismo oficial del banco o del proveedor (por ejemplo, el consentimiento OAuth del propio banco). **La app nunca pide ni guarda** usuarios, contraseñas de home banking, claves fiscales ni números de tarjeta.
- **Cuando haya una conexión real:** recién entonces se agrega una migración. Llevaría:
  - una tabla de vínculos (cuenta, proveedor, identificador externo, última sincronización);
  - el valor `conexion` en `operaciones.origen`.
  
  Los datos de acceso que entregue el proveedor tendrían que guardarse fuera de la base que se exporta como copia, y eso se decide con ese proveedor.
