import { randomUUID } from 'node:crypto';
import type { AlertaEmergencia, CanalAlerta } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { miembroVigente, requerirAcceso } from '../../common/utils/permisos';
import { telefonoEnmascarado, usuariosPorId } from '../accesos/accesos.service';

type Usuarios = Awaited<ReturnType<typeof usuariosPorId>>;

export const destinos: Record<CanalAlerta, string> = {
  emergencias: 'a emergencias',
  contacto_emergencia: 'a un contacto de emergencia',
  red_cuidado: 'a su red de cuidado',
};

export function nombreDe(usuarios: Usuarios, id: string | null) {
  const usuario = id ? usuarios.get(id) : undefined;
  return usuario?.nombre || telefonoEnmascarado(usuario?.telefono) || 'Alguien de la red';
}

export async function respuestas(alertas: AlertaEmergencia[], usuarioId: string) {
  const usuarios = await usuariosPorId(alertas.flatMap((a) => [a.iniciadaPor, a.atendidaPor]).filter((id): id is string => !!id));
  return alertas.map((alerta) => ({
    id: alerta.id,
    familiarID: alerta.personaId,
    canal: alerta.canal,
    creadaPor: nombreDe(usuarios, alerta.iniciadaPor),
    esTuya: alerta.iniciadaPor === usuarioId,
    estado: alerta.estado,
    estadoReal: alerta.estado === 'enviada' ? 'registrada' : alerta.estado === 'atendida' ? 'confirmada' : alerta.estado,
    atendidaPor: alerta.atendidaPor ? nombreDe(usuarios, alerta.atendidaPor) : null,
    atendidaEn: alerta.cerradaEn ? isoSinMilisegundos(alerta.cerradaEn) : null,
    creadaEn: isoSinMilisegundos(alerta.creadaEn),
  }));
}

export async function crear(usuarioId: string, personaId: string, canal: CanalAlerta, id: string = randomUUID()) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const verificarReintento = (alerta: AlertaEmergencia) => {
    if (alerta.personaId !== miembro.personaId || alerta.iniciadaPor !== usuarioId || alerta.canal !== canal) {
      throw new HttpError(409, 'Identificador de alerta no disponible.');
    }
    return alerta;
  };
  // Un reintento con el mismo UUID no crea otra alerta si se perdió la respuesta HTTP.
  let alerta = await prisma.alertaEmergencia.findUnique({ where: { id } });
  if (alerta) {
    alerta = verificarReintento(alerta);
  } else {
    try {
      alerta = await prisma.alertaEmergencia.create({ data: { id, personaId: miembro.personaId, iniciadaPor: usuarioId, canal } });
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
      const existente = await prisma.alertaEmergencia.findUnique({ where: { id } });
      if (!existente) throw error;
      alerta = verificarReintento(existente);
    }
  }
  const destinatariosDisponibles = await prisma.miembroRed.count({
    where: { personaId: miembro.personaId, ...miembroVigente(), rol: { not: 'profesional' }, usuarioId: { not: usuarioId } },
  });
  const [respuesta] = await respuestas([alerta], usuarioId);
  // El conteo expresa disponibilidad en la red, no entrega ni lectura del aviso.
  return { alerta: respuesta, notificados: destinatariosDisponibles, destinatariosDisponibles };
}

export async function listar(usuarioId: string, personaId: string) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const lista = await prisma.alertaEmergencia.findMany({
    where: { personaId: miembro.personaId },
    orderBy: { creadaEn: 'desc' },
    take: 100,
  });
  return respuestas(lista, usuarioId);
}

export async function atender(usuarioId: string, personaId: string, alertaId: string) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  if (miembro.rol === 'solo_lectura') throw new HttpError(403, 'Tu acceso es solo de lectura.');
  const alerta = await prisma.alertaEmergencia.findFirst({ where: { id: alertaId, personaId: miembro.personaId } });
  if (!alerta) throw new HttpError(404, 'No encontramos esa alerta.');
  if (alerta.iniciadaPor === usuarioId) throw new HttpError(403, 'No puedes confirmar tu propia alerta.');
  const cambio = await prisma.alertaEmergencia.updateMany({
    where: { id: alerta.id, estado: 'enviada' },
    data: { estado: 'atendida', atendidaPor: usuarioId, cerradaEn: new Date() },
  });
  const actual = await prisma.alertaEmergencia.findUniqueOrThrow({ where: { id: alerta.id } });
  if (!cambio.count && !(actual.estado === 'atendida' && actual.atendidaPor === usuarioId)) {
    throw new HttpError(409, 'Esa alerta ya no está pendiente.');
  }
  const [respuesta] = await respuestas([actual], usuarioId);
  return respuesta;
}
