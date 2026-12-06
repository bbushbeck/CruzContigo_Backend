import type { AlertaAyuda } from '@prisma/client';
import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import { miembroVigente, requerirAcceso } from '../../common/utils/permisos';
import { telefonoEnmascarado, usuariosPorId } from '../accesos/accesos.service';
import type { AlertaDto } from './alertas.schema';

type Usuario = { nombre: string; telefono: string };

export const destinos: Record<AlertaAyuda['destino'], string> = {
  emergencias: 'al 911',
  cruz_roja: 'a Cruz Roja',
  persona: 'a la persona cuidada',
  contacto: 'a un contacto de emergencia',
};

function nombreDe(usuario: Usuario | undefined) {
  return usuario?.nombre || telefonoEnmascarado(usuario?.telefono) || 'Integrante de la red';
}

function aRespuesta(alerta: AlertaAyuda, usuarios: Map<string, Usuario>, usuarioId: string) {
  return {
    id: alerta.id,
    familiarID: alerta.personaId,
    destino: alerta.destino,
    detalle: alerta.detalle,
    creadaPor: nombreDe(usuarios.get(alerta.creadaPor)),
    esTuya: alerta.creadaPor === usuarioId,
    ubicacion: alerta.latitud !== null && alerta.longitud !== null
      ? { latitud: Number(alerta.latitud), longitud: Number(alerta.longitud), precision: alerta.precision }
      : null,
    estado: alerta.estado,
    atendidaPor: alerta.atendidaPor ? nombreDe(usuarios.get(alerta.atendidaPor)) : null,
    atendidaEn: alerta.atendidaEn ? isoSinMilisegundos(alerta.atendidaEn) : null,
    creadaEn: isoSinMilisegundos(alerta.creadoEn),
  };
}

async function respuestas(alertas: AlertaAyuda[], usuarioId: string) {
  const usuarios = await usuariosPorId(alertas.flatMap((a) => [a.creadaPor, ...(a.atendidaPor ? [a.atendidaPor] : [])]));
  return alertas.map((a) => aRespuesta(a, usuarios, usuarioId));
}

export async function crear(personaId: string, usuarioId: string, datos: AlertaDto) {
  await requerirAcceso(personaId, usuarioId);
  const alerta = await prisma.alertaAyuda.create({
    data: {
      personaId,
      creadaPor: usuarioId,
      destino: datos.destino,
      detalle: datos.detalle ?? null,
      latitud: datos.ubicacion?.latitud ?? null,
      longitud: datos.ubicacion?.longitud ?? null,
      precision: datos.ubicacion?.precision ?? null,
    },
  });
  const notificados = await prisma.miembroRed.count({
    where: { personaId, ...miembroVigente(), rol: { not: 'profesional' }, usuarioId: { not: usuarioId } },
  });
  return { alerta: (await respuestas([alerta], usuarioId))[0], notificados };
}

export async function listar(personaId: string, usuarioId: string) {
  await requerirAcceso(personaId, usuarioId);
  const alertas = await prisma.alertaAyuda.findMany({
    where: { personaId },
    orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
    take: 100,
  });
  return respuestas(alertas, usuarioId);
}

export async function atender(personaId: string, usuarioId: string, alertaId: string) {
  await requerirAcceso(personaId, usuarioId);
  const { count } = await prisma.alertaAyuda.updateMany({
    where: { id: alertaId, personaId, estado: 'enviada' },
    data: { estado: 'atendida', atendidaPor: usuarioId, atendidaEn: new Date() },
  });
  const alerta = await prisma.alertaAyuda.findFirst({ where: { id: alertaId, personaId } });
  if (!alerta) throw new HttpError(404, 'Alerta no encontrada para esta persona');
  const [respuesta] = await respuestas([alerta], usuarioId);
  if (!count) throw new HttpError(409, `Esta alerta ya la atendió ${respuesta.atendidaPor ?? 'alguien de la red'}`);
  return respuesta;
}
