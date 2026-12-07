import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { crearUsuario, entorno } from './apoyo';

describe('Solicitudes de ayuda avisadas a la red', () => {
  const titular = crearUsuario('Rosa');
  const hija = crearUsuario('Hija');
  const temporal = crearUsuario('Enfermera');
  const ajeno = crearUsuario('Ajeno');
  const personaId = randomUUID();
  const base = `/familiares/${personaId}/alertas`;
  let ctx: Awaited<ReturnType<typeof entorno>>;

  before(async () => {
    ctx = await entorno([titular, hija, temporal, ajeno]);
    assert.equal((await ctx.request('/familiares', 'POST', {
      id: personaId, nombre: 'Rosa', apellidos: 'Prueba', fechaNacimiento: '1945-01-01T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, titular)).status, 201);
    await ctx.prisma.miembroRed.createMany({
      data: [
        { personaId, usuarioId: hija.id, rol: 'cocuidador', estado: 'activo' },
        { personaId, usuarioId: temporal.id, rol: 'temporal', estado: 'activo', venceEn: new Date(Date.now() + 86_400_000) },
      ],
    });
  });

  after(async () => {
    if (ctx) await ctx.cerrar([personaId]);
  });

  async function alertasEnAvisos(usuario: typeof titular) {
    const respuesta = await ctx.request('/avisos', 'GET', undefined, usuario);
    assert.equal(respuesta.status, 200);
    return (respuesta.data as { tipo: string; familiarID: string; mensaje: string; titulo: string }[])
      .filter((a) => a.tipo === 'alerta_ayuda' && a.familiarID === personaId);
  }

  it('solo la registra alguien de la red con sesión', async () => {
    assert.equal((await ctx.request(base, 'POST', { canal: 'emergencias' })).status, 401);
    assert.equal((await ctx.request(base, 'POST', { canal: 'emergencias' }, ajeno)).status, 403);
    assert.equal((await ctx.request(base, 'POST', { canal: 'bomberos' }, titular)).status, 400);
    assert.equal((await ctx.request(base, 'POST', { canal: 'emergencias', latitud: 1 }, titular)).status, 400);
  });

  it('avisa a los demás integrantes, incluido el acceso temporal', async () => {
    const creada = await ctx.request(base, 'POST', { canal: 'emergencias' }, titular);
    assert.equal(creada.status, 201);
    assert.equal(creada.data.notificados, 2);
    assert.equal(creada.data.alerta.canal, 'emergencias');
    assert.equal(creada.data.alerta.estado, 'enviada');
    assert.equal(creada.data.alerta.creadaPor, 'Rosa');
    assert.equal(creada.data.alerta.esTuya, true);
    const fila = await ctx.prisma.$queryRaw<{ canal: string }[]>`SELECT canal FROM alerta_emergencia WHERE id = ${creada.data.alerta.id}`;
    assert.equal(fila[0].canal, '911');

    assert.equal((await ctx.request(`/familiares/${personaId.toUpperCase()}/alertas`, 'POST', { canal: 'contacto_emergencia' }, titular)).status, 201);
    const deHija = await alertasEnAvisos(hija);
    assert.equal(deHija.length, 2);
    assert.ok(deHija.some((a) => a.mensaje === 'Rosa registró una solicitud de ayuda a emergencias.'));
    assert.ok(deHija.every((a) => a.titulo === 'Solicitud de ayuda: Rosa Prueba'));
    assert.equal((await alertasEnAvisos(temporal)).length, 2);
    assert.equal((await alertasEnAvisos(titular)).length, 0);
    assert.equal((await alertasEnAvisos(ajeno)).length, 0);
  });

  it('el historial muestra las alertas y se pueden marcar como atendidas una sola vez', async () => {
    const historial = await ctx.request(base, 'GET', undefined, hija);
    assert.equal(historial.status, 200);
    assert.equal(historial.data.length, 2);
    assert.equal(historial.data[0].esTuya, false);
    assert.equal((await ctx.request(base, 'GET', undefined, ajeno)).status, 403);
    assert.equal((await ctx.request(base, 'GET')).status, 401);
    const [alerta] = historial.data as { id: string }[];
    assert.equal((await ctx.request(`${base}/${randomUUID()}/atender`, 'PUT', undefined, hija)).status, 404);
    assert.equal((await ctx.request(`${base}/${alerta.id}/atender`, 'PUT', undefined, ajeno)).status, 403);
    const atendida = await ctx.request(`${base}/${alerta.id.toUpperCase()}/atender`, 'PUT', undefined, hija);
    assert.equal(atendida.status, 200);
    assert.equal(atendida.data.estado, 'atendida');
    assert.equal(atendida.data.atendidaPor, 'Hija');
    assert.ok(atendida.data.atendidaEn);
    assert.equal((await ctx.request(`${base}/${alerta.id}/atender`, 'PUT', undefined, temporal)).status, 409);
    assert.equal((await alertasEnAvisos(hija)).length, 1);
  });

  it('las alertas de hace más de un día ya no aparecen como aviso', async () => {
    await ctx.prisma.alertaEmergencia.updateMany({ where: { personaId }, data: { creadaEn: new Date(Date.now() - 25 * 3600_000) } });
    assert.equal((await alertasEnAvisos(hija)).length, 0);
  });
});
