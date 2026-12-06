import { prisma } from '../../database/cliente';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { miembroVigente } from '../../common/utils/permisos';
import { estadoDeToma, tomasDelDia } from '../../common/utils/horarios';
import { conHorario, programacionDe } from '../medicamentos/medicamentos.service';

export type Aviso = {
  id: string;
  tipo: 'toma_sin_registrar' | 'alerta_ayuda';
  familiarID: string;
  familiarNombre: string;
  medicamentoID: string | null;
  titulo: string;
  mensaje: string;
  fecha: string;
};

const MARCA_ELIMINADO = '[eliminado]';

export async function membresias(usuarioId: string) {
  return prisma.miembroRed.findMany({
    where: { usuarioId, ...miembroVigente(), rol: { not: 'profesional' } },
    select: { personaId: true, rol: true, permisoFicha: true },
  });
}

export async function tomasSinRegistrar(personaIds: string[], ahora: Date): Promise<Aviso[]> {
  if (!personaIds.length) return [];
  const medicamentos = await prisma.medicamento.findMany({
    where: { personaId: { in: personaIds }, persona: { NOT: { nombre: { startsWith: MARCA_ELIMINADO } } } },
    include: { ...conHorario, persona: { select: { nombre: true } } },
  });
  const pendientes = medicamentos.flatMap((medicamento) => {
    const programacion = programacionDe(medicamento);
    if (!programacion) return [];
    return tomasDelDia(
      programacion,
      medicamento.inicio.toISOString().slice(0, 10),
      medicamento.fin ? medicamento.fin.toISOString().slice(0, 10) : null,
      ahora,
    )
      .filter((toma) => toma.programadaPara <= ahora)
      .map((toma) => ({ medicamento, margenMin: programacion.margenMin, ...toma }));
  });
  if (!pendientes.length) return [];
  const registros = await prisma.registroToma.findMany({
    where: {
      medicamentoId: { in: [...new Set(pendientes.map((p) => p.medicamento.id))] },
      programadaPara: { in: pendientes.map((p) => p.programadaPara) },
    },
    select: { medicamentoId: true, programadaPara: true, estado: true },
  });
  const clave = (medicamentoId: string | null, instante: Date) => `${(medicamentoId ?? '').toLowerCase()}|${instante.getTime()}`;
  const estados = new Map(registros.map((r) => [clave(r.medicamentoId, r.programadaPara), r.estado]));
  return pendientes
    .filter((p) => estadoDeToma(p.programadaPara, estados.get(clave(p.medicamento.id, p.programadaPara)), p.margenMin, ahora) === 'sin_registrar')
    .map((p) => ({
      id: `toma-${p.medicamento.id}-${p.programadaPara.getTime()}`,
      tipo: 'toma_sin_registrar' as const,
      familiarID: p.medicamento.personaId,
      familiarNombre: p.medicamento.persona.nombre,
      medicamentoID: p.medicamento.id,
      titulo: `Toma sin registrar: ${p.medicamento.persona.nombre}`,
      mensaje: `Nadie registró ${p.medicamento.nombre} de las ${p.hora}.`,
      fecha: isoSinMilisegundos(p.programadaPara),
    }));
}

export async function avisos(usuarioId: string, ahora = new Date()) {
  const miembros = await membresias(usuarioId);
  const conMedicamentos = miembros.filter((m) => m.rol !== 'temporal' || m.permisoFicha).map((m) => m.personaId);
  const lista = await tomasSinRegistrar(conMedicamentos, ahora);
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
}
