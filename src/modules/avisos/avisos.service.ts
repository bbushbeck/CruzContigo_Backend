import { prisma } from '../../database/cliente';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { miembroVigente } from '../../common/utils/permisos';
import {
  ZONA_PREDETERMINADA, diasRestantes, estadoDeToma, fechaLocal, horaLocal, horariosDesdeTexto, requiereResurtido, tomasProgramadas,
} from '../../common/utils/horarios';
import { programacionDe } from '../tomas/tomas.service';

const DIA_MS = 24 * 60 * 60 * 1000;

export type Aviso = {
  id: string;
  tipo: string;
  familiarID: string;
  familiarNombre: string;
  medicamentoID: string | null;
  titulo: string;
  mensaje: string;
  fecha: string;
};

export async function personasConMedicamentos(usuarioId: string) {
  const miembros = await prisma.miembroRed.findMany({
    where: {
      usuarioId,
      ...miembroVigente(),
      rol: { not: 'profesional' },
      persona: { NOT: { nombre: { startsWith: '[eliminado]' } } },
    },
    select: { personaId: true, rol: true, permisoFicha: true },
  });
  return miembros.filter((m) => m.rol !== 'temporal' || m.permisoFicha).map((m) => m.personaId);
}

export async function tomasSinRegistrar(personaIds: string[], ahora: Date): Promise<Aviso[]> {
  if (!personaIds.length) return [];
  const desde = new Date(ahora.getTime() - DIA_MS);
  const medicamentos = await prisma.medicamento.findMany({
    where: { personaId: { in: personaIds }, horario: { not: null } },
    include: { persona: { select: { nombre: true } } },
  });
  if (!medicamentos.length) return [];
  const registros = await prisma.registroToma.findMany({
    where: {
      medicamentoId: { in: medicamentos.map((m) => m.id) },
      programadaPara: { gte: desde, lte: ahora },
    },
    select: { medicamentoId: true, programadaPara: true, estado: true, registradaEn: true },
  });
  const porToma = new Map(registros.map((r) => [`${r.medicamentoId}|${r.programadaPara.getTime()}`, r]));

  return medicamentos.flatMap((medicamento) => {
    const programacion = programacionDe(medicamento);
    return tomasProgramadas(programacion, desde, ahora).flatMap((instante) => {
      const registro = porToma.get(`${medicamento.id}|${instante.getTime()}`);
      if (estadoDeToma(instante, registro, medicamento.margenOmisionMin, ahora) !== 'sin_registrar') return [];
      const fecha = isoSinMilisegundos(instante);
      return [{
        id: `toma-${medicamento.id}-${fecha}`,
        tipo: 'toma_sin_registrar',
        familiarID: medicamento.personaId,
        familiarNombre: medicamento.persona.nombre,
        medicamentoID: medicamento.id,
        titulo: 'Toma sin registrar',
        mensaje: `Nadie ha registrado la toma de ${medicamento.nombre} de las ${horaLocal(instante, programacion.zona)} de ${medicamento.persona.nombre}.`,
        fecha,
      }];
    });
  });
}

export async function resurtidos(personaIds: string[], ahora: Date): Promise<Aviso[]> {
  if (!personaIds.length) return [];
  const medicamentos = await prisma.medicamento.findMany({
    where: { personaId: { in: personaIds }, existencias: { not: null } },
    include: { persona: { select: { nombre: true } } },
  });
  return medicamentos.flatMap((medicamento) => {
    const hoy = fechaLocal(ahora, medicamento.zonaHoraria ?? ZONA_PREDETERMINADA);
    if (medicamento.fin && medicamento.fin.toISOString().slice(0, 10) < hoy) return [];
    const dias = diasRestantes(Number(medicamento.existencias), horariosDesdeTexto(medicamento.horario).length);
    if (dias === null || !requiereResurtido(dias, medicamento.umbralResurtidoDias)) return [];
    const cuando = dias === 0 ? 'ya no tiene existencias' : dias === 1 ? 'alcanza para 1 día' : `alcanza para ${dias} días`;
    return [{
      id: `resurtido-${medicamento.id}-${dias}`,
      tipo: 'resurtido',
      familiarID: medicamento.personaId,
      familiarNombre: medicamento.persona.nombre,
      medicamentoID: medicamento.id,
      titulo: 'Resurtir medicamento',
      mensaje: `${medicamento.nombre} de ${medicamento.persona.nombre} ${cuando}. Conviene resurtirlo.`,
      fecha: isoSinMilisegundos(ahora),
    }];
  });
}

export async function avisos(usuarioId: string, ahora = new Date()) {
  const personaIds = await personasConMedicamentos(usuarioId);
  const lista = [
    ...await tomasSinRegistrar(personaIds, ahora),
    ...await resurtidos(personaIds, ahora),
  ];
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
