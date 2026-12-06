import type { Prisma, RolMiembro } from '@prisma/client';
import { prisma } from '../../database/cliente';
import type { Sesion } from './autenticacion';

export type AccionBitacora = 'consultar_ficha' | 'editar_ficha';

const VENTANA_CONSULTA_MS = 15 * 60 * 1000;

type Cliente = Prisma.TransactionClient | typeof prisma;

export async function registrarEnBitacora(
  personaId: string,
  sesion: Sesion,
  rol: RolMiembro,
  accion: AccionBitacora,
  cliente: Cliente = prisma,
) {
  const registro = { personaId, usuarioId: sesion.usuarioId, sesionId: sesion.sesionId, accion };
  if (accion === 'consultar_ficha') {
    const reciente = await cliente.bitacoraAcceso.findFirst({
      where: { ...registro, creadoEn: { gte: new Date(Date.now() - VENTANA_CONSULTA_MS) } },
      select: { id: true },
    });
    if (reciente) return;
  }
  await cliente.bitacoraAcceso.create({ data: { ...registro, rol, dispositivo: sesion.dispositivo } });
}
