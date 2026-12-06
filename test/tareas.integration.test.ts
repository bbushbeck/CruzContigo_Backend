import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { crearUsuario, entorno } from './apoyo';

describe('Tareas y turnos de la red, con acceso temporal acotado', () => {
  const admin = crearUsuario('Admin');
  const hija = crearUsuario('Hija');
  const lector = crearUsuario('Lector');
  const enfermera = crearUsuario('Enfermera');
  const vencida = crearUsuario('Vencida');
  const ajeno = crearUsuario('Ajeno');
  const personaId = randomUUID();
  const base = `/familiares/${personaId}/tareas`;
  const miembros: Record<string, string> = {};
  let ctx: Awaited<ReturnType<typeof entorno>>;

  before(async () => {
    ctx = await entorno([admin, hija, lector, enfermera, vencida, ajeno]);
    assert.equal((await ctx.request('/familiares', 'POST', {
      id: personaId, nombre: 'Rosa', apellidos: 'Prueba', fechaNacimiento: '1945-01-01T12:00:00Z',
      parentesco: 'madre', tipoCuidado: 'adultoMayor',
    }, admin)).status, 201);
    for (const [usuario, rol, venceEn] of [
      [hija, 'cocuidador', null], [lector, 'solo_lectura', null],
      [enfermera, 'temporal', new Date(Date.now() + 86_400_000)], [vencida, 'temporal', new Date(Date.now() - 60_000)],
    ] as const) {
      const miembro = await ctx.prisma.miembroRed.create({ data: { personaId, usuarioId: usuario.id, rol, estado: 'activo', venceEn } });
      miembros[usuario.nombre] = miembro.id;
    }
  });

  after(async () => {
    if (ctx) await ctx.cerrar([personaId]);
  });

  const tarea = (cambios: Record<string, unknown> = {}) => ({
    tipo: 'aseo', titulo: 'Baño de la mañana', inicio: '2026-12-07T15:00:00Z', fin: '2026-12-07T16:00:00Z', ...cambios,
  });

  it('crea tareas con responsable y valida los datos', async () => {
    const creada = await ctx.request(`/familiares/${personaId.toUpperCase()}/tareas`, 'POST', tarea({ responsableID: miembros.Enfermera.toUpperCase() }), admin);
    assert.equal(creada.status, 201);
    assert.deepEqual(
      { ...creada.data, id: undefined },
      { id: undefined, tipo: 'aseo', titulo: 'Baño de la mañana', inicio: '2026-12-07T15:00:00Z', fin: '2026-12-07T16:00:00Z', estado: 'pendiente', responsableID: miembros.Enfermera, responsable: 'Enfermera', esMia: false },
    );
    assert.equal((await ctx.request(base, 'POST', tarea({ tipo: 'comida', titulo: 'Comida', responsableID: null, fin: null }), hija)).status, 201);
    assert.equal((await ctx.request(base, 'POST', tarea({ tipo: 'traslado', titulo: 'Turno de noche', responsableID: miembros.Hija }), admin)).status, 201);
    for (const cambios of [
      { titulo: ' ' }, { tipo: 'turno' }, { inicio: 'mañana' }, { fin: '2026-12-07T14:00:00Z' },
      { responsableID: miembros.Lector }, { responsableID: miembros.Vencida }, { responsableID: randomUUID() }, { otro: 1 },
    ]) {
      const respuesta = await ctx.request(base, 'POST', tarea(cambios), admin);
      assert.equal(respuesta.status, 400, JSON.stringify(cambios));
    }
    assert.equal((await ctx.request(base, 'POST', tarea(), lector)).status, 403);
    assert.equal((await ctx.request(base, 'POST', tarea(), enfermera)).status, 403);
    assert.equal((await ctx.request(base, 'POST', tarea(), ajeno)).status, 403);
    assert.equal((await ctx.request(base, 'POST', tarea())).status, 401);
  });

  it('la red ve todas las tareas y el acceso temporal solo las suyas', async () => {
    const red = await ctx.request(base, 'GET', undefined, hija);
    assert.equal(red.status, 200);
    assert.equal(red.data.puedeEditar, true);
    assert.equal(red.data.tareas.length, 3);
    assert.deepEqual(red.data.responsables.map((r: { nombre: string }) => r.nombre), ['Admin', 'Enfermera', 'Hija']);
    const lectura = await ctx.request(base, 'GET', undefined, lector);
    assert.equal(lectura.data.puedeEditar, false);
    assert.equal(lectura.data.tareas.length, 3);
    assert.deepEqual(lectura.data.responsables, []);
    const temporal = await ctx.request(base, 'GET', undefined, enfermera);
    assert.equal(temporal.status, 200);
    assert.deepEqual(temporal.data.tareas.map((t: { titulo: string; esMia: boolean }) => [t.titulo, t.esMia]), [['Baño de la mañana', true]]);
    assert.equal((await ctx.request(base, 'GET', undefined, vencida)).status, 403);
    assert.equal((await ctx.request(base, 'GET', undefined, ajeno)).status, 403);
  });

  it('la persona responsable avanza su tarea; nadie más sin permiso de edición', async () => {
    const lista = (await ctx.request(base, 'GET', undefined, admin)).data.tareas as { id: string; titulo: string }[];
    const bano = lista.find((t) => t.titulo === 'Baño de la mañana')!;
    const noche = lista.find((t) => t.titulo === 'Turno de noche')!;
    const enCurso = await ctx.request(`${base}/${bano.id}/estado`, 'PUT', { estado: 'en_curso' }, enfermera);
    assert.equal(enCurso.status, 200);
    assert.equal(enCurso.data.estado, 'en_curso');
    assert.equal(enCurso.data.esMia, true);
    assert.equal((await ctx.request(`${base}/${noche.id}/estado`, 'PUT', { estado: 'completada' }, enfermera)).status, 404);
    assert.equal((await ctx.request(`${base}/${bano.id}/estado`, 'PUT', { estado: 'completada' }, lector)).status, 403);
    assert.equal((await ctx.request(`${base}/${bano.id}/estado`, 'PUT', { estado: 'hecha' }, enfermera)).status, 400);
    assert.equal((await ctx.request(`${base}/${noche.id}/estado`, 'PUT', { estado: 'completada' }, admin)).data.estado, 'completada');
  });

  it('edita y elimina con permiso de edición', async () => {
    const lista = (await ctx.request(base, 'GET', undefined, admin)).data.tareas as { id: string; titulo: string }[];
    const comida = lista.find((t) => t.titulo === 'Comida')!;
    const editada = await ctx.request(`${base}/${comida.id}`, 'PUT', tarea({ tipo: 'comida', titulo: 'Comida y cena', responsableID: miembros.Hija }), hija);
    assert.equal(editada.status, 200);
    assert.equal(editada.data.titulo, 'Comida y cena');
    assert.equal(editada.data.esMia, true);
    assert.equal((await ctx.request(`${base}/${comida.id}`, 'PUT', tarea(), enfermera)).status, 403);
    assert.equal((await ctx.request(`${base}/${randomUUID()}`, 'PUT', tarea(), admin)).status, 404);
    assert.equal((await ctx.request(`${base}/${comida.id}`, 'DELETE', undefined, lector)).status, 403);
    assert.equal((await ctx.request(`${base}/${comida.id}`, 'DELETE', undefined, admin)).status, 204);
    assert.equal((await ctx.request(`${base}/${comida.id}`, 'DELETE', undefined, admin)).status, 404);
  });

  it('al revocar al responsable la tarea queda sin asignar', async () => {
    await ctx.prisma.miembroRed.delete({ where: { id: miembros.Enfermera } });
    const tareas = (await ctx.request(base, 'GET', undefined, admin)).data.tareas as { titulo: string; responsableID: string | null }[];
    assert.equal(tareas.find((t) => t.titulo === 'Baño de la mañana')?.responsableID, null);
  });
});
