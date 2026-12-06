import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import { alertaSchema } from './alertas.schema';
import * as alertas from './alertas.service';

export const alertasRouter = Router({ mergeParams: true });

alertasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = alertaSchema.parse(req.body);
  res.status(201).json(await alertas.crear(idSchema.parse(req.params.id), usuarioId, datos));
});
