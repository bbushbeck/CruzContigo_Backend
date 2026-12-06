import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';

const databaseURL = process.env.TEST_DATABASE_URL;
if (!databaseURL) throw new Error('Define TEST_DATABASE_URL con una base MySQL local terminada en _test');
const target = new URL(databaseURL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || !target.pathname.endsWith('_test')) {
  throw new Error('Las pruebas requieren una base local cuyo nombre termine en _test');
}
process.env.DATABASE_URL = databaseURL;
process.env.DB_CA_PATH = '';
process.env.OTP_HMAC_SECRET = randomBytes(32).toString('hex');

export type Usuario = { id: string; token: string; nombre: string };

export function crearUsuario(nombre: string): Usuario {
  return { id: randomUUID(), token: randomBytes(32).toString('base64url'), nombre };
}

export async function entorno(usuarios: Usuario[]) {
  const { prisma } = await import('../src/database/cliente');
  for (const u of usuarios) {
    await prisma.usuario.create({ data: { id: u.id, telefono: `+52${randomInt(1_000_000_000, 2_000_000_000)}`, nombre: u.nombre } });
    await prisma.sesionDispositivo.create({
      data: { usuarioId: u.id, plataforma: 'ios', refreshTokenHash: createHash('sha256').update(u.token).digest('hex'), ultimoAcceso: new Date() },
    });
  }
  const { crearApp } = await import('../src/app');
  const server: Server = crearApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseURL = `http://127.0.0.1:${address.port}`;

  async function request(path: string, method = 'GET', body?: unknown, quien?: Usuario, extra: Record<string, string> = {}) {
    const response = await fetch(baseURL + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(quien ? { Authorization: `Bearer ${quien.token}` } : {}), ...extra },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const texto = await response.text();
    return { status: response.status, data: texto ? JSON.parse(texto) : null };
  }

  async function cerrar(personaIds: string[]) {
    try {
      await prisma.personaCuidada.deleteMany({ where: { id: { in: personaIds } } });
      await prisma.usuario.deleteMany({ where: { id: { in: usuarios.map((u) => u.id) } } });
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await prisma.$disconnect();
    }
  }

  return { prisma, request, cerrar };
}

export function zonaAlMediodia(ahora = new Date()) {
  for (let desfase = -14; desfase <= 12; desfase++) {
    const zona = desfase === 0 ? 'Etc/GMT' : `Etc/GMT${desfase > 0 ? '+' : '-'}${Math.abs(desfase)}`;
    const hora = Number(new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', hour: '2-digit' }).format(ahora));
    if (hora === 12) return zona;
  }
  throw new Error('No se encontró una zona con mediodía');
}
