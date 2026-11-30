// Base en memoria para las pruebas automáticas (Node). Usa el mismo SQLite que el navegador.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from './db';
import { migrar } from './esquema';
import { sembrarCategorias } from './plan-de-cuentas';

let modulo: Awaited<ReturnType<typeof sqlite3InitModule>> | undefined;

export async function baseDePrueba(): Promise<BaseDatos> {
  modulo ??= await sqlite3InitModule();
  const db = adaptarOo1(new modulo.oo1.DB(':memory:', 'c') as never);
  migrar(db);
  sembrarCategorias(db);
  return db;
}
