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

describe('Medicamentos, tomas y citas: sesión y permisos', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;

  const nombres = ['admin', 'cocuidador', 'lectura', 'temporal', 'profesional', 'ajeno'] as const;
  type Nombre = (typeof nombres)[number];
  const usuarios = Object.fromEntries(nombres.map((n) => [n, {
    id: randomUUID(),
    digitos: String(randomInt(1_000_000_000, 2_000_000_000)),
    token: randomBytes(32).toString('base64url'),
  }])) as Record<Nombre, { id: string; digitos: string; token: string }>;
  const personaId = randomUUID();
  const medicamentoId = randomUUID();
  const medicamentos = `/familiares/${personaId}/medicamentos`;
  const tomas = `${medicamentos}/${medicamentoId}/tomas`;
  const citas = `/familiares/${personaId}/citas`;
  const medicamento = {
    id: medicamentoId, recipientID: personaId, name: 'Losartán', presentation: 'Tableta', dose: '50.00',
    unit: 'mg', frequency: 'Cada 24 horas', startDate: '2026-01-10', endDate: null, indication: null,
    stock: '30.00', refillThresholdDays: 5,
  };
  const cita = { especialista: 'Dra. López', especialidad: 'Cardiología', fechaHora: '2027-01-15T16:00:00Z' };
  let minuto = 0;
  const toma = () => ({ estado: 'tomada', programadaPara: new Date(Date.UTC(2026, 11, 1, 8, minuto++)).toISOString() });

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

    const creada = await request('/familiares', 'POST', {
      id: personaId, nombre: 'Rosa', apellidos: 'Hernández', fechaNacimiento: '1953-04-12T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, 'admin');
    assert.equal(creada.status, 201);
    const vence = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await prisma.miembroRed.createMany({
      data: [
        { personaId, usuarioId: usuarios.cocuidador.id, rol: 'cocuidador', estado: 'activo' },
        { personaId, usuarioId: usuarios.lectura.id, rol: 'solo_lectura', estado: 'activo' },
        { personaId, usuarioId: usuarios.temporal.id, rol: 'temporal', estado: 'activo', venceEn: vence },
        { personaId, usuarioId: usuarios.profesional.id, rol: 'profesional', estado: 'activo', venceEn: vence },
      ],
    });
    assert.equal((await request(medicamentos, 'POST', medicamento, 'admin')).status, 201);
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

  it('exige sesión en todas las rutas', async () => {
    assert.equal((await request(medicamentos)).status, 401);
    assert.equal((await request(medicamentos, 'POST', { ...medicamento, id: randomUUID() })).status, 401);
    assert.equal((await request(`${medicamentos}/${medicamentoId}`, 'PUT', medicamento)).status, 401);
    assert.equal((await request(`${medicamentos}/${medicamentoId}`, 'DELETE')).status, 401);
    assert.equal((await request(tomas)).status, 401);
    assert.equal((await request(tomas, 'POST', toma())).status, 401);
    assert.equal((await request(citas)).status, 401);
    assert.equal((await request(citas, 'POST', cita)).status, 401);
    assert.equal((await request(`${citas}/${randomUUID()}`, 'PUT', cita)).status, 401);
    assert.equal(await prisma.medicamento.count({ where: { id: medicamentoId } }), 1);
  });

  it('niega todo a quien no está en la red y a un profesional', async () => {
    for (const quien of ['ajeno', 'profesional'] as const) {
      for (const [ruta, metodo, cuerpo] of [
        [medicamentos, 'GET', undefined],
        [`${medicamentos}/${medicamentoId}`, 'DELETE', undefined],
        [tomas, 'GET', undefined],
        [tomas, 'POST', toma()],
        [citas, 'GET', undefined],
        [citas, 'POST', cita],
      ] as const) {
        assert.equal((await request(ruta, metodo, cuerpo, quien)).status, 403, `${quien} ${metodo} ${ruta}`);
      }
    }
    assert.equal((await request(`/familiares/${randomUUID()}/medicamentos`, 'GET', undefined, 'admin')).status, 403);
    assert.equal(await prisma.medicamento.count({ where: { id: medicamentoId } }), 1);
  });

  it('cualquier integrante lee; solo los editores cambian medicamentos y citas', async () => {
    for (const quien of ['admin', 'cocuidador', 'lectura', 'temporal'] as const) {
      assert.equal((await request(medicamentos, 'GET', undefined, quien)).status, 200, quien);
      assert.equal((await request(tomas, 'GET', undefined, quien)).status, 200, quien);
      assert.equal((await request(citas, 'GET', undefined, quien)).status, 200, quien);
    }
    for (const quien of ['lectura', 'temporal'] as const) {
      const negado = await request(`${medicamentos}/${medicamentoId}`, 'PUT', medicamento, quien);
      assert.deepEqual(negado, { status: 403, data: { error: 'Tu rol no permite editar esta información' } });
      assert.equal((await request(`${medicamentos}/${medicamentoId}`, 'DELETE', undefined, quien)).status, 403);
      assert.equal((await request(medicamentos, 'POST', { ...medicamento, id: randomUUID() }, quien)).status, 403);
      assert.equal((await request(citas, 'POST', cita, quien)).status, 403);
    }
    const creada = await request(citas, 'POST', cita, 'cocuidador');
    assert.equal(creada.status, 201);
    assert.equal((await request(`${citas}/${creada.data.id}`, 'PUT', cita, 'lectura')).status, 403);
    assert.equal((await request(`${citas}/${creada.data.id}`, 'PUT', { ...cita, lugar: 'Consultorio 3' }, 'admin')).status, 200);
    assert.equal((await request(`${medicamentos}/${medicamentoId}`, 'PUT', { ...medicamento, stock: '25.00' }, 'cocuidador')).status, 200);
  });

  it('registran tomas los cuidadores y el acceso temporal, no solo lectura', async () => {
    assert.equal((await request(tomas, 'POST', toma(), 'lectura')).status, 403);
    for (const quien of ['admin', 'cocuidador', 'temporal'] as const) {
      assert.equal((await request(tomas, 'POST', toma(), quien)).status, 201, quien);
    }
    assert.equal(await prisma.registroToma.count({ where: { medicamentoId } }), 3);
  });
});
