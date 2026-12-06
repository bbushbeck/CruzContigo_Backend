import { Prisma, type EstadoToma, type RegistroToma } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { requerirAcceso } from '../../common/utils/permisos';
import { ZONA_PREDETERMINADA, estadoDeToma, horaLocal, tomasDelDia } from '../../common/utils/horarios';
import { conHorario, programacionDe } from '../medicamentos/medicamentos.service';

type RegistroConAutor = RegistroToma & { registrador: { nombre: string } | null };

const conAutor = { registrador: { select: { nombre: true } } } satisfies Prisma.RegistroTomaInclude;

const titulos: Record<EstadoToma, string> = { tomada: 'tomada', omitida: 'omitida', pospuesta: 'pospuesta' };

function aRespuesta(registro: RegistroConAutor) {
  return {
    id: registro.id,
    medicamentoID: registro.medicamentoId,
    estado: registro.estado,
    programadaPara: isoSinMilisegundos(registro.programadaPara),
    registradaEn: isoSinMilisegundos(registro.registradaEn),
    autor: registro.registrador?.nombre || null,
  };
}

async function medicamentoDeFamiliar(personaId: string, medicamentoId: string) {
  const medicamento = await prisma.medicamento.findUnique({ where: { id: medicamentoId, personaId }, include: conHorario });
  if (!medicamento) throw new HttpError(404, 'Medicamento no encontrado para este familiar');
  return medicamento;
}

export async function historial(usuarioId: string, personaId: string, medicamentoId: string) {
  await requerirAcceso(personaId, usuarioId, { ficha: true });
  await medicamentoDeFamiliar(personaId, medicamentoId);
  const registros = await prisma.registroToma.findMany({
    where: { medicamentoId },
    include: conAutor,
    orderBy: [{ registradaEn: 'desc' }, { id: 'desc' }],
    take: 100,
  });
  return registros.map(aRespuesta);
}

export async function hoy(usuarioId: string, personaId: string, medicamentoId: string, ahora = new Date()) {
  await requerirAcceso(personaId, usuarioId, { ficha: true });
  const medicamento = await medicamentoDeFamiliar(personaId, medicamentoId);
  const programacion = programacionDe(medicamento);
  if (!programacion) return [];
  const tomas = tomasDelDia(
    programacion,
    medicamento.inicio.toISOString().slice(0, 10),
    medicamento.fin ? medicamento.fin.toISOString().slice(0, 10) : null,
    ahora,
  );
  if (!tomas.length) return [];
  const registros = await prisma.registroToma.findMany({
    where: { medicamentoId, programadaPara: { in: tomas.map((t) => t.programadaPara) } },
    include: conAutor,
  });
  const porInstante = new Map(registros.map((r) => [r.programadaPara.getTime(), r]));
  return tomas.map(({ hora, programadaPara }) => {
    const registro = porInstante.get(programadaPara.getTime());
    return {
      programadaPara: isoSinMilisegundos(programadaPara),
      hora,
      estado: estadoDeToma(programadaPara, registro?.estado, programacion.margenMin, ahora),
      autor: registro ? registro.registrador?.nombre || 'Alguien de la red' : null,
      registradaEn: registro ? isoSinMilisegundos(registro.registradaEn) : null,
    };
  });
}

export async function registrar(
  usuarioId: string,
  personaId: string,
  medicamentoId: string,
  estado: EstadoToma,
  programadaPara?: Date,
) {
  const miembro = await requerirAcceso(personaId, usuarioId, { ficha: true });
  if (miembro.rol === 'solo_lectura') throw new HttpError(403, 'Tu rol solo permite consultar las tomas');
  const medicamento = await medicamentoDeFamiliar(personaId, medicamentoId);
  const instante = programadaPara ?? new Date();
  try {
    const registro = await prisma.registroToma.create({
      data: { medicamentoId: medicamento.id, estado, programadaPara: instante, registradoPor: usuarioId },
      include: conAutor,
    });
    return aRespuesta(registro);
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
  }
  const existente = await prisma.registroToma.findFirst({ where: { medicamentoId: medicamento.id, programadaPara: instante }, include: conAutor });
  if (existente && existente.estado === 'pospuesta' && estado !== 'pospuesta') {
    const { count } = await prisma.registroToma.updateMany({
      where: { id: existente.id, estado: 'pospuesta' },
      data: { estado, registradoPor: usuarioId, registradaEn: new Date() },
    });
    if (count) {
      return aRespuesta(await prisma.registroToma.findUniqueOrThrow({ where: { id: existente.id }, include: conAutor }));
    }
  }
  const actual = await prisma.registroToma.findFirst({ where: { medicamentoId: medicamento.id, programadaPara: instante }, include: conAutor });
  if (!actual) throw new HttpError(409, 'Esa toma ya fue registrada por alguien de la red');
  const zona = programacionDe(medicamento)?.zona ?? ZONA_PREDETERMINADA;
  throw new HttpError(
    409,
    `Esa toma ya fue marcada como ${titulos[actual.estado]} por ${actual.registrador?.nombre || 'alguien de la red'} a las ${horaLocal(actual.registradaEn, zona)}`,
  );
}
