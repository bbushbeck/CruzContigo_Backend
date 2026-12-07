import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { crearUsuario, entorno } from './apoyo';

describe('RNF-09: confiabilidad de solicitudes de ayuda', () => {
  const titular = crearUsuario('Titular');
  const cuidador = crearUsuario('Cuidador');
  const ajeno = crearUsuario('Ajeno');
  const personaId = randomUUID();
  const base = `/familiares/${personaId}/alertas`;
  let ctx: Awaited<ReturnType<typeof entorno>>;

  before(async () => {
    ctx = await entorno([titular, cuidador, ajeno]);
    assert.equal((await ctx.request('/familiares', 'POST', {
      id: personaId, nombre: 'Persona', apellidos: 'Prueba', fechaNacimiento: '1945-01-01T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, titular)).status, 201);
    await ctx.prisma.miembroRed.create({ data: { personaId, usuarioId: cuidador.id, rol: 'cocuidador', estado: 'activo' } });
  });
  after(async () => { if (ctx) await ctx.cerrar([personaId]); });

  it('registro no equivale a confirmación de recepción', async () => {
    const r = await ctx.request(base, 'POST', { id: randomUUID(), canal: 'red_cuidado' }, titular);
    assert.equal(r.status, 201);
    assert.equal(r.data.alerta.estadoReal, 'registrada');
    assert.equal(r.data.alerta.atendidaPor, null);
    assert.equal(r.data.alerta.atendidaEn, null);
    assert.equal(r.data.destinatariosDisponibles, 1);
  });

  it('reintentos con el mismo UUID no duplican, incluso concurrentes', async () => {
    const id = randomUUID();
    const body = { id, canal: 'red_cuidado' };
    const resultados = await Promise.all([ctx.request(base, 'POST', body, titular), ctx.request(base, 'POST', body, titular)]);
    for (const r of resultados) { assert.equal(r.status, 201); assert.equal(r.data.alerta.id, id); }
    assert.equal(await ctx.prisma.alertaEmergencia.count({ where: { id } }), 1);
    assert.equal((await ctx.request(base, 'POST', { id, canal: 'emergencias' }, titular)).status, 409);
    assert.equal((await ctx.request(base, 'POST', body, cuidador)).status, 409);
  });

  it('solo una confirmación ajena al autor cambia el estado; reintentar conserva fecha', async () => {
    const id = randomUUID();
    assert.equal((await ctx.request(base, 'POST', { id, canal: 'red_cuidado' }, titular)).status, 201);
    const ruta = `${base}/${id}/atender`;
    assert.equal((await ctx.request(ruta, 'PUT', undefined, titular)).status, 403);
    assert.equal((await ctx.request(ruta, 'PUT', undefined, ajeno)).status, 403);
    const primero = await ctx.request(ruta, 'PUT', undefined, cuidador);
    assert.equal(primero.status, 200);
    assert.equal(primero.data.estadoReal, 'confirmada');
    const segundo = await ctx.request(ruta, 'PUT', undefined, cuidador);
    assert.equal(segundo.status, 200);
    assert.equal(segundo.data.atendidaEn, primero.data.atendidaEn);
    const lista = await ctx.request(base, 'GET', undefined, titular);
    assert.equal(lista.data.find((a: { id: string }) => a.id === id).estadoReal, 'confirmada');
  });
});
