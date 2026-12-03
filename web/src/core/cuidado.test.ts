import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { cargarEjemplo } from './ejemplo';
import { baseDePrueba } from './prueba-db';
import { posponerRecordatorioCopia, recordatorioCopia, registrarCopiaDescargada } from './cuidado';

let db: BaseDatos;
beforeEach(async () => { db = await baseDePrueba(); });

/** Simula que todo lo cargado se cargó ese día. */
const cargadoEl = (fecha: string) => db.ejecutar('UPDATE operaciones SET creada_en = ?', [`${fecha}T12:00:00.000Z`]);

describe('recordatorio de copia de seguridad', () => {
  it('sin movimientos no recuerda nada', () => {
    expect(recordatorioCopia(db, '2026-12-03')).toBeNull();
  });

  it('sin ninguna copia, espera 7 días desde lo primero que se cargó', () => {
    cargarEjemplo(db);
    cargadoEl('2026-11-28');
    expect(recordatorioCopia(db, '2026-12-04')).toBeNull();
    const r = recordatorioCopia(db, '2026-12-05');
    expect(r?.ultima).toBeNull();
    expect(r?.movimientos).toBeGreaterThan(0);
  });

  it('después de descargar una copia, vuelve a los 30 días solo si se cargó algo nuevo', () => {
    cargarEjemplo(db);
    cargadoEl('2026-10-01');
    registrarCopiaDescargada(db, '2026-11-01');
    expect(recordatorioCopia(db, '2026-12-05')).toBeNull(); // nada cargado desde la copia
    db.ejecutar("UPDATE operaciones SET creada_en = '2026-11-10T12:00:00.000Z' WHERE rowid = (SELECT MIN(rowid) FROM operaciones)");
    expect(recordatorioCopia(db, '2026-11-30')).toBeNull(); // todavía no pasaron 30 días
    expect(recordatorioCopia(db, '2026-12-01')).toEqual({ ultima: '2026-11-01', movimientos: 1 });
  });

  it('"Más tarde" lo pospone 7 días, y descargar la copia lo reinicia', () => {
    cargarEjemplo(db);
    cargadoEl('2026-11-01');
    posponerRecordatorioCopia(db, '2026-12-03');
    expect(recordatorioCopia(db, '2026-12-09')).toBeNull();
    expect(recordatorioCopia(db, '2026-12-10')).not.toBeNull();
    registrarCopiaDescargada(db, '2026-12-10');
    expect(recordatorioCopia(db, '2026-12-10')).toBeNull();
  });
});
