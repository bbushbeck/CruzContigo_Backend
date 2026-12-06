import { prisma } from '../../database/cliente';
import { HttpError } from '../../common/utils/http-error';
import { isoSinMilisegundos } from '../../common/utils/fechas';
import type { Sesion } from '../../common/utils/autenticacion';

export async function listar(sesion: Sesion) {
  const sesiones = await prisma.sesionDispositivo.findMany({
    where: { usuarioId: sesion.usuarioId, revocadaEn: null },
    select: { id: true, nombreDispositivo: true, plataforma: true, ultimoAcceso: true },
    orderBy: { ultimoAcceso: 'desc' },
  });
  return sesiones
    .map((s) => ({
      id: s.id,
      dispositivo: s.nombreDispositivo,
      plataforma: s.plataforma,
      ultimoAcceso: s.ultimoAcceso ? isoSinMilisegundos(s.ultimoAcceso) : null,
      esEsta: s.id === sesion.sesionId,
    }))
    .sort((a, b) => Number(b.esEsta) - Number(a.esEsta));
}

export async function cerrar(sesion: Sesion, sesionId: string) {
  if (sesionId === sesion.sesionId) throw new HttpError(400, 'Para salir de este teléfono usa Cerrar sesión');
  const { count } = await prisma.sesionDispositivo.updateMany({
    where: { id: sesionId, usuarioId: sesion.usuarioId, revocadaEn: null },
    data: { revocadaEn: new Date() },
  });
  if (!count) throw new HttpError(404, 'Esa sesión ya no está activa');
}

export async function cerrarLasDemas(sesion: Sesion) {
  await prisma.sesionDispositivo.updateMany({
    where: { usuarioId: sesion.usuarioId, revocadaEn: null, id: { not: sesion.sesionId } },
    data: { revocadaEn: new Date() },
  });
}
