import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { prisma } from '../../database/cliente';
import { env } from '../../config/env';
import { HttpError } from '../../common/utils/http-error';

const expiracionOtp = 5 * 60 * 1000;
// RNF-01: la sesión expira tras 15 minutos de inactividad; el token deja de ser válido.
export const expiracionSesionMs = 15 * 60 * 1000;

function hashOtp(challengeId: string, code: string) {
  return createHmac('sha256', env.OTP_HMAC_SECRET).update(`${challengeId}:${code}`).digest('hex');
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function telefonoValido(phoneNumber: string) {
  const digitos = phoneNumber.replace(/\D/g, '');
  if (digitos.length === 10) return `+52${digitos}`;
  if (phoneNumber.trim().startsWith('+') && digitos.length >= 11 && digitos.length <= 15) return `+${digitos}`;
  throw new HttpError(400, 'Número telefónico inválido');
}

export async function solicitarCodigo(phoneNumber: string) {
  const telefono = telefonoValido(phoneNumber);
  const challengeId = randomUUID();
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  const expiraEn = new Date(Date.now() + expiracionOtp);

  await prisma.$transaction([
    prisma.verificacionOtp.deleteMany({ where: { telefono, verificadoEn: null } }),
    prisma.verificacionOtp.create({
      data: {
        id: challengeId,
        telefono,
        codigoHash: hashOtp(challengeId, code),
        expiraEn,
      },
    }),
  ]);

  // Sustituir por el proveedor SMS cuando se configure producción.
  console.log(`Código para ${telefono}: ${code}`);
  void reenviarCodigo(telefono, code, expiraEn);
  return { challengeId };
}

/** Publica el código en otp-relay para que llegue al teléfono. Si falla, el código sigue en la terminal. */
async function reenviarCodigo(telefono: string, codigo: string, expiraEn: Date) {
  if (!env.OTP_RELAY_URL) return;
  try {
    const respuesta = await fetch(`${env.OTP_RELAY_URL}/codigos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OTP_RELAY_SECRET ?? ''}` },
      signal: AbortSignal.timeout(2000),
      body: JSON.stringify({ telefono, codigo, expiraEn: expiraEn.getTime() }),
    });
    if (!respuesta.ok) console.warn(`otp-relay rechazó el código (error ${respuesta.status})`);
  } catch {
    console.warn('otp-relay no respondió; el código solo quedó en la terminal');
  }
}

export async function verificarCodigo(challengeId: string, code: string) {
  const otp = await prisma.verificacionOtp.findUnique({ where: { id: challengeId } });
  if (!otp || otp.verificadoEn || otp.expiraEn <= new Date() || otp.intentos >= 5) {
    throw new HttpError(400, 'Código inválido o expirado');
  }

  const esperado = Buffer.from(otp.codigoHash, 'hex');
  const recibido = Buffer.from(hashOtp(challengeId, code), 'hex');
  if (!timingSafeEqual(esperado, recibido)) {
    await prisma.verificacionOtp.update({ where: { id: challengeId }, data: { intentos: { increment: 1 } } });
    throw new HttpError(400, 'Código inválido o expirado');
  }

  const token = randomBytes(32).toString('base64url');
  const user = await prisma.$transaction(async (tx) => {
    await tx.verificacionOtp.update({ where: { id: challengeId }, data: { verificadoEn: new Date() } });
    const usuario = await tx.usuario.upsert({
      where: { telefono: otp.telefono },
      create: { telefono: otp.telefono, nombre: '', rolPreferido: 'cuidador' },
      update: { eliminadoEn: null },
    });
    await tx.sesionDispositivo.create({
      data: {
        usuarioId: usuario.id,
        plataforma: 'ios',
        refreshTokenHash: hashToken(token),
        ultimoAcceso: new Date(),
      },
    });
    return usuario;
  });

  return { token, user: { id: user.id, phoneNumber: user.telefono } };
}

export async function usuarioDeSesion(authorization?: string) {
  const token = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorization ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Inicia sesión para continuar');

  const sesion = await prisma.sesionDispositivo.findFirst({
    where: { refreshTokenHash: hashToken(token), revocadaEn: null, usuario: { eliminadoEn: null } },
    select: { id: true, usuarioId: true, ultimoAcceso: true },
  });
  if (!sesion) throw new HttpError(401, 'La sesión expiró. Vuelve a iniciar sesión');

  const ahora = new Date();
  const inactivaMs = ahora.getTime() - (sesion.ultimoAcceso?.getTime() ?? 0);
  if (inactivaMs > expiracionSesionMs) {
    // Se revoca para que el token no pueda reutilizarse.
    await prisma.sesionDispositivo.update({ where: { id: sesion.id }, data: { revocadaEn: ahora } });
    throw new HttpError(401, 'La sesión expiró. Vuelve a iniciar sesión');
  }

  await prisma.sesionDispositivo.update({ where: { id: sesion.id }, data: { ultimoAcceso: ahora } });
  return sesion.usuarioId;
}

export async function actualizarRolPreferido(authorization: string | undefined, rolPreferido: 'cuidador' | 'recibe_cuidados') {
  const usuarioId = await usuarioDeSesion(authorization);
  await prisma.usuario.update({ where: { id: usuarioId }, data: { rolPreferido } });
  return { rolPreferido };
}

export async function cerrarSesion(authorization?: string) {
  const [tipo, token] = (authorization ?? '').split(' ');
  if (tipo?.toLowerCase() !== 'bearer' || !token) throw new HttpError(401, 'Token requerido');

  await prisma.sesionDispositivo.updateMany({
    where: { refreshTokenHash: hashToken(token), revocadaEn: null },
    data: { revocadaEn: new Date() },
  });
}
