import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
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

describe('Sesiones activas: listar y cerrar un teléfono perdido (RF-04, RF-06)', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;

  const titular = { id: randomUUID(), telefono: `+52${randomInt(1_000_000_000, 2_000_000_000)}` };
  const otro = { id: randomUUID(), telefono: `+52${randomInt(1_000_000_000, 2_000_000_000)}` };
  const tokens = { actual: randomBytes(32).toString('base64url'), perdido: randomBytes(32).toString('base64url'), tableta: randomBytes(32).toString('base64url'), otro: randomBytes(32).toString('base64url') };
  const ids: Record<keyof typeof tokens, string> = { actual: randomUUID(), perdido: randomUUID(), tableta: randomUUID(), otro: randomUUID() };
  const hash = (token: string) => createHash('sha256').update(token).digest('hex');

  async function request(path: string, method: string, token?: string, body?: unknown, dispositivo?: string) {
    const response = await fetch(baseURL + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(dispositivo ? { 'X-Dispositivo': dispositivo } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const texto = await response.text();
    return { status: response.status, data: texto ? JSON.parse(texto) : null };
  }

  before(async () => {
    prisma = (await import('../src/database/cliente')).prisma;
    await prisma.usuario.createMany({ data: [{ ...titular, nombre: 'titular' }, { ...otro, nombre: 'otro' }] });
    const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000);
    await prisma.sesionDispositivo.createMany({
      data: [
        { id: ids.actual, usuarioId: titular.id, plataforma: 'ios', nombreDispositivo: 'iPhone · iOS 26.1', refreshTokenHash: hash(tokens.actual), ultimoAcceso: hace(0) },
        { id: ids.perdido, usuarioId: titular.id, plataforma: 'ios', nombreDispositivo: 'iPhone · iOS 18.6', refreshTokenHash: hash(tokens.perdido), ultimoAcceso: hace(5) },
        { id: ids.tableta, usuarioId: titular.id, plataforma: 'ios', refreshTokenHash: hash(tokens.tableta), ultimoAcceso: hace(10) },
        { id: ids.otro, usuarioId: otro.id, plataforma: 'ios', refreshTokenHash: hash(tokens.otro), ultimoAcceso: hace(0) },
      ],
    });

    const { crearApp } = await import('../src/app');
    server = crearApp().listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert(address && typeof address !== 'string');
    baseURL = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    try {
      if (prisma) await prisma.usuario.deleteMany({ where: { id: { in: [titular.id, otro.id] } } });
    } finally {
      if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (prisma) await prisma.$disconnect();
    }
  });

  it('lista solo las sesiones activas de la cuenta, con la actual primero', async () => {
    const lista = await request('/cuenta/sesiones', 'GET', tokens.actual);
    assert.equal(lista.status, 200);
    assert.deepEqual(lista.data.map((s: { id: string }) => s.id), [ids.actual, ids.perdido, ids.tableta]);
    assert.equal(lista.data[0].esEsta, true);
    assert.equal(lista.data[1].esEsta, false);
    assert.equal(lista.data[1].dispositivo, 'iPhone · iOS 18.6');
    assert.match(lista.data[1].ultimoAcceso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.equal((await request('/cuenta/sesiones', 'GET')).status, 401);
  });

  it('cierra la sesión del teléfono perdido y ese teléfono vuelve a pedir verificación', async () => {
    assert.equal((await request(`/cuenta/sesiones/${ids.perdido}`, 'DELETE', tokens.actual)).status, 204);
    assert.equal((await request('/cuenta/sesiones', 'GET', tokens.perdido)).status, 401);
    assert.equal((await request('/familiares', 'GET', tokens.perdido)).status, 401);
    const registro = await prisma.sesionDispositivo.findUniqueOrThrow({ where: { id: ids.perdido } });
    assert.ok(registro.revocadaEn);

    const lista = await request('/cuenta/sesiones', 'GET', tokens.actual);
    assert.deepEqual(lista.data.map((s: { id: string }) => s.id), [ids.actual, ids.tableta]);
    assert.equal((await request(`/cuenta/sesiones/${ids.perdido}`, 'DELETE', tokens.actual)).status, 404);
  });

  it('no cierra la sesión actual ni las de otra cuenta', async () => {
    assert.equal((await request(`/cuenta/sesiones/${ids.actual}`, 'DELETE', tokens.actual)).status, 400);
    assert.equal((await request(`/cuenta/sesiones/${ids.otro}`, 'DELETE', tokens.actual)).status, 404);
    assert.equal((await request('/cuenta/sesiones', 'GET', tokens.otro)).status, 200);
  });

  it('cierra todas las demás sesiones y conserva la actual', async () => {
    assert.equal((await request('/cuenta/sesiones', 'DELETE', tokens.actual)).status, 204);
    assert.equal((await request('/cuenta/sesiones', 'GET', tokens.tableta)).status, 401);
    const lista = await request('/cuenta/sesiones', 'GET', tokens.actual);
    assert.deepEqual(lista.data.map((s: { id: string }) => s.id), [ids.actual]);
    assert.equal((await request('/cuenta/sesiones', 'GET', tokens.otro)).status, 200);
  });

  it('una sesión inactiva más de 15 minutos se invalida en cualquier ruta (RNF-01)', async () => {
    const token = randomBytes(32).toString('base64url');
    const sesion = await prisma.sesionDispositivo.create({
      data: { usuarioId: titular.id, plataforma: 'ios', refreshTokenHash: hash(token), ultimoAcceso: new Date(Date.now() - 16 * 60_000) },
    });
    assert.equal((await request('/cuenta/sesiones', 'GET', token)).status, 401);
    assert.equal((await request('/cuenta/sesiones', 'DELETE', token)).status, 401);
    const registro = await prisma.sesionDispositivo.findUniqueOrThrow({ where: { id: sesion.id } });
    assert.ok(registro.revocadaEn);
  });

  it('al iniciar sesión guarda desde qué dispositivo', async () => {
    const challengeId = randomUUID();
    const code = '123456';
    await prisma.verificacionOtp.create({
      data: {
        id: challengeId,
        telefono: titular.telefono,
        codigoHash: createHmac('sha256', process.env.OTP_HMAC_SECRET!).update(`${challengeId}:${code}`).digest('hex'),
        expiraEn: new Date(Date.now() + 60_000),
      },
    });
    const respuesta = await request('/auth/phone/verify-code', 'POST', undefined, { challengeId, code }, 'iPhone · iOS 27.0');
    assert.equal(respuesta.status, 200);
    const lista = await request('/cuenta/sesiones', 'GET', respuesta.data.token);
    assert.equal(lista.data[0].esEsta, true);
    assert.equal(lista.data[0].dispositivo, 'iPhone · iOS 27.0');
    await prisma.verificacionOtp.deleteMany({ where: { id: challengeId } });
  });
});
