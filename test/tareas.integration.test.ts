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

describe('Tareas y turnos de la red (HU-26, RF-12)', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;

  const nombres = ['admin', 'temporal', 'lectura', 'ajeno'] as const;
  type Nombre = (typeof nombres)[number];
  const usuarios = Object.fromEntries(nombres.map((n) => [n, {
    id: randomUUID(),
    token: randomBytes(32).toString('base64url'),
  }])) as Record<Nombre, { id: string; token: string }>;
  const personaId = randomUUID();
  const base = `/familiares/${personaId}/tareas`;
  const enHoras = (horas: number) => new Date(Date.now() + horas * 60 * 60 * 1000).toISOString();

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
      id: personaId, nombre: 'Prueba', apellidos: 'Tareas', fechaNacimiento: '1950-01-01T12:00:00Z',
      parentesco: 'padre', tipoCuidado: 'adultoMayor',
    }, 'admin')).status, 201);
    await prisma.miembroRed.createMany({
      data: [
        { personaId, usuarioId: usuarios.temporal.id, rol: 'temporal', estado: 'activo', venceEn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
        { personaId, usuarioId: usuarios.lectura.id, rol: 'solo_lectura', estado: 'activo' },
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

  it('quien administra asigna tareas y turnos con responsable, horario y estado', async () => {
    const lista = await request(base, 'GET', undefined, 'admin');
    assert.equal(lista.status, 200);
    assert.equal(lista.data.puedeEditar, true);
    assert.ok(lista.data.responsables.some((r: { id: string }) => r.id === usuarios.temporal.id));
    assert.equal(lista.data.responsables.some((r: { id: string }) => r.id === usuarios.lectura.id), false);

    const turno = await request(base, 'POST', {
      tipo: 'turno', titulo: 'Turno de noche', responsableID: usuarios.temporal.id, inicio: enHoras(1), fin: enHoras(9),
    }, 'admin');
    assert.equal(turno.status, 201);
    assert.equal(turno.data.responsableNombre, 'temporal');
    assert.equal(turno.data.estado, 'pendiente');
    assert.equal((await request(base, 'POST', { titulo: 'Bañar', inicio: enHoras(2) }, 'admin')).status, 201);
    assert.equal((await request(base, 'POST', { tipo: 'turno', titulo: 'Sin fin', inicio: enHoras(2) }, 'admin')).status, 400);
    assert.equal((await request(base, 'POST', { titulo: 'Fin antes', inicio: enHoras(2), fin: enHoras(1) }, 'admin')).status, 400);
    assert.equal((await request(base, 'POST', { titulo: 'Ajeno', inicio: enHoras(2), responsableID: usuarios.ajeno.id }, 'admin')).status, 400);
  });

  it('el acceso temporal solo ve sus tareas y puede marcarlas', async () => {
    const lista = await request(base, 'GET', undefined, 'temporal');
    assert.equal(lista.status, 200);
    assert.equal(lista.data.puedeEditar, false);
    assert.equal(lista.data.tareas.length, 1);
    assert.equal(lista.data.tareas[0].esMia, true);
    const tareaId = lista.data.tareas[0].id;
    const hecha = await request(`${base}/${tareaId}/estado`, 'PUT', { estado: 'hecha' }, 'temporal');
    assert.equal(hecha.status, 200);
    assert.equal(hecha.data.estado, 'hecha');
    assert.equal((await request(base, 'POST', { titulo: 'No puede', inicio: enHoras(1) }, 'temporal')).status, 403);
    assert.equal((await request(`/familiares/${personaId}/ficha-medica`, 'GET', undefined, 'temporal')).status, 403);
    assert.equal((await request(`/familiares/${personaId}/citas`, 'GET', undefined, 'temporal')).status, 403);
  });

  it('solo lectura ve las tareas pero no las cambia; alguien ajeno no las ve', async () => {
    const lista = await request(base, 'GET', undefined, 'lectura');
    assert.equal(lista.data.tareas.length, 2);
    const otra = lista.data.tareas.find((t: { esMia: boolean; responsableID: string | null }) => !t.responsableID);
    assert.equal((await request(`${base}/${otra.id}/estado`, 'PUT', { estado: 'hecha' }, 'lectura')).status, 403);
    assert.equal((await request(base, 'GET', undefined, 'ajeno')).status, 403);
    assert.equal((await request(`${base}/${otra.id}`, 'DELETE', undefined, 'admin')).status, 204);
  });

  it('el acceso temporal vence y deja de ver las tareas', async () => {
    await prisma.miembroRed.updateMany({
      where: { personaId, usuarioId: usuarios.temporal.id },
      data: { venceEn: new Date(Date.now() - 1000) },
    });
    assert.equal((await request(base, 'GET', undefined, 'temporal')).status, 403);
  });
});
