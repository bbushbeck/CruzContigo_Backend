import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { crearUsuario, entorno, zonaAlMediodia } from './apoyo';

describe('Tomas compartidas con la red y avisos de tomas sin registrar', () => {
  const admin = crearUsuario('Admin');
  const hijo = crearUsuario('Hijo');
  const lector = crearUsuario('Lector');
  const temporal = crearUsuario('Temporal');
  const ajeno = crearUsuario('Ajeno');
  const personaId = randomUUID();
  const medicamentoId = randomUUID();
  const zona = zonaAlMediodia();
  const base = `/familiares/${personaId}/medicamentos/${medicamentoId}/tomas`;
  let ctx: Awaited<ReturnType<typeof entorno>>;

  before(async () => {
    ctx = await entorno([admin, hijo, lector, temporal, ajeno]);
    assert.equal((await ctx.request('/familiares', 'POST', {
      id: personaId, nombre: 'Rosa', apellidos: 'Prueba', fechaNacimiento: '1945-01-01T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, admin)).status, 201);
    await ctx.prisma.miembroRed.createMany({
      data: [
        { personaId, usuarioId: hijo.id, rol: 'cocuidador', estado: 'activo' },
        { personaId, usuarioId: lector.id, rol: 'solo_lectura', estado: 'activo' },
        { personaId, usuarioId: temporal.id, rol: 'temporal', estado: 'activo', venceEn: new Date(Date.now() + 86_400_000) },
      ],
    });
    const ayer = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    assert.equal((await ctx.request(`/familiares/${personaId}/medicamentos`, 'POST', {
      id: medicamentoId, name: 'Metformina', dose: '1', startDate: ayer,
      scheduleTimes: ['09:00', '10:00', '23:00'], timeZone: zona,
    }, admin)).status, 201);
  });

  after(async () => {
    if (ctx) await ctx.cerrar([personaId]);
  });

  async function hoy() {
    const respuesta = await ctx.request(`${base}/hoy`, 'GET', undefined, hijo);
    assert.equal(respuesta.status, 200);
    return respuesta.data as { programadaPara: string; hora: string; estado: string; autor: string | null; registradaEn: string | null }[];
  }

  async function avisosDe(usuario: typeof admin) {
    const respuesta = await ctx.request('/avisos', 'GET', undefined, usuario);
    assert.equal(respuesta.status, 200);
    return (respuesta.data as { familiarID: string; tipo: string; mensaje: string }[]).filter((a) => a.familiarID === personaId);
  }

  it('muestra la agenda del día a toda la red', async () => {
    const agenda = await hoy();
    assert.deepEqual(agenda.map((t) => [t.hora, t.estado, t.autor]), [
      ['09:00', 'sin_registrar', null], ['10:00', 'sin_registrar', null], ['23:00', 'pendiente', null],
    ]);
    assert.equal((await ctx.request(`${base}/hoy`, 'GET', undefined, temporal)).status, 403);
    assert.equal((await ctx.request(`${base}/hoy`, 'GET', undefined, ajeno)).status, 403);
    assert.equal((await ctx.request(`${base}/hoy`)).status, 401);
  });

  it('avisa a la red cuando nadie registra una toma a tiempo', async () => {
    const avisos = await avisosDe(hijo);
    assert.equal(avisos.length, 2);
    assert.ok(avisos.every((a) => a.tipo === 'toma_sin_registrar'));
    assert.ok(avisos.some((a) => a.mensaje === 'Nadie registró Metformina de las 09:00.'));
    assert.equal((await avisosDe(admin)).length, 2);
    assert.equal((await avisosDe(lector)).length, 2);
    assert.equal((await avisosDe(temporal)).length, 0);
    assert.equal((await avisosDe(ajeno)).length, 0);
    assert.equal((await ctx.request('/avisos')).status, 401);
  });

  it('registra una toma una sola vez e informa quién la marcó', async () => {
    const [nueve] = await hoy();
    const tomada = await ctx.request(base, 'POST', { estado: 'tomada', programadaPara: nueve.programadaPara }, hijo);
    assert.equal(tomada.status, 201);
    assert.equal(tomada.data.autor, 'Hijo');
    const repetida = await ctx.request(base, 'POST', { estado: 'omitida', programadaPara: nueve.programadaPara }, admin);
    assert.equal(repetida.status, 409);
    assert.match(repetida.data.error, /^Esa toma ya fue marcada como tomada por Hijo a las \d{2}:\d{2}$/);
    assert.equal((await ctx.request(base, 'POST', { estado: 'tomada', programadaPara: nueve.programadaPara }, lector)).status, 403);
    assert.equal((await ctx.request(base, 'POST', { estado: 'tomada' }, temporal)).status, 403);
    assert.equal((await ctx.request(base, 'POST', { estado: 'tomada' }, ajeno)).status, 403);
    const agenda = await hoy();
    assert.equal(agenda[0].estado, 'tomada');
    assert.equal(agenda[0].autor, 'Hijo');
    assert.ok(agenda[0].registradaEn);
  });

  it('una toma pospuesta se completa después y deja de generar aviso', async () => {
    const diez = (await hoy())[1];
    assert.equal((await ctx.request(base, 'POST', { estado: 'pospuesta', programadaPara: diez.programadaPara }, admin)).status, 201);
    assert.equal((await hoy())[1].estado, 'sin_registrar');
    const completada = await ctx.request(base, 'POST', { estado: 'tomada', programadaPara: diez.programadaPara }, hijo);
    assert.equal(completada.status, 201);
    assert.equal(completada.data.estado, 'tomada');
    assert.equal(completada.data.autor, 'Hijo');
    assert.equal((await ctx.request(base, 'POST', { estado: 'pospuesta', programadaPara: diez.programadaPara }, admin)).status, 409);
    assert.deepEqual((await hoy()).map((t) => t.estado), ['tomada', 'tomada', 'pendiente']);
    assert.equal((await avisosDe(hijo)).length, 0);
    const historial = await ctx.request(base, 'GET', undefined, hijo);
    assert.equal(historial.status, 200);
    assert.equal(historial.data.length, 2);
  });

  it('acepta los identificadores en mayúsculas que envía iOS', async () => {
    const otro = randomUUID().toUpperCase();
    assert.equal((await ctx.request(`/familiares/${personaId.toUpperCase()}/medicamentos`, 'POST', {
      id: otro, recipientID: personaId.toUpperCase(), name: 'Losartán', dose: '50', startDate: '2026-01-01',
      scheduleTimes: ['09:30'], timeZone: zona,
    }, admin)).status, 201);
    assert.equal((await avisosDe(hijo)).length, 1);
    const ruta = `/familiares/${personaId.toUpperCase()}/medicamentos/${otro.toLowerCase()}/tomas`;
    const [toma] = (await ctx.request(`${ruta}/hoy`, 'GET', undefined, hijo)).data;
    assert.equal((await ctx.request(ruta, 'POST', { estado: 'omitida', programadaPara: toma.programadaPara }, hijo)).status, 201);
    assert.equal((await avisosDe(hijo)).length, 0);
    assert.equal((await ctx.request(`/familiares/${personaId}/medicamentos/${otro}`, 'DELETE', undefined, admin)).status, 204);
  });

  it('un medicamento sin horarios no genera agenda ni avisos', async () => {
    const otro = randomUUID();
    assert.equal((await ctx.request(`/familiares/${personaId}/medicamentos`, 'POST', {
      id: otro, name: 'Paracetamol', dose: '500', startDate: '2026-01-01',
    }, admin)).status, 201);
    const agenda = await ctx.request(`/familiares/${personaId}/medicamentos/${otro}/tomas/hoy`, 'GET', undefined, hijo);
    assert.deepEqual(agenda, { status: 200, data: [] });
    const libre = await ctx.request(`/familiares/${personaId}/medicamentos/${otro}/tomas`, 'POST', { estado: 'tomada' }, hijo);
    assert.equal(libre.status, 201);
    assert.equal((await avisosDe(hijo)).length, 0);
  });

  it('las consultas automáticas no cuentan como actividad de la sesión', async () => {
    const hash = (await ctx.prisma.sesionDispositivo.findFirstOrThrow({ where: { usuarioId: hijo.id } })).id;
    const hace = new Date(Date.now() - 5 * 60_000);
    await ctx.prisma.sesionDispositivo.update({ where: { id: hash }, data: { ultimoAcceso: hace } });
    assert.equal((await ctx.request('/avisos', 'GET', undefined, hijo, { 'X-Actividad': 'pasiva' })).status, 200);
    assert.equal((await ctx.prisma.sesionDispositivo.findUniqueOrThrow({ where: { id: hash } })).ultimoAcceso?.getTime(), hace.getTime());
    assert.equal((await ctx.request('/avisos', 'GET', undefined, hijo)).status, 200);
    assert.ok(((await ctx.prisma.sesionDispositivo.findUniqueOrThrow({ where: { id: hash } })).ultimoAcceso?.getTime() ?? 0) > hace.getTime());
  });
});
