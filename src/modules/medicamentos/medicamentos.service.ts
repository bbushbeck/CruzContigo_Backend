import { Prisma, type Medicamento, type Recordatorio } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { requerirAcceso } from '../../common/utils/permisos';
import { ZONA_PREDETERMINADA, leerRegla, normalizarHorarios, reglaMedicamento, type Programacion } from '../../common/utils/horarios';
import type { MedicamentoDto } from './medicamentos.schema';

export const conHorario = {
  recordatorios: { where: { tipo: 'medicamento' }, orderBy: { id: 'asc' }, take: 1 },
} satisfies Prisma.MedicamentoInclude;

export type MedicamentoConHorario = Medicamento & { recordatorios: Recordatorio[] };

export function programacionDe(medicamento: MedicamentoConHorario): (Programacion & { margenMin: number }) | null {
  const recordatorio = medicamento.recordatorios[0];
  if (!recordatorio || !recordatorio.activo) return null;
  const programacion = leerRegla(recordatorio.reglaRecurrencia);
  return programacion ? { ...programacion, margenMin: recordatorio.margenOmisionMin } : null;
}

function aRespuesta(medicamento: MedicamentoConHorario) {
  const programacion = programacionDe(medicamento);
  return {
    id: medicamento.id,
    recipientID: medicamento.personaId,
    name: medicamento.nombre,
    presentation: medicamento.presentacion,
    dose: medicamento.dosis.toFixed(2),
    unit: medicamento.unidad,
    frequency: medicamento.frecuencia,
    scheduleTime: programacion?.horarios[0] ?? null,
    scheduleTimes: programacion?.horarios ?? [],
    timeZone: programacion?.zona ?? null,
    startDate: medicamento.inicio.toISOString().slice(0, 10),
    endDate: medicamento.fin ? medicamento.fin.toISOString().slice(0, 10) : null,
    indication: medicamento.indicacion,
    stock: medicamento.existencias?.toFixed(2) ?? null,
    refillThresholdDays: medicamento.umbralResurtidoDias,
  };
}

function datosParaDB(personaId: string, datos: MedicamentoDto) {
  if (datos.recipientID && datos.recipientID.toLowerCase() !== personaId.toLowerCase()) {
    throw new HttpError(400, 'El familiar del medicamento no coincide con la ruta');
  }
  return {
    nombre: datos.name,
    presentacion: datos.presentation ?? null,
    dosis: datos.dose,
    unidad: datos.unit ?? null,
    frecuencia: datos.frequency ?? null,
    inicio: datos.startDate,
    fin: datos.endDate ?? null,
    indicacion: datos.indication ?? null,
    existencias: datos.stock ?? null,
    umbralResurtidoDias: datos.refillThresholdDays,
  };
}

async function guardarHorario(tx: Prisma.TransactionClient, personaId: string, medicamentoId: string, datos: MedicamentoDto) {
  const horarios = normalizarHorarios(datos.scheduleTimes ?? (datos.scheduleTime ? [datos.scheduleTime] : []));
  await tx.recordatorio.deleteMany({ where: { medicamentoId, tipo: 'medicamento' } });
  if (!horarios.length) return;
  await tx.recordatorio.create({
    data: {
      id: randomUUID(),
      personaId,
      medicamentoId,
      tipo: 'medicamento',
      titulo: datos.name,
      reglaRecurrencia: reglaMedicamento({ horarios, zona: datos.timeZone ?? ZONA_PREDETERMINADA }),
      activo: true,
    },
  });
}

export async function listar(personaId: string, usuarioId: string) {
  await requerirAcceso(personaId, usuarioId, { ficha: true });
  const medicamentos = await prisma.medicamento.findMany({
    where: { personaId },
    include: conHorario,
    orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
  });
  return medicamentos.map(aRespuesta);
}

export async function crear(personaId: string, usuarioId: string, datos: MedicamentoDto) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  const contenido = datosParaDB(personaId, datos);
  const id = datos.id ?? randomUUID();
  try {
    return aRespuesta(await prisma.$transaction(async (tx) => {
      await tx.medicamento.create({ data: { ...contenido, personaId, id } });
      await guardarHorario(tx, personaId, id, datos);
      return tx.medicamento.findUniqueOrThrow({ where: { id }, include: conHorario });
    }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new HttpError(409, 'Ya existe un medicamento con ese identificador');
    }
    throw error;
  }
}

export async function actualizar(personaId: string, usuarioId: string, id: string, datos: MedicamentoDto) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  if (datos.id && datos.id.toLowerCase() !== id.toLowerCase()) {
    throw new HttpError(400, 'El identificador del medicamento no coincide con la ruta');
  }
  const contenido = datosParaDB(personaId, datos);
  try {
    return aRespuesta(await prisma.$transaction(async (tx) => {
      await tx.medicamento.update({ where: { id, personaId }, data: contenido });
      await guardarHorario(tx, personaId, id, datos);
      return tx.medicamento.findUniqueOrThrow({ where: { id }, include: conHorario });
    }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw new HttpError(404, 'Medicamento no encontrado para este familiar');
    }
    throw error;
  }
}

export async function eliminar(personaId: string, usuarioId: string, id: string) {
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  const resultado = await prisma.medicamento.deleteMany({ where: { id, personaId } });
  if (!resultado.count) throw new HttpError(404, 'Medicamento no encontrado para este familiar');
}
