import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';

const databaseURL = process.env.TEST_DATABASE_URL;
if (!databaseURL) throw new Error('Define TEST_DATABASE_URL con una base MySQL local terminada en _test');
const target = new URL(databaseURL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || !target.pathname.endsWith('_test')) {
  throw new Error('Las pruebas requieren una base local cuyo nombre termine en _test');
}
process.env.DATABASE_URL = databaseURL;
process.env.DB_CA_PATH = '';
process.env.OTP_HMAC_SECRET = randomBytes(32).toString('hex');

describe('Tomas compartidas por la red y avisos (HU-18, RF-22)', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;

  const nombres = ['admin', 'cocuidador', 'lectura', 'ajeno'] as const;
  type Nombre = (typeof nombres)[number];
  const usuarios = Object.fromEntries(nombres.map((n) => [n, {
    id: randomUUID(),
    token: randomBytes(32).toString('base64url'),
  }])) as Record<Nombre, { id: string; token: string }>;
  const personaId = randomUUID();
  const medicamentoId = randomUUID();
  const ayer = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const horarios = Array.from({ length: 12 }, (_, i) => `${String(i * 2).padStart(2, '0')}:00`);
  const tomas = `/familiares/${personaId}/medicamentos/${medicamentoId}/tomas`;

  async function request(path: string, method = 'GET', body?: unknown, quien?: Nombre) {
    const response = await fetch(baseURL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(quien ? { Authorization: `Bearer ${usuarios[quien].token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const texto = await response.text();
    return { status: response.status, data: texto ? JSON.parse(texto) : null };
  }

  before(async () => {
    prisma = (await import('../src/database/cliente')).prisma;
    for (const n of nombres) {
      const u = usuarios[n];
      await prisma.usuario.create({ data: { id: u.id, telefono: `+52${randomInt(1_000_000_000, 2_000_000_000)}`, nombre: n } });
      await prisma.sesionDispositivo.create({
        data: { usuarioId: u.id, plataforma: 'ios', refreshTokenHash: createHash('sha256').update(u.token).digest('hex'), ultimoAcceso: new Date() },
      });
    }
    const { crearApp } = await import('../src/app');
    server = crearApp().listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert(address && typeof address !== 'string');
    baseURL = `http://127.0.0.1:${address.port}`;

    assert.equal((await request('/familiares', 'POST', {
      id: personaId, nombre: 'Prueba', apellidos: 'Tomas', fechaNacimiento: '1950-01-01T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, 'admin')).status, 201);
    await prisma.miembroRed.createMany({
      data: [
        { personaId, usuarioId: usuarios.cocuidador.id, rol: 'cocuidador', estado: 'activo' },
        { personaId, usuarioId: usuarios.lectura.id, rol: 'solo_lectura', estado: 'activo' },
      ],
    });
    assert.equal((await request(`/familiares/${personaId}/medicamentos`, 'POST', {
      id: medicamentoId, name: 'Metformina', dose: '850', unit: 'mg', startDate: ayer,
      scheduleTimes: horarios, timeZone: 'UTC', missedMarginMinutes: 5,
    }, 'admin')).status, 201);
  });

  after(async () => {
    try {
      if (prisma) {
        await prisma.registroToma.deleteMany({ where: { medicamentoId } });
        await prisma.personaCuidada.deleteMany({ where: { id: personaId } });
        await prisma.usuario.deleteMany({ where: { id: { in: nombres.map((n) => usuarios[n].id) } } });
      }
    } finally {
      if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (prisma) await prisma.$disconnect();
    }
  });

  it('muestra a toda la red las tomas programadas del día', async () => {
    const agenda = await request(`${tomas}/hoy`, 'GET', undefined, 'cocuidador');
    assert.equal(agenda.status, 200);
    assert.equal(agenda.data.length, 12);
    assert.deepEqual(agenda.data.map((t: { hora: string }) => t.hora), horarios);
    assert.equal((await request(`${tomas}/hoy`, 'GET', undefined, 'ajeno')).status, 403);
  });

  it('evita registrar dos veces la misma toma y dice quién la registró', async () => {
    const agenda = (await request(`${tomas}/hoy`, 'GET', undefined, 'admin')).data;
    const programadaPara = agenda[0].programadaPara;
    const primera = await request(tomas, 'POST', { estado: 'tomada', programadaPara }, 'admin');
    assert.equal(primera.status, 201);
    assert.equal(primera.data.autor, 'admin');
    const segunda = await request(tomas, 'POST', { estado: 'tomada', programadaPara }, 'cocuidador');
    assert.equal(segunda.status, 409);
    assert.match(segunda.data.error, /admin/);
    const despues = (await request(`${tomas}/hoy`, 'GET', undefined, 'cocuidador')).data;
    assert.equal(despues[0].estado, 'tomada');
    assert.equal(despues[0].autor, 'admin');
    assert.equal((await request(tomas, 'POST', { estado: 'tomada', programadaPara: agenda[1].programadaPara }, 'lectura')).status, 403);
  });

  it('una toma pospuesta se puede completar después', async () => {
    const agenda = (await request(`${tomas}/hoy`, 'GET', undefined, 'admin')).data;
    const programadaPara = agenda[1].programadaPara;
    assert.equal((await request(tomas, 'POST', { estado: 'pospuesta', programadaPara }, 'cocuidador')).status, 201);
    assert.equal((await request(tomas, 'POST', { estado: 'pospuesta', programadaPara }, 'admin')).status, 409);
    const completada = await request(tomas, 'POST', { estado: 'tomada', programadaPara }, 'admin');
    assert.equal(completada.status, 201);
    assert.equal(completada.data.estado, 'tomada');
    assert.equal(completada.data.autor, 'admin');
  });

  it('descuenta existencias con cada toma y avisa cuando hay que resurtir (HU-21)', async () => {
    const ruta = `/familiares/${personaId}/medicamentos/${medicamentoId}`;
    const actualizado = await request(ruta, 'PUT', {
      id: medicamentoId, name: 'Metformina', dose: '850', unit: 'mg', startDate: ayer,
      scheduleTimes: horarios, timeZone: 'UTC', missedMarginMinutes: 5, stock: '30', refillThresholdDays: 2,
    }, 'admin');
    assert.equal(actualizado.status, 200);
    assert.equal(actualizado.data.daysLeft, 2);
    const agenda = (await request(`${tomas}/hoy`, 'GET', undefined, 'admin')).data;
    const libre = agenda.find((t: { estado: string }) => t.estado === 'pendiente' || t.estado === 'sin_registrar');
    assert.ok(libre);
    assert.equal((await request(tomas, 'POST', { estado: 'tomada', programadaPara: libre.programadaPara }, 'cocuidador')).status, 201);
    const lista = (await request(`/familiares/${personaId}/medicamentos`, 'GET', undefined, 'admin')).data;
    assert.equal(lista.find((m: { id: string }) => m.id === medicamentoId).stock, '29.00');
    const avisos = (await request('/avisos', 'GET', undefined, 'cocuidador')).data;
    assert.ok(avisos.some((a: { tipo: string; medicamentoID: string }) => a.tipo === 'resurtido' && a.medicamentoID === medicamentoId));
  });

  it('avisa a la red de las tomas que nadie registró a tiempo', async () => {
    const avisos = await request('/avisos', 'GET', undefined, 'cocuidador');
    assert.equal(avisos.status, 200);
    const pendientes = avisos.data.filter((a: { tipo: string; medicamentoID: string }) =>
      a.tipo === 'toma_sin_registrar' && a.medicamentoID === medicamentoId);
    assert.ok(pendientes.length > 0);
    const fecha = pendientes[0].fecha;
    assert.equal((await request(tomas, 'POST', { estado: 'omitida', programadaPara: fecha }, 'cocuidador')).status, 201);
    const despues = (await request('/avisos', 'GET', undefined, 'admin')).data;
    assert.equal(despues.some((a: { id: string }) => a.id === pendientes[0].id), false);
    const ajeno = (await request('/avisos', 'GET', undefined, 'ajeno')).data;
    assert.equal(ajeno.some((a: { familiarID: string }) => a.familiarID === personaId), false);
    assert.equal((await request('/avisos')).status, 401);
  });
});
