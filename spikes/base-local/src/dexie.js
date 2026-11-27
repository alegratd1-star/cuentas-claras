import Dexie from 'dexie';

const db = new Dexie('cuentas-claras-spike');
db.version(1).stores({
  cuentas: 'id',
  operaciones: 'id, fecha, importe, categoria',
  asientos: '++id, operacionId, cuentaId',
});

const t = async (fn) => { const a = performance.now(); const v = await fn(); return [performance.now() - a, v]; };

export async function contar() {
  let suma = 0;
  await db.asientos.each((a) => { suma += a.importe; });
  return { operaciones: await db.operaciones.count(), asientos: await db.asientos.count(), sumaTotal: suma };
}

async function registrar(operacion, asientos) {
  await db.transaction('rw', db.operaciones, db.asientos, async () => {
    await db.operaciones.add(operacion);
    await db.asientos.bulkAdd(asientos);
    const s = asientos.reduce((x, a) => x + a.importe, 0);
    if (s !== 0) throw new Error('Asientos desbalanceados: suma ' + s);
  });
}

export async function correr({ cuentas, operaciones, asientos, busquedas, opMala }) {
  const r = {};
  [r.borrar] = await t(() => db.transaction('rw', db.cuentas, db.operaciones, db.asientos, async () => {
    await db.asientos.clear(); await db.operaciones.clear(); await db.cuentas.clear();
  }));
  [r.carga] = await t(() => db.transaction('rw', db.cuentas, db.operaciones, db.asientos, async () => {
    await db.cuentas.bulkAdd(cuentas);
    await db.operaciones.bulkAdd(operaciones);
    await db.asientos.bulkAdd(asientos);
  }));
  const antes = await db.asientos.count();
  let rechazo = 'no rechazó';
  [r.invariante] = await t(async () => {
    try { await registrar(opMala.operacion, opMala.asientos); } catch (e) { rechazo = 'rechazó: ' + e.message; }
  });
  const despues = await db.asientos.count();
  r.invarianteResultado = rechazo + (despues === antes ? ' · deshizo todo' : ' · ¡quedaron datos!');
  [r.registrarUna] = await t(() => registrar(
    { id: 99999998, fecha: '2026-11-27', importe: 1890000, categoria: 12, descripcion: 'YPF' },
    [{ operacionId: 99999998, cuentaId: 12, importe: 1890000 }, { operacionId: 99999998, cuentaId: 1, importe: -1890000 }]));
  // IndexedDB no tiene SUM ni GROUP BY: hay que recorrer y sumar en JavaScript.
  let saldos, cats, cand = 0;
  [r.saldos, saldos] = await t(async () => {
    const m = new Map();
    await db.asientos.each((a) => m.set(a.cuentaId, (m.get(a.cuentaId) || 0) + a.importe));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  });
  [r.gastosMes, cats] = await t(async () => {
    const m = new Map();
    await db.operaciones.where('fecha').between('2026-10-01', '2026-10-31', true, true).each((o) => {
      if (o.categoria >= 10 && o.categoria <= 19) m.set(o.categoria, (m.get(o.categoria) || 0) + o.importe);
    });
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  });
  [r.conciliacion200] = await t(async () => {
    for (const b of busquedas) {
      cand += await db.operaciones.where('importe').between(b.min, b.max, true, true)
        .filter((o) => o.fecha >= b.desde && o.fecha <= b.hasta).count();
    }
  });
  r.candidatos = cand;
  r.saldos_datos = saldos;
  r.gastosMes_datos = cats;
  r.conteo = await contar();
  return r;
}
