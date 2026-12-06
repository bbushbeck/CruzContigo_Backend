import { Router } from 'express';
import { dispositivoDe } from '../../common/utils/autenticacion';
import { exigirLimites, type Limite } from '../../common/utils/limite';
import * as auth from './auth.service';
import { solicitarCodigoSchema, verificarCodigoSchema, actualizarRolSchema } from './auth.schema';

export const authRouter = Router();

const MINUTO = 60 * 1000;
const MENSAJE_LIMITE = 'Demasiados intentos. Espera un momento y vuelve a intentarlo.';

export const limitesAuth = {
  codigoPorTelefono: { nombre: 'codigo-telefono', maximo: 1, ventanaMs: MINUTO },
  codigosPorTelefonoHora: { nombre: 'codigo-telefono-hora', maximo: 5, ventanaMs: 60 * MINUTO },
  codigosPorIP: { nombre: 'codigo-ip', maximo: 30, ventanaMs: 15 * MINUTO },
  verificacionesPorIP: { nombre: 'verificar-ip', maximo: 60, ventanaMs: 15 * MINUTO },
} satisfies Record<string, Limite>;

const ipDe = (ip: string | undefined) => ip ?? 'desconocida';

authRouter.post('/phone/request-code', async (req, res) => {
  const { phoneNumber } = solicitarCodigoSchema.parse(req.body);
  const telefono = auth.telefonoValido(phoneNumber);
  exigirLimites(res, [
    [limitesAuth.codigosPorIP, ipDe(req.ip)],
    [limitesAuth.codigoPorTelefono, telefono],
    [limitesAuth.codigosPorTelefonoHora, telefono],
  ], MENSAJE_LIMITE);
  res.json(await auth.solicitarCodigo(phoneNumber));
});

authRouter.post('/phone/verify-code', async (req, res) => {
  const datos = verificarCodigoSchema.parse(req.body);
  exigirLimites(res, [[limitesAuth.verificacionesPorIP, ipDe(req.ip)]], MENSAJE_LIMITE);
  res.json(await auth.verificarCodigo(datos.challengeId, datos.code, dispositivoDe(req)));
});

authRouter.put('/rol-preferido', async (req, res) => {
  const { rolPreferido } = actualizarRolSchema.parse(req.body);
  res.json(await auth.actualizarRolPreferido(req.header('authorization'), rolPreferido));
});

authRouter.delete('/logout', async (req, res) => {
  await auth.cerrarSesion(req.header('authorization'));
  res.status(204).end();
});
