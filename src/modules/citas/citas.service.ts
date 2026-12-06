import type { CitaMedica } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { requerirAcceso } from '../../common/utils/permisos';
import type { CitaDto } from './citas.schema';

function aRespuesta(cita: CitaMedica) {
  return {
    id: cita.id,
    familiarID: cita.personaId,
    especialista: cita.especialista,
    especialidad: cita.especialidad,
    lugar: cita.lugar,
    fechaHora: isoSinMilisegundos(cita.fechaHora),
    notas: cita.notasPosteriores,
  };
}

function datosParaDB(datos: CitaDto) {
  return {
    especialista: datos.especialista,
    especialidad: datos.especialidad ?? null,
    lugar: datos.lugar ?? null,
    fechaHora: datos.fechaHora,
    notasPosteriores: datos.notas ?? null,
  };
}

export async function listar(personaId: string, usuarioId: string) {
  await requerirAcceso(personaId, usuarioId, { ficha: true });
  const citas = await prisma.citaMedica.findMany({
    where: { personaId },
    orderBy: [{ fechaHora: 'asc' }, { id: 'asc' }],
  });
  return citas.map(aRespuesta);
}

export async function crear(usuarioId: string, personaId: string, datos: CitaDto) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  const cita = await prisma.citaMedica.create({
    data: { ...datosParaDB(datos), personaId, creadoPor: usuarioId },
  });
  return aRespuesta(cita);
}

export async function actualizar(usuarioId: string, personaId: string, citaId: string, datos: CitaDto) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  const resultado = await prisma.citaMedica.updateMany({
    where: { id: citaId, personaId },
    data: datosParaDB(datos),
  });
  if (!resultado.count) throw new HttpError(404, 'Cita no encontrada para este familiar');
  const cita = await prisma.citaMedica.findUniqueOrThrow({ where: { id: citaId } });
  return aRespuesta(cita);
}
