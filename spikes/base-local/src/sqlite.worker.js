import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

let db;
async function abrir() {
  if (db) return db;
  const sqlite3 = await sqlite3InitModule();
  const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'cuentas-claras-spike' });
  db = new pool.OpfsSAHPoolDb('/libro.sqlite3');
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS cuentas(id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, tipo TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS operaciones(
      id INTEGER PRIMARY KEY, fecha TEXT NOT NULL, descripcion TEXT,
      categoria INTEGER NOT NULL REFERENCES cuentas(id), importe INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS op_fecha ON operaciones(fecha);
    CREATE INDEX IF NOT EXISTS op_importe ON operaciones(importe, fecha);
    CREATE TABLE IF NOT EXISTS asientos(
      id INTEGER PRIMARY KEY, operacion_id INTEGER NOT NULL REFERENCES operaciones(id),
      cuenta_id INTEGER NOT NULL REFERENCES cuentas(id), importe INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS as_op ON asientos(operacion_id);
    CREATE INDEX IF NOT EXISTS as_cta ON asientos(cuenta_id);
  `);
  return db;
}

const t = (fn) => { const a = performance.now(); const v = fn(); return [performance.now() - a, v]; };

function contar(db) {
  return {
    operaciones: db.selectValue('SELECT COUNT(*) FROM operaciones'),
    asientos: db.selectValue('SELECT COUNT(*) FROM asientos'),
    sumaTotal: db.selectValue('SELECT COALESCE(SUM(importe),0) FROM asientos'),
  };
}

function registrar(db, operacion, asientos) {
  db.transaction((d) => {
    d.exec({
      sql: 'INSERT INTO operaciones(id,fecha,descripcion,categoria,importe) VALUES(?,?,?,?,?)',
      bind: [operacion.id, operacion.fecha, operacion.descripcion, operacion.categoria, operacion.importe],
    });
    for (const a of asientos) {
      d.exec({ sql: 'INSERT INTO asientos(operacion_id,cuenta_id,importe) VALUES(?,?,?)', bind: [a.operacionId, a.cuentaId, a.importe] });
    }
    const s = d.selectValue('SELECT SUM(importe) FROM asientos WHERE operacion_id=?', [operacion.id]);
    if (s !== 0) throw new Error('Asientos desbalanceados: suma ' + s);
  });
}

async function correr({ cuentas, operaciones, asientos, busquedas, opMala }) {
  const db = await abrir();
  const r = {};
  [r.borrar] = t(() => db.exec('DELETE FROM asientos; DELETE FROM operaciones; DELETE FROM cuentas;'));
  [r.carga] = t(() => {
    db.transaction((d) => {
      const sc = d.prepare('INSERT INTO cuentas VALUES(?,?,?)');
      for (const c of cuentas) sc.bind([c.id, c.nombre, c.tipo]).stepReset();
      sc.finalize();
      const so = d.prepare('INSERT INTO operaciones VALUES(?,?,?,?,?)');
      for (const o of operaciones) so.bind([o.id, o.fecha, o.descripcion, o.categoria, o.importe]).stepReset();
      so.finalize();
      const sa = d.prepare('INSERT INTO asientos VALUES(?,?,?,?)');
      for (const a of asientos) sa.bind([a.id, a.operacionId, a.cuentaId, a.importe]).stepReset();
      sa.finalize();
    });
  });
  const antes = db.selectValue('SELECT COUNT(*) FROM asientos');
  let rechazo = 'no rechazó';
  [r.invariante] = t(() => {
    try { registrar(db, opMala.operacion, opMala.asientos); } catch (e) { rechazo = 'rechazó: ' + e.message; }
  });
  const despues = db.selectValue('SELECT COUNT(*) FROM asientos');
  r.invarianteResultado = rechazo + (despues === antes ? ' · deshizo todo' : ' · ¡quedaron datos!');
  [r.registrarUna] = t(() => registrar(db,
    { id: 99999998, fecha: '2026-11-27', importe: 1890000, categoria: 12, descripcion: 'YPF' },
    [{ operacionId: 99999998, cuentaId: 12, importe: 1890000 }, { operacionId: 99999998, cuentaId: 1, importe: -1890000 }]));
  let saldos, cats, cand = 0;
  [r.saldos, saldos] = t(() => db.exec({
    sql: 'SELECT cuenta_id, SUM(importe) AS saldo FROM asientos GROUP BY cuenta_id ORDER BY cuenta_id',
    rowMode: 'object', returnValue: 'resultRows',
  }));
  [r.gastosMes, cats] = t(() => db.exec({
    sql: "SELECT categoria, SUM(importe) AS total FROM operaciones WHERE fecha BETWEEN '2026-10-01' AND '2026-10-31' AND categoria BETWEEN 10 AND 19 GROUP BY categoria ORDER BY categoria",
    rowMode: 'object', returnValue: 'resultRows',
  }));
  [r.conciliacion200] = t(() => {
    const st = db.prepare('SELECT id FROM operaciones WHERE importe BETWEEN ? AND ? AND fecha BETWEEN ? AND ?');
    for (const b of busquedas) {
      st.bind([b.min, b.max, b.desde, b.hasta]);
      while (st.step()) cand++;
      st.reset();
    }
    st.finalize();
  });
  r.candidatos = cand;
  r.saldos_datos = saldos.map((x) => [x.cuenta_id, x.saldo]);
  r.gastosMes_datos = cats.map((x) => [x.categoria, x.total]);
  r.conteo = contar(db);
  return r;
}

self.onmessage = async (e) => {
  const { id, cmd, datos } = e.data;
  try {
    const db = await abrir();
    const res = cmd === 'correr' ? await correr(datos) : contar(db);
    self.postMessage({ id, ok: true, res });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
