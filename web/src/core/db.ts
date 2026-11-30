// Interfaz mínima sobre SQLite. La implementan el worker del navegador (OPFS)
// y las pruebas en Node (memoria), así el núcleo contable es el mismo en los dos lados.

export type Valor = string | number | null;
export type Fila = Record<string, Valor>;

export interface BaseDatos {
  ejecutar(sql: string, params?: Valor[]): void;
  todas<T = Fila>(sql: string, params?: Valor[]): T[];
  una<T = Fila>(sql: string, params?: Valor[]): T | undefined;
  /** Corre fn dentro de una transacción (anidable); si fn lanza un error, se deshace todo lo de fn. */
  transaccion<T>(fn: () => T): T;
}

// Forma mínima del objeto DB del API "oo1" de @sqlite.org/sqlite-wasm.
interface Oo1DB {
  exec(opts: { sql: string; bind?: Valor[]; rowMode?: 'object'; returnValue?: 'resultRows' }): unknown;
}

export function adaptarOo1(db: Oo1DB): BaseDatos {
  let profundidad = 0;
  const filas = <T>(sql: string, params?: Valor[]) =>
    db.exec({ sql, bind: params?.length ? params : undefined, rowMode: 'object', returnValue: 'resultRows' }) as T[];
  return {
    ejecutar(sql, params) {
      db.exec({ sql, bind: params?.length ? params : undefined });
    },
    todas: filas,
    una<T>(sql: string, params?: Valor[]) {
      return filas<T>(sql, params)[0];
    },
    transaccion<T>(fn: () => T): T {
      // Nivel 0: BEGIN/COMMIT. Niveles internos: SAVEPOINT, para poder anidar operaciones.
      const nombre = `sp${profundidad}`;
      db.exec({ sql: profundidad === 0 ? 'BEGIN' : `SAVEPOINT ${nombre}` });
      profundidad++;
      try {
        const r = fn();
        profundidad--;
        db.exec({ sql: profundidad === 0 ? 'COMMIT' : `RELEASE ${nombre}` });
        return r;
      } catch (e) {
        profundidad--;
        db.exec({ sql: profundidad === 0 ? 'ROLLBACK' : `ROLLBACK TO ${nombre}; RELEASE ${nombre}` });
        throw e;
      }
    },
  };
}
