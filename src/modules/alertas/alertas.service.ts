import { randomUUID } from 'node:crypto';
import type { AlertaEmergencia, CanalAlerta } from '@prisma/client';
import { prisma } from '../../database/cliente';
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
    atendidaPor: alerta.atendidaPor ? nombreDe(usuarios, alerta.atendidaPor) : null,
    atendidaEn: alerta.cerradaEn ? isoSinMilisegundos(alerta.cerradaEn) : null,
    creadaEn: isoSinMilisegundos(alerta.creadaEn),
  }));
}

export async function crear(usuarioId: string, personaId: string, canal: CanalAlerta) {
  const miembro = await requerirAcceso(personaId, usuarioId);
  const id = randomUUID();
  await prisma.alertaEmergencia.create({ data: { id, personaId: miembro.personaId, iniciadaPor: usuarioId, canal } });
  const alerta = await prisma.alertaEmergencia.findUniqueOrThrow({ where: { id } });
  const notificados = await prisma.miembroRed.count({
    where: { personaId: miembro.personaId, ...miembroVigente(), rol: { not: 'profesional' }, usuarioId: { not: usuarioId } },
  });
  const [respuesta] = await respuestas([alerta], usuarioId);
  return { alerta: respuesta, notificados };
}
