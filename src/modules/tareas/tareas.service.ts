import type { EstadoTarea, TareaCuidado } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { miembroVigente, requerirAcceso, rolesEdicion } from '../../common/utils/permisos';
import { telefonoEnmascarado, usuariosPorId } from '../accesos/accesos.service';
import type { TareaDto } from './tareas.schema';

type Usuario = { nombre: string; telefono: string };

function nombreDe(usuario: Usuario | undefined) {
  return usuario?.nombre || telefonoEnmascarado(usuario?.telefono) || 'Integrante de la red';
}

function aRespuesta(tarea: TareaCuidado, usuarios: Map<string, Usuario>, usuarioId: string) {
  return {
    id: tarea.id,
    familiarID: tarea.personaId,
    tipo: tarea.tipo,
    titulo: tarea.titulo,
    detalle: tarea.detalle,
    responsableID: tarea.responsableId,
    responsableNombre: tarea.responsableId ? nombreDe(usuarios.get(tarea.responsableId)) : null,
    inicio: isoSinMilisegundos(tarea.inicio),
    fin: tarea.fin ? isoSinMilisegundos(tarea.fin) : null,
    estado: tarea.estado,
    esMia: tarea.responsableId === usuarioId,
  };
}

async function responsables(personaId: string) {
  const miembros = await prisma.miembroRed.findMany({
    where: { personaId, ...miembroVigente(), rol: { notIn: ['profesional', 'solo_lectura'] } },
    select: { usuarioId: true, rol: true },
  });
  const usuarios = await usuariosPorId(miembros.map((m) => m.usuarioId));
  return miembros.map((m) => ({ id: m.usuarioId, nombre: nombreDe(usuarios.get(m.usuarioId)), rol: m.rol }));
}

async function validarResponsable(personaId: string, responsableId: string | null | undefined) {
  if (!responsableId) return;
  const lista = await responsables(personaId);
  if (!lista.some((r) => r.id === responsableId)) {
    throw new HttpError(400, 'El responsable debe formar parte de la red de cuidado');
  }
}

async function respuestas(tareas: TareaCuidado[], usuarioId: string) {
  const usuarios = await usuariosPorId(tareas.flatMap((t) => (t.responsableId ? [t.responsableId] : [])));
  return tareas.map((t) => aRespuesta(t, usuarios, usuarioId));
}

export async function listar(personaId: string, usuarioId: string) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const temporal = miembro.rol === 'temporal';
  const tareas = await prisma.tareaCuidado.findMany({
    where: { personaId, ...(temporal ? { responsableId: usuarioId } : {}) },
    orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
  });
  const puedeEditar = rolesEdicion.has(miembro.rol);
  return {
    puedeEditar,
    tareas: await respuestas(tareas, usuarioId),
    responsables: puedeEditar ? await responsables(personaId) : [],
  };
}

export async function crear(personaId: string, usuarioId: string, datos: TareaDto) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  await validarResponsable(personaId, datos.responsableID);
  const tarea = await prisma.tareaCuidado.create({
    data: {
      personaId,
      tipo: datos.tipo,
      titulo: datos.titulo,
      detalle: datos.detalle ?? null,
      responsableId: datos.responsableID ?? null,
      inicio: datos.inicio,
      fin: datos.fin ?? null,
      estado: datos.estado,
      creadoPor: usuarioId,
    },
  });
  return (await respuestas([tarea], usuarioId))[0];
}

export async function actualizar(personaId: string, usuarioId: string, tareaId: string, datos: TareaDto) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  await validarResponsable(personaId, datos.responsableID);
  const { count } = await prisma.tareaCuidado.updateMany({
    where: { id: tareaId, personaId },
    data: {
      tipo: datos.tipo,
      titulo: datos.titulo,
      detalle: datos.detalle ?? null,
      responsableId: datos.responsableID ?? null,
      inicio: datos.inicio,
      fin: datos.fin ?? null,
      estado: datos.estado,
      actualizadoPor: usuarioId,
      actualizadoEn: new Date(),
    },
  });
  if (!count) throw new HttpError(404, 'Tarea no encontrada para esta persona');
  const tarea = await prisma.tareaCuidado.findUniqueOrThrow({ where: { id: tareaId } });
  return (await respuestas([tarea], usuarioId))[0];
}

export async function cambiarEstado(personaId: string, usuarioId: string, tareaId: string, estado: EstadoTarea) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const tarea = await prisma.tareaCuidado.findFirst({ where: { id: tareaId, personaId } });
  if (!tarea) throw new HttpError(404, 'Tarea no encontrada para esta persona');
  if (!rolesEdicion.has(miembro.rol) && tarea.responsableId !== usuarioId) {
    throw new HttpError(403, 'Solo la persona responsable puede actualizar esta tarea');
  }
  const actualizada = await prisma.tareaCuidado.update({
    where: { id: tareaId },
    data: { estado, actualizadoPor: usuarioId, actualizadoEn: new Date() },
  });
  return (await respuestas([actualizada], usuarioId))[0];
}

export async function eliminar(personaId: string, usuarioId: string, tareaId: string) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  const { count } = await prisma.tareaCuidado.deleteMany({ where: { id: tareaId, personaId } });
  if (!count) throw new HttpError(404, 'Tarea no encontrada para esta persona');
}
