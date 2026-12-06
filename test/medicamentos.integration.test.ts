import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';

// Nunca usa el DATABASE_URL de Aiven ni el .env del desarrollador.
const databaseURL = process.env.TEST_DATABASE_URL;
if (!databaseURL) throw new Error('Define TEST_DATABASE_URL con una base MySQL local terminada en _test');
const target = new URL(databaseURL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || !target.pathname.endsWith('_test')) {
  throw new Error('Las pruebas requieren una base local cuyo nombre termine en _test');
}
process.env.DATABASE_URL = databaseURL;
process.env.DB_CA_PATH = '';
// El router de auth incorporado desde main requiere una clave al crear la app.
// Se genera solo para este proceso de pruebas; no se guarda ni modifica el .env.
process.env.OTP_HMAC_SECRET = randomBytes(32).toString('hex');

describe('Medicamentos: API y persistencia MySQL', () => {
  let server: Server;
  let baseURL: string;
  let prisma: typeof import('../src/database/cliente').prisma;
  const personaId = randomUUID();
  const otraPersonaId = randomUUID();
  const medicamentoId = randomUUID();
  const path = (persona = personaId) => `/familiares/${persona}/medicamentos`;
  const usuario = { id: randomUUID(), token: randomBytes(32).toString('base64url') };
  const ajeno = { id: randomUUID(), token: randomBytes(32).toString('base64url') };
  const medicamento = {
    id: medicamentoId, recipientID: personaId, name: 'Medicamento de prueba',
    presentation: 'Solución', dose: '0.50', unit: 'ml', frequency: 'Según indicación médica',
    scheduleTime: '08:00', scheduleTimes: ['08:00', '20:00'], timeZone: 'America/Monterrey',
    startDate: '2026-01-10', endDate: null,
    indication: null, stock: '20.25', refillThresholdDays: 5,
  };

  async function request(path: string, method = 'GET', body?: unknown, token: string | null = usuario.token) {
    const response = await fetch(baseURL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = response.status === 204 ? null : await response.json();
    return { status: response.status, data };
  }

  before(async () => {
    prisma = (await import('../src/database/cliente')).prisma;
    for (const u of [usuario, ajeno]) {
      await prisma.usuario.create({ data: { id: u.id, telefono: `+52${randomInt(1_000_000_000, 2_000_000_000)}` } });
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
    for (const id of [personaId, otraPersonaId]) {
      const response = await request('/familiares', 'POST', {
        id, nombre: 'Prueba', apellidos: 'Medicamentos', fechaNacimiento: '1980-01-01T12:00:00Z',
        parentesco: 'otro', tipoCuidado: 'otro',
      });
      assert.equal(response.status, 201);
    }
  });

  after(async () => {
    try {
      if (prisma) {
        await prisma.personaCuidada.deleteMany({ where: { id: { in: [personaId, otraPersonaId] } } });
        await prisma.usuario.deleteMany({ where: { id: { in: [usuario.id, ajeno.id] } } });
      }
    } finally {
      if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      if (prisma) await prisma.$disconnect();
    }
  });

  it('registra y persiste el medicamento con el contrato de iOS', async () => {
    // Autenticación y medicamentos deben seguir montados después del merge.
    assert.equal((await request('/auth/phone/request-code', 'POST', {})).status, 400);
    assert.deepEqual(await request(path()), { status: 200, data: [] });
    const result = await request(path(), 'POST', medicamento);
    assert.equal(result.status, 201);
    assert.deepEqual(result.data, medicamento);
    assert.equal((await prisma.medicamento.findUniqueOrThrow({ where: { id: medicamentoId } })).nombre, medicamento.name);
    assert.deepEqual((await request(path())).data, [medicamento]);
  });

  it('exige sesión y pertenecer a la red de la persona', async () => {
    assert.equal((await request(path(), 'GET', undefined, null)).status, 401);
    assert.equal((await request(path(), 'POST', medicamento, null)).status, 401);
    assert.equal((await request(path(), 'GET', undefined, ajeno.token)).status, 403);
    assert.equal((await request(`${path()}/${medicamentoId}`, 'DELETE', undefined, ajeno.token)).status, 403);
    assert.equal((await request(`/familiares/${personaId}`, 'DELETE', undefined, ajeno.token)).status, 403);
    assert.equal((await request(`/familiares/${personaId}`, 'DELETE', undefined, null)).status, 401);
  });

  it('separa familiares y rechaza modificar o eliminar un medicamento ajeno', async () => {
    assert.deepEqual((await request(path(otraPersonaId))).data, []);
    assert.equal((await request(`${path(otraPersonaId)}/${medicamentoId}`, 'DELETE')).status, 404);
    assert.equal((await request(`${path(otraPersonaId)}/${medicamentoId}`, 'PUT', {
      ...medicamento, recipientID: otraPersonaId,
    })).status, 404);
    assert.equal((await request(path())).data.length, 1);
  });

  it('valida campos, fechas, UUID, familiar y duplicados', async () => {
    for (const changes of [
      { name: ' ' }, { dose: '' }, { dose: '0' }, { dose: '-1' }, { dose: '1.234' },
      { dose: '100000000.00' }, { dose: 1.5 }, { stock: '-1' }, { stock: '1.001' },
      { stock: '100000000' }, { frequency: 'x'.repeat(61) }, { unit: 'x'.repeat(11) },
      { presentation: 'x'.repeat(61) }, { indication: '😀'.repeat(17000) },
      { refillThresholdDays: -1 }, { refillThresholdDays: 32768 }, { refillThresholdDays: 1.5 },
      { name: 'x'.repeat(121) }, { status: 'Activo' }, { route: 'Oral' },
      { startDate: 'no-es-fecha' }, { startDate: '2026-02-30' },
      { startDate: '2026-01-10T12:00:00Z' }, { endDate: '2026-01-09' },
      { recipientID: otraPersonaId }, { id: 'invalido' },
    ]) {
      assert.equal((await request(path(), 'POST', { ...medicamento, ...changes })).status, 400);
    }
    assert.equal((await request(path(), 'POST', medicamento)).status, 409);
    assert.equal((await request(path(randomUUID()))).status, 403);
    assert.equal((await request('/familiares/no-uuid/medicamentos')).status, 400);
    assert.equal((await request(`${path()}/no-uuid`, 'DELETE')).status, 400);
  });

  it('edita una dosis decimal y permite finalizar el tratamiento el mismo día', async () => {
    const edited = { ...medicamento, dose: '99999999.99', stock: '0.00', endDate: '2026-01-10', refillThresholdDays: 32767 };
    assert.deepEqual(await request(`${path()}/${medicamentoId}`, 'PUT', edited), { status: 200, data: edited });
    assert.equal((await request(`${path()}/${medicamentoId}`, 'PUT', { ...edited, id: randomUUID() })).status, 400);
  });

  it('acepta campos opcionales nulos, genera UUID y aplica el umbral por defecto', async () => {
    const minimal = { name: 'Solo obligatorios', dose: '1', startDate: '2024-02-29' };
    const result = await request(path(), 'POST', minimal);
    assert.equal(result.status, 201);
    assert.match(result.data.id, /^[0-9a-f-]{36}$/i);
    assert.deepEqual(result.data, {
      id: result.data.id, recipientID: personaId, ...minimal, dose: '1.00',
      presentation: null, unit: null, frequency: null, indication: null,
      endDate: null, stock: null, refillThresholdDays: 5,
      scheduleTime: null, scheduleTimes: [], timeZone: null,
    });
    const nullable = { ...result.data, name: 'Opcionales nulos' };
    assert.equal((await request(`${path()}/${result.data.id}`, 'PUT', nullable)).status, 200);
    assert.equal((await request(`${path()}/${result.data.id}`, 'DELETE')).status, 204);
  });

  it('el SQL real aplica sus CHECK y genera UUID incluso fuera de la API', async () => {
    const id = randomUUID();
    const data = { id, personaId, nombre: 'Prueba de CHECK', dosis: '1.00', inicio: new Date('2026-01-10') };
    await assert.rejects(prisma.medicamento.create({ data: { ...data, dosis: '0' } }));
    await assert.rejects(prisma.medicamento.create({ data: { ...data, fin: new Date('2026-01-09') } }));
    await prisma.$executeRaw`INSERT INTO medicamento (persona_id, nombre, dosis, inicio)
      VALUES (${personaId}, ${'UUID de base'}, ${'0.25'}, ${'2026-01-10'})`;
    const created = await prisma.medicamento.findFirstOrThrow({ where: { personaId, nombre: 'UUID de base' } });
    assert.match(created.id, /^[0-9a-f-]{36}$/i);
    assert.equal(created.umbralResurtidoDias, 5);
    await prisma.medicamento.delete({ where: { id: created.id } });
  });

  it('guarda varios horarios en recordatorio sin mezclarlos con los avisos personales', async () => {
    const recordatorios = await prisma.recordatorio.findMany({ where: { medicamentoId } });
    assert.equal(recordatorios.length, 1);
    assert.equal(recordatorios[0].tipo, 'medicamento');
    assert.equal(recordatorios[0].personaId, personaId);
    const avisos = await fetch(baseURL + '/recordatorios', { headers: { Authorization: `Bearer ${usuario.token}` } });
    assert.equal(avisos.status, 200);
    assert.deepEqual(await avisos.json(), []);

    const anterior = { ...medicamento, scheduleTimes: undefined, timeZone: undefined, scheduleTime: '09:15' };
    const soloUno = await request(`${path()}/${medicamentoId}`, 'PUT', anterior);
    assert.equal(soloUno.status, 200);
    assert.deepEqual(soloUno.data.scheduleTimes, ['09:15']);
    assert.equal(soloUno.data.timeZone, 'America/Monterrey');

    const desordenados = await request(`${path()}/${medicamentoId}`, 'PUT', {
      ...medicamento, scheduleTimes: ['21:00', '07:30', '21:00'], timeZone: 'America/Tijuana',
    });
    assert.deepEqual(desordenados.data.scheduleTimes, ['07:30', '21:00']);
    assert.equal(desordenados.data.scheduleTime, '07:30');
    assert.equal(desordenados.data.timeZone, 'America/Tijuana');

    const sinHorario = await request(`${path()}/${medicamentoId}`, 'PUT', { ...medicamento, scheduleTime: null, scheduleTimes: [] });
    assert.deepEqual([sinHorario.data.scheduleTime, sinHorario.data.scheduleTimes, sinHorario.data.timeZone], [null, [], null]);
    assert.equal(await prisma.recordatorio.count({ where: { medicamentoId } }), 0);

    for (const cambios of [
      { scheduleTimes: ['8:00'] }, { scheduleTimes: ['24:00'] }, { timeZone: 'Marte/Olympus' },
      { scheduleTimes: Array.from({ length: 13 }, (_, i) => `${String(i).padStart(2, '0')}:00`) },
    ]) {
      assert.equal((await request(`${path()}/${medicamentoId}`, 'PUT', { ...medicamento, ...cambios })).status, 400);
    }
    assert.deepEqual((await request(`${path()}/${medicamentoId}`, 'PUT', medicamento)).data, medicamento);
  });

  it('elimina de MySQL y devuelve 404 si se repite', async () => {
    assert.equal((await request(`${path()}/${medicamentoId}`, 'DELETE')).status, 204);
    assert.deepEqual((await request(path())).data, []);
    assert.equal(await prisma.medicamento.findUnique({ where: { id: medicamentoId } }), null);
    assert.equal(await prisma.recordatorio.count({ where: { medicamentoId } }), 0);
    assert.equal((await request(`${path()}/${medicamentoId}`, 'DELETE')).status, 404);
  });

  it('eliminar al familiar elimina sus medicamentos por cascada', async () => {
    assert.equal((await request(path(), 'POST', medicamento)).status, 201);
    assert.equal((await request(`/familiares/${personaId}`, 'DELETE')).status, 204);
    assert.equal(await prisma.medicamento.count({ where: { personaId } }), 0);
    assert.equal((await request(path())).status, 403);
    assert.equal((await request(path(), 'POST', medicamento)).status, 403);
  });
});
