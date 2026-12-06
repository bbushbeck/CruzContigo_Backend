import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { prisma } from '../../database/cliente';
import { HttpError } from './http-error';
import { expiracionSesionMs } from '../../modules/auth/auth.service';

export type Sesion = { usuarioId: string; sesionId: string; dispositivo: string | null };

export function dispositivoDe(req: Request): string | null {
  const texto = (req.header('x-dispositivo') || req.header('user-agent') || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return texto ? texto.slice(0, 80) : null;
}

export async function sesionAutenticada(req: Request): Promise<Sesion | undefined> {
  const [tipo, token] = (req.header('authorization') ?? '').split(' ');
  if (!tipo && !token) return undefined;
  if (tipo?.toLowerCase() !== 'bearer' || !token) throw new HttpError(401, 'Sesión inválida');

  const refreshTokenHash = createHash('sha256').update(token).digest('hex');
  const sesion = await prisma.sesionDispositivo.findFirst({
    where: { refreshTokenHash, revocadaEn: null, usuario: { eliminadoEn: null } },
    select: { id: true, usuarioId: true, nombreDispositivo: true, ultimoAcceso: true },
  });

  if (!sesion) throw new HttpError(401, 'Sesión inválida o vencida');
  const ahora = new Date();
  if (ahora.getTime() - (sesion.ultimoAcceso?.getTime() ?? 0) > expiracionSesionMs) {
    await prisma.sesionDispositivo.update({ where: { id: sesion.id }, data: { revocadaEn: ahora } });
    throw new HttpError(401, 'La sesión expiró. Vuelve a iniciar sesión');
  }
  const dispositivo = dispositivoDe(req);
  const cambios: { nombreDispositivo?: string; ultimoAcceso?: Date } = {};
  if (!sesion.nombreDispositivo && dispositivo) cambios.nombreDispositivo = dispositivo;
  const pasiva = req.header('x-actividad')?.toLowerCase() === 'pasiva';
  if (!pasiva && (!sesion.ultimoAcceso || ahora.getTime() - sesion.ultimoAcceso.getTime() > 60_000)) cambios.ultimoAcceso = ahora;
  if (Object.keys(cambios).length) await prisma.sesionDispositivo.update({ where: { id: sesion.id }, data: cambios });
  return { usuarioId: sesion.usuarioId, sesionId: sesion.id, dispositivo };
}

export async function usuarioAutenticado(req: Request): Promise<string | undefined> {
  return (await sesionAutenticada(req))?.usuarioId;
}

export async function requerirSesion(req: Request): Promise<Sesion> {
  const sesion = await sesionAutenticada(req);
  if (!sesion) throw new HttpError(401, 'Inicia sesión para continuar');
  return sesion;
}

export async function requerirUsuario(req: Request): Promise<string> {
  return (await requerirSesion(req)).usuarioId;
}
