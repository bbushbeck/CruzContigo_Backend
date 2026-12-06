import { Prisma, type EstadoToma, type Medicamento, type RegistroToma } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { requerirAcceso } from '../../common/utils/permisos';
import {
  ZONA_PREDETERMINADA, estadoDeToma, finDelDiaLocal, horaLocal, horariosDesdeTexto, inicioDelDiaLocal,
  tomasProgramadas, type Programacion,
} from '../../common/utils/horarios';

type RegistroConAutor = RegistroToma & { registrador: { nombre: string } | null };

const conAutor = { registrador: { select: { nombre: true } } } satisfies Prisma.RegistroTomaInclude;
const HORA_MS = 60 * 60 * 1000;

function aRespuesta(registro: RegistroConAutor) {
  return {
    id: registro.id,
    medicamentoID: registro.medicamentoId,
    estado: registro.estado,
    // Sin milisegundos: el cliente iOS decodifica ISO 8601 básico.
    programadaPara: isoSinMilisegundos(registro.programadaPara),
    registradaEn: isoSinMilisegundos(registro.registradaEn),
    autor: registro.registrador?.nombre || null,
  };
}

export function programacionDe(medicamento: Medicamento): Programacion {
  return {
    horarios: horariosDesdeTexto(medicamento.horario),
    zona: medicamento.zonaHoraria ?? ZONA_PREDETERMINADA,
    inicio: medicamento.inicio.toISOString().slice(0, 10),
    fin: medicamento.fin ? medicamento.fin.toISOString().slice(0, 10) : null,
  };
}

async function medicamentoDeFamiliar(personaId: string, medicamentoId: string) {
  const medicamento = await prisma.medicamento.findUnique({ where: { id: medicamentoId, personaId } });
  if (!medicamento) throw new HttpError(404, 'Medicamento no encontrado para este familiar');
  return medicamento;
}

async function registrosEn(medicamentoId: string, instantes: Date[]) {
  if (!instantes.length) return new Map<number, RegistroConAutor>();
  const registros = await prisma.registroToma.findMany({
    where: { medicamentoId, programadaPara: { in: instantes } },
    include: conAutor,
  });
  return new Map(registros.map((r) => [r.programadaPara.getTime(), r]));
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

export async function agenda(usuarioId: string, personaId: string, medicamentoId: string, ahora = new Date()) {
  await requerirAcceso(personaId, usuarioId, { ficha: true });
  const medicamento = await medicamentoDeFamiliar(personaId, medicamentoId);
  const programacion = programacionDe(medicamento);
  const instantes = tomasProgramadas(
    programacion,
    inicioDelDiaLocal(ahora, programacion.zona),
    finDelDiaLocal(ahora, programacion.zona),
  );
  const registros = await registrosEn(medicamentoId, instantes);
  return instantes.map((instante) => {
    const registro = registros.get(instante.getTime());
    return {
      programadaPara: isoSinMilisegundos(instante),
      hora: horaLocal(instante, programacion.zona),
      estado: estadoDeToma(instante, registro, medicamento.margenOmisionMin, ahora),
      autor: registro ? registro.registrador?.nombre || null : null,
      registradaEn: registro ? isoSinMilisegundos(registro.registradaEn) : null,
    };
  });
}

async function tomaMasCercana(medicamento: Medicamento, ahora: Date) {
  const instantes = tomasProgramadas(
    programacionDe(medicamento),
    new Date(ahora.getTime() - 12 * HORA_MS),
    new Date(ahora.getTime() + 12 * HORA_MS),
  );
  if (!instantes.length) return ahora;
  const registros = await registrosEn(medicamento.id, instantes);
  const libres = instantes.filter((i) => {
    const registro = registros.get(i.getTime());
    return !registro || registro.estado === 'pospuesta';
  });
  if (!libres.length) throw new HttpError(409, 'Las tomas de este horario ya fueron registradas por la red');
  return libres.reduce((mejor, i) =>
    Math.abs(i.getTime() - ahora.getTime()) < Math.abs(mejor.getTime() - ahora.getTime()) ? i : mejor);
}

async function descontarExistencias(tx: Prisma.TransactionClient, medicamentoId: string) {
  await tx.medicamento.updateMany({
    where: { id: medicamentoId, existencias: { gte: 1 } },
    data: { existencias: { decrement: 1 } },
  });
  await tx.medicamento.updateMany({
    where: { id: medicamentoId, existencias: { gt: 0, lt: 1 } },
    data: { existencias: 0 },
  });
}

function yaRegistrada(registro: RegistroConAutor, zona: string) {
  const quien = registro.registrador?.nombre || 'alguien de la red';
  const estado = registro.estado === 'tomada' ? 'tomada' : registro.estado === 'omitida' ? 'omitida' : 'pospuesta';
  return new HttpError(409, `Esa toma ya fue marcada como ${estado} por ${quien} a las ${horaLocal(registro.registradaEn, zona)}`);
}

export async function registrar(
  usuarioId: string,
  personaId: string,
  medicamentoId: string,
  estado: EstadoToma,
  programadaPara?: Date,
) {
  const miembro = await requerirAcceso(personaId, usuarioId, { ficha: true });
  if (miembro.rol === 'solo_lectura') throw new HttpError(403, 'Tu rol no permite registrar tomas');
  const medicamento = await medicamentoDeFamiliar(personaId, medicamentoId);
  const zona = medicamento.zonaHoraria ?? ZONA_PREDETERMINADA;
  const instante = programadaPara ?? await tomaMasCercana(medicamento, new Date());

  try {
    const registro = await prisma.$transaction(async (tx) => {
      const creado = await tx.registroToma.create({
        data: { medicamentoId, estado, programadaPara: instante, registradoPor: usuarioId },
        include: conAutor,
      });
      if (estado === 'tomada') await descontarExistencias(tx, medicamentoId);
      return creado;
    });
    return aRespuesta(registro);
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
  }

  const existente = await prisma.registroToma.findFirst({
    where: { medicamentoId, programadaPara: instante },
    include: conAutor,
  });
  if (!existente) throw new HttpError(409, 'Esa toma ya fue registrada por alguien de la red');
  if (existente.estado !== 'pospuesta' || estado === 'pospuesta') throw yaRegistrada(existente, zona);

  const { count, actual } = await prisma.$transaction(async (tx) => {
    const cambio = await tx.registroToma.updateMany({
      where: { id: existente.id, estado: 'pospuesta' },
      data: { estado, registradaEn: new Date(), registradoPor: usuarioId },
    });
    if (cambio.count && estado === 'tomada') await descontarExistencias(tx, medicamentoId);
    const registro = await tx.registroToma.findUniqueOrThrow({ where: { id: existente.id }, include: conAutor });
    return { count: cambio.count, actual: registro };
  });
  if (!count) throw yaRegistrada(actual, zona);
  return aRespuesta(actual);
}
