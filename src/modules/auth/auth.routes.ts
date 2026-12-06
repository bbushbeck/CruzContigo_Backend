import { Router } from 'express';
import { dispositivoDe } from '../../common/utils/autenticacion';
import * as auth from './auth.service';
import { solicitarCodigoSchema, verificarCodigoSchema, actualizarRolSchema } from './auth.schema';

export const authRouter = Router();

authRouter.post('/phone/request-code', async (req, res) => {
  const { phoneNumber } = solicitarCodigoSchema.parse(req.body);
  res.json(await auth.solicitarCodigo(phoneNumber));
});

authRouter.post('/phone/verify-code', async (req, res) => {
  const datos = verificarCodigoSchema.parse(req.body);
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
