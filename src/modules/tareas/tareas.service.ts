import { randomUUID } from 'node:crypto';
import type { EstadoTareaCuidado, MiembroRed, TareaCuidado } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { miembroVigente, requerirAcceso, rolesEdicion } from '../../common/utils/permisos';
import { telefonoEnmascarado, usuariosPorId } from '../accesos/accesos.service';
import type { TareaDto } from './tareas.schema';

const rolesResponsables = ['titular', 'administrador', 'cocuidador', 'temporal'] as const;

async function responsablesDe(personaId: string) {
  const miembros = await prisma.miembroRed.findMany({
    where: { personaId, ...miembroVigente(), rol: { in: [...rolesResponsables] } },
    select: { id: true, usuarioId: true },
  });
  const usuarios = await usuariosPorId(miembros.map((m) => m.usuarioId));
  return miembros.map((m) => {
    const usuario = usuarios.get(m.usuarioId);
    return { id: m.id, nombre: usuario?.nombre || telefonoEnmascarado(usuario?.telefono) || 'Integrante de la red' };
  }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function aRespuesta(tarea: TareaCuidado, nombres: Map<string, string>, miembro: MiembroRed) {
  return {
    id: tarea.id,
    tipo: tarea.tipo,
    titulo: tarea.titulo,
    inicio: isoSinMilisegundos(tarea.inicio),
    fin: tarea.fin ? isoSinMilisegundos(tarea.fin) : null,
    estado: tarea.estado,
    responsableID: tarea.asignadoA,
    responsable: tarea.asignadoA ? nombres.get(tarea.asignadoA) ?? 'Integrante de la red' : null,
    esMia: tarea.asignadoA === miembro.id,
  };
}

async function validarResponsable(personaId: string, responsableID: string | null | undefined) {
  if (!responsableID) return null;
  const miembro = await prisma.miembroRed.findFirst({
    where: { id: responsableID, personaId, ...miembroVigente(), rol: { in: [...rolesResponsables] } },
    select: { id: true },
  });
  if (!miembro) throw new HttpError(400, 'Elige a alguien de la red con acceso vigente');
  return miembro.id;
}

async function respuestaDe(tareaId: string, personaId: string, miembro: MiembroRed) {
  const tarea = await prisma.tareaCuidado.findFirst({ where: { id: tareaId, personaId } });
  if (!tarea) throw new HttpError(404, 'Tarea no encontrada');
  const nombres = new Map((await responsablesDe(personaId)).map((r) => [r.id, r.nombre]));
  return aRespuesta(tarea, nombres, miembro);
}

export async function listar(usuarioId: string, personaId: string) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const puedeEditar = rolesEdicion.has(miembro.rol);
  const tareas = await prisma.tareaCuidado.findMany({
    where: { personaId, ...(miembro.rol === 'temporal' ? { asignadoA: miembro.id } : {}) },
    orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    take: 200,
  });
  const responsables = await responsablesDe(personaId);
  const nombres = new Map(responsables.map((r) => [r.id, r.nombre]));
  return {
    puedeEditar,
    tareas: tareas.map((t) => aRespuesta(t, nombres, miembro)),
    responsables: puedeEditar ? responsables : [],
  };
}

export async function crear(usuarioId: string, personaId: string, datos: TareaDto) {
  const miembro = await requerirAcceso(personaId, usuarioId, { edicion: true });
  const asignadoA = await validarResponsable(personaId, datos.responsableID);
  const id = randomUUID();
  await prisma.tareaCuidado.create({
    data: { id, personaId, asignadoA, titulo: datos.titulo, tipo: datos.tipo, inicio: datos.inicio, fin: datos.fin ?? null },
  });
  return respuestaDe(id, personaId, miembro);
}

export async function actualizar(usuarioId: string, personaId: string, tareaId: string, datos: TareaDto) {
  const miembro = await requerirAcceso(personaId, usuarioId, { edicion: true });
  const asignadoA = await validarResponsable(personaId, datos.responsableID);
  const { count } = await prisma.tareaCuidado.updateMany({
    where: { id: tareaId, personaId },
    data: { asignadoA, titulo: datos.titulo, tipo: datos.tipo, inicio: datos.inicio, fin: datos.fin ?? null },
  });
  if (!count) throw new HttpError(404, 'Tarea no encontrada');
  return respuestaDe(tareaId, personaId, miembro);
}

export async function cambiarEstado(usuarioId: string, personaId: string, tareaId: string, estado: EstadoTareaCuidado) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const tarea = await prisma.tareaCuidado.findFirst({ where: { id: tareaId, personaId } });
  if (!tarea || (miembro.rol === 'temporal' && tarea.asignadoA !== miembro.id)) throw new HttpError(404, 'Tarea no encontrada');
  if (!rolesEdicion.has(miembro.rol) && tarea.asignadoA !== miembro.id) {
    throw new HttpError(403, 'Solo la persona responsable puede cambiar el estado de esta tarea');
  }
  await prisma.tareaCuidado.update({ where: { id: tareaId }, data: { estado } });
  return respuestaDe(tareaId, personaId, miembro);
}

export async function eliminar(usuarioId: string, personaId: string, tareaId: string) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  const { count } = await prisma.tareaCuidado.deleteMany({ where: { id: tareaId, personaId } });
  if (!count) throw new HttpError(404, 'Tarea no encontrada');
}
