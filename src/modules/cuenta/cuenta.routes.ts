import { Router } from 'express';
import { usuarioDeSesion } from '../auth/auth.service';
import { requerirSesion } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import * as cuenta from './cuenta.service';
import * as sesiones from './sesiones.service';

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

cuentaRouter.get('/sesiones', async (req, res) => {
  res.json(await sesiones.listar(await requerirSesion(req)));
});

cuentaRouter.delete('/sesiones', async (req, res) => {
  await sesiones.cerrarLasDemas(await requerirSesion(req));
  res.status(204).end();
});

cuentaRouter.delete<{ sesionId: string }>('/sesiones/:sesionId', async (req, res) => {
  const sesion = await requerirSesion(req);
  await sesiones.cerrar(sesion, idSchema.parse(req.params.sesionId));
  res.status(204).end();
});
