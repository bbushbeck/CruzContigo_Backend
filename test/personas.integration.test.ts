import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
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

describe('Personas a cargo: sesión, permisos, datos y límites', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;
  let reiniciarLimites: () => void;

  const nombres = ['admin', 'cuidador', 'ajeno'] as const;
  type Nombre = (typeof nombres)[number];
  const usuarios = Object.fromEntries(nombres.map((n) => [n, {
    id: randomUUID(),
    digitos: String(randomInt(1_000_000_000, 2_000_000_000)),
    token: randomBytes(32).toString('base64url'),
  }])) as Record<Nombre, { id: string; digitos: string; token: string }>;
  const personaId = randomUUID();
  const persona = {
    id: personaId, nombre: 'Rosa María', apellidos: 'Hernández López', fechaNacimiento: '1953-04-12T12:00:00Z',
    parentesco: 'madre', tipoCuidado: 'adultoMayor', telefono: '8112345678', notas: 'Usa bastón',
  };

  async function request(path: string, method = 'GET', body?: unknown, quien?: Nombre, cuerpoCrudo?: string) {
    const response = await fetch(baseURL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(quien ? { Authorization: `Bearer ${usuarios[quien].token}` } : {}) },
      ...(cuerpoCrudo !== undefined ? { body: cuerpoCrudo } : body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const texto = await response.text();
    return { status: response.status, data: texto ? JSON.parse(texto) : null, espera: response.headers.get('retry-after') };
  }

  before(async () => {
    prisma = (await import('../src/database/cliente')).prisma;
    reiniciarLimites = (await import('../src/common/utils/limite')).reiniciarLimites;
    for (const n of nombres) {
      const u = usuarios[n];
      await prisma.usuario.create({ data: { id: u.id, telefono: `+52${u.digitos}`, nombre: n } });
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

    const creada = await request('/familiares', 'POST', persona, 'admin');
    assert.equal(creada.status, 201);
    await prisma.miembroRed.create({ data: { personaId, usuarioId: usuarios.cuidador.id, rol: 'cocuidador', estado: 'activo' } });
  });

  beforeEach(() => reiniciarLimites());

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

  it('exige sesión en todas las rutas', async () => {
    assert.equal((await request('/familiares')).status, 401);
    assert.equal((await request(`/familiares/${personaId}`)).status, 401);
    assert.equal((await request('/familiares', 'POST', { ...persona, id: randomUUID() })).status, 401);
    assert.equal((await request(`/familiares/${personaId}`, 'PUT', persona)).status, 401);
    assert.equal((await request(`/familiares/${personaId}`, 'DELETE')).status, 401);
    assert.equal((await request('/familiares', 'GET', undefined, undefined)).status, 401);
    const conEncabezadoViejo = await fetch(`${baseURL}/familiares`, { headers: { 'X-Usuario-Id': usuarios.admin.id } });
    assert.equal(conEncabezadoViejo.status, 401);
    assert.equal(await prisma.personaCuidada.count({ where: { id: personaId } }), 1);
  });

  it('solo muestra la persona a su red', async () => {
    const lista = await request('/familiares', 'GET', undefined, 'ajeno');
    assert.equal(lista.status, 200);
    assert.equal(lista.data.some((p: { id: string }) => p.id === personaId), false);
    const detalle = await request(`/familiares/${personaId}`, 'GET', undefined, 'ajeno');
    assert.deepEqual(detalle, { status: 403, data: { error: 'No tienes acceso a esta persona' }, espera: null });
    assert.equal((await request(`/familiares/${randomUUID()}`, 'GET', undefined, 'admin')).status, 403);
    assert.equal((await request(`/familiares/${personaId}`, 'GET', undefined, 'cuidador')).status, 200);
  });

  it('separa nombre y apellidos y guarda las notas', async () => {
    const { data } = await request(`/familiares/${personaId}`, 'GET', undefined, 'admin');
    assert.equal(data.nombre, 'Rosa María');
    assert.equal(data.apellidos, 'Hernández López');
    assert.equal(data.notas, 'Usa bastón');
    assert.equal(data.rol, 'administrador');

    const editada = await request(`/familiares/${personaId}`, 'PUT', { ...persona, nombre: 'Rosa', apellidos: 'María Hernández', notas: null }, 'admin');
    assert.equal(editada.status, 200);
    assert.equal(editada.data.nombre, 'Rosa');
    assert.equal(editada.data.apellidos, 'María Hernández');
    assert.equal(editada.data.notas, null);
    assert.equal((await prisma.personaCuidada.findUniqueOrThrow({ where: { id: personaId } })).nombre, 'Rosa María Hernández');

    const sinApellidos = randomUUID();
    await prisma.personaCuidada.create({
      data: { id: sinApellidos, nombre: 'Juan Pérez', fechaNacimiento: new Date('1950-01-01'), tipoCuidado: 'otro',
        miembros: { create: { usuarioId: usuarios.admin.id, rol: 'administrador', estado: 'activo' } } },
    });
    try {
      const antigua = await request(`/familiares/${sinApellidos}`, 'GET', undefined, 'admin');
      assert.equal(antigua.data.nombre, 'Juan');
      assert.equal(antigua.data.apellidos, 'Pérez');
    } finally {
      await prisma.personaCuidada.delete({ where: { id: sinApellidos } });
    }
  });

  it('solo el gestor elimina', async () => {
    const otra = randomUUID();
    assert.equal((await request('/familiares', 'POST', { ...persona, id: otra }, 'admin')).status, 201);
    await prisma.miembroRed.create({ data: { personaId: otra, usuarioId: usuarios.cuidador.id, rol: 'cocuidador', estado: 'activo' } });
    assert.equal((await request(`/familiares/${otra}`, 'DELETE', undefined, 'cuidador')).status, 403);
    assert.equal((await request(`/familiares/${otra}`, 'DELETE', undefined, 'ajeno')).status, 403);
    assert.equal((await request(`/familiares/${otra}`, 'DELETE', undefined, 'admin')).status, 204);
    assert.equal(await prisma.personaCuidada.count({ where: { id: otra } }), 0);
  });

  it('responde 413 a un cuerpo de más de 100 KB', async () => {
    const grande = JSON.stringify({ ...persona, notas: 'x'.repeat(120_000) });
    const respuesta = await request('/familiares', 'POST', undefined, 'admin', grande);
    assert.deepEqual(respuesta, { status: 413, data: { error: 'El contenido enviado es demasiado grande' }, espera: null });
  });

  it('limita las solicitudes de código con 429', async () => {
    const telefono = String(randomInt(1_000_000_000, 2_000_000_000));
    try {
      assert.equal((await request('/auth/phone/request-code', 'POST', { phoneNumber: telefono })).status, 200);
      const repetida = await request('/auth/phone/request-code', 'POST', { phoneNumber: telefono });
      assert.equal(repetida.status, 429);
      assert.equal(repetida.data.error, 'Demasiados intentos. Espera un momento y vuelve a intentarlo.');
      assert(Number(repetida.espera) > 0 && Number(repetida.espera) <= 60);

      const otro = String(randomInt(1_000_000_000, 2_000_000_000));
      assert.equal((await request('/auth/phone/request-code', 'POST', { phoneNumber: otro })).status, 200);
      await prisma.verificacionOtp.deleteMany({ where: { telefono: `+52${otro}` } });
    } finally {
      await prisma.verificacionOtp.deleteMany({ where: { telefono: `+52${telefono}` } });
    }
  });

  it('limita las solicitudes de una misma IP', async () => {
    const telefonos: string[] = [];
    try {
      let ultimo = 0;
      for (let i = 0; i < 31; i++) {
        const telefono = String(randomInt(1_000_000_000, 2_000_000_000));
        telefonos.push(`+52${telefono}`);
        ultimo = (await request('/auth/phone/request-code', 'POST', { phoneNumber: telefono })).status;
        if (i < 30) assert.equal(ultimo, 200);
      }
      assert.equal(ultimo, 429);
    } finally {
      await prisma.verificacionOtp.deleteMany({ where: { telefono: { in: telefonos } } });
    }
  });
});
