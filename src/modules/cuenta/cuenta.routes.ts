import { Router } from 'express';
import { usuarioDeSesion } from '../auth/auth.service';
import * as cuenta from './cuenta.service';

export const cuentaRouter = Router();

cuentaRouter.get('/datos', async (req, res) => {
  const usuarioId = await usuarioDeSesion(req.header('authorization'));
  res.json(await cuenta.exportarDatos(usuarioId));
});

cuentaRouter.delete('/', async (req, res) => {
  const usuarioId = await usuarioDeSesion(req.header('authorization'));
  await cuenta.eliminarCuenta(usuarioId);
  res.status(204).end();
});
