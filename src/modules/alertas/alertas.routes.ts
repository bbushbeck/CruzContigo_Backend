import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import { alertaSchema } from './alertas.schema';
import * as alertas from './alertas.service';

export const alertasRouter = Router({ mergeParams: true });

alertasRouter.get<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await alertas.listar(idSchema.parse(req.params.id), usuarioId));
});

alertasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = alertaSchema.parse(req.body);
  res.status(201).json(await alertas.crear(idSchema.parse(req.params.id), usuarioId, datos));
});

alertasRouter.put<{ id: string; alertaId: string }>('/:alertaId/atender', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await alertas.atender(idSchema.parse(req.params.id), usuarioId, idSchema.parse(req.params.alertaId)));
});
