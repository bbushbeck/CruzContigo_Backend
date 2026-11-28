import { Prisma } from '@prisma/client';
import { prisma } from '../../database/cliente';

export async function exportarDatos(usuarioId: string) {
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId } });
  const personas = await prisma.personaCuidada.findMany({
    where: {
      OR: [
        { titularUsuarioId: usuarioId },
        { creadoPor: usuarioId },
        { miembros: { some: { usuarioId } } },
      ],
    },
    include: {
      ficha: true,
      alergias: true,
      padecimientos: true,
      medicamentos: { include: { registrosToma: true } },
      recordatorios: true,
      citas: true,
      contactos: true,
      notasDiario: true,
      miembros: true,
    },
  });
  return {
    exportadoEn: new Date().toISOString(),
    cuenta: {
      id: usuario.id,
      telefono: usuario.telefono,
      nombre: usuario.nombre,
      rolPreferido: usuario.rolPreferido,
      creadoEn: usuario.creadoEn,
    },
    personas,
  };
}

export async function eliminarCuenta(usuarioId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.solicitudArco.create({
      data: { usuarioId, tipo: 'cancelacion', estado: 'resuelta', resueltaEn: new Date() },
    });
    await tx.sesionDispositivo.updateMany({
      where: { usuarioId, revocadaEn: null },
      data: { revocadaEn: new Date() },
    });
    await tx.miembroRed.deleteMany({ where: { usuarioId } });
    await tx.usuario.update({
      where: { id: usuarioId },
      data: {
        telefono: `x${usuarioId.replaceAll('-', '').slice(0, 19)}`,
        nombre: '',
        fotoUrl: null,
        preferenciasNotif: Prisma.JsonNull,
        eliminadoEn: new Date(),
      },
    });
  });
}
