import { Prisma, type EstadoToma, type RegistroToma } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';

type RegistroConAutor = RegistroToma & { registrador: { nombre: string } | null };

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

async function medicamentoDeFamiliar(personaId: string, medicamentoId: string) {
  const medicamento = await prisma.medicamento.findUnique({ where: { id: medicamentoId, personaId } });
  if (!medicamento) throw new HttpError(404, 'Medicamento no encontrado para este familiar');
  return medicamento;
}

export async function historial(personaId: string, medicamentoId: string) {
  await medicamentoDeFamiliar(personaId, medicamentoId);
  const registros = await prisma.registroToma.findMany({
    where: { medicamentoId },
    include: { registrador: { select: { nombre: true } } },
    orderBy: [{ registradaEn: 'desc' }, { id: 'desc' }],
    take: 100,
  });
  return registros.map(aRespuesta);
}

export async function registrar(
  usuarioId: string,
  personaId: string,
  medicamentoId: string,
  estado: EstadoToma,
  programadaPara?: Date,
) {
  await medicamentoDeFamiliar(personaId, medicamentoId);
  try {
    const registro = await prisma.registroToma.create({
      data: {
        medicamentoId,
        estado,
        programadaPara: programadaPara ?? new Date(),
        registradoPor: usuarioId,
      },
      include: { registrador: { select: { nombre: true } } },
    });
    return aRespuesta(registro);
  } catch (error) {
    // La unicidad (medicamento, programadaPara) evita registrar dos veces la misma toma.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new HttpError(409, 'Esa toma ya fue registrada por alguien de la red');
    }
    throw error;
  }
}
