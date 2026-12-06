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

describe('Solicitudes de ayuda avisadas a la red (HU-15, RF-27)', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;

  const nombres = ['titular', 'hija', 'hijo', 'ajeno'] as const;
  type Nombre = (typeof nombres)[number];
  const usuarios = Object.fromEntries(nombres.map((n) => [n, {
    id: randomUUID(),
    token: randomBytes(32).toString('base64url'),
  }])) as Record<Nombre, { id: string; token: string }>;
  const personaId = randomUUID();
  const base = `/familiares/${personaId}/alertas`;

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
      id: personaId, nombre: 'Prueba', apellidos: 'Ayuda', fechaNacimiento: '1945-01-01T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, 'hija')).status, 201);
    await prisma.miembroRed.createMany({
      data: [
        { personaId, usuarioId: usuarios.titular.id, rol: 'titular', estado: 'activo' },
        { personaId, usuarioId: usuarios.hijo.id, rol: 'cocuidador', estado: 'activo' },
      ],
    });
  });

  after(async () => {
    try {
      if (prisma) {
        await prisma.personaCuidada.deleteMany({ where: { id: personaId } });
        await prisma.usuario.deleteMany({ where: { id: { in: nombres.map((n) => usuarios[n].id) } } });
      }
    } finally {
      if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (prisma) await prisma.$disconnect();
    }
  });

  it('solo se registra con sesión y por alguien de la red', async () => {
    assert.equal((await request(base, 'POST', { destino: 'emergencias' })).status, 401);
    assert.equal((await request(base, 'POST', { destino: 'emergencias' }, 'ajeno')).status, 403);
    assert.equal((await request(base, 'POST', { destino: 'bomberos' }, 'titular')).status, 400);
    assert.equal((await request(base, 'POST', { destino: 'emergencias', ubicacion: { latitud: 200, longitud: 0 } }, 'titular')).status, 400);
  });

  it('avisa a los demás integrantes y guarda la ubicación solo si se envió', async () => {
    const sinUbicacion = await request(base, 'POST', { destino: 'cruz_roja' }, 'titular');
    assert.equal(sinUbicacion.status, 201);
    assert.equal(sinUbicacion.data.notificados, 2);
    assert.equal(sinUbicacion.data.alerta.ubicacion, null);
    assert.equal(sinUbicacion.data.alerta.estado, 'enviada');

    const conUbicacion = await request(base, 'POST', {
      destino: 'emergencias', ubicacion: { latitud: 25.686614, longitud: -100.316113, precision: 15 },
    }, 'titular');
    assert.equal(conUbicacion.status, 201);
    assert.deepEqual(conUbicacion.data.alerta.ubicacion, { latitud: 25.686614, longitud: -100.316113, precision: 15 });

    const avisosHija = (await request('/avisos', 'GET', undefined, 'hija')).data;
    const deAyuda = avisosHija.filter((a: { tipo: string; familiarID: string }) => a.tipo === 'alerta_ayuda' && a.familiarID === personaId);
    assert.equal(deAyuda.length, 2);
    assert.ok(deAyuda.some((a: { mensaje: string }) => /911/.test(a.mensaje) && /ubicación/.test(a.mensaje)));

    const avisosTitular = (await request('/avisos', 'GET', undefined, 'titular')).data;
    assert.equal(avisosTitular.some((a: { tipo: string }) => a.tipo === 'alerta_ayuda'), false);
    const avisosAjeno = (await request('/avisos', 'GET', undefined, 'ajeno')).data;
    assert.equal(avisosAjeno.length, 0);
  });

  it('muestra el historial con fecha, quién pidió ayuda, estado y quién la atendió (RF-29)', async () => {
    const historial = await request(base, 'GET', undefined, 'hijo');
    assert.equal(historial.status, 200);
    assert.equal(historial.data.length, 2);
    assert.equal(historial.data[0].creadaPor, 'titular');
    assert.ok(historial.data.every((a: { estado: string; creadaEn: string }) => a.estado === 'enviada' && a.creadaEn));
    assert.equal((await request(base, 'GET', undefined, 'ajeno')).status, 403);

    const alertaId = historial.data[0].id;
    const atendida = await request(`${base}/${alertaId}/atender`, 'PUT', undefined, 'hijo');
    assert.equal(atendida.status, 200);
    assert.equal(atendida.data.estado, 'atendida');
    assert.equal(atendida.data.atendidaPor, 'hijo');
    const repetida = await request(`${base}/${alertaId}/atender`, 'PUT', undefined, 'hija');
    assert.equal(repetida.status, 409);
    assert.match(repetida.data.error, /hijo/);
    assert.equal((await request(`${base}/${alertaId}/atender`, 'PUT', undefined, 'ajeno')).status, 403);

    const avisos = (await request('/avisos', 'GET', undefined, 'hija')).data;
    assert.equal(avisos.some((a: { id: string }) => a.id === `alerta-${alertaId}`), false);
  });
});
