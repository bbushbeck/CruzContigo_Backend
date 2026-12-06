import { Router } from 'express';
import { z } from 'zod';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import * as alertas from './alertas.service';

const alertaSchema = z.object({
  canal: z.enum(['emergencias', 'contacto_emergencia', 'red_cuidado']),
  id: idSchema.optional(),
}).strict();

export const alertasRouter = Router({ mergeParams: true });
alertasRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

alertasRouter.get<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await alertas.listar(usuarioId, idSchema.parse(req.params.id)));
});

alertasRouter.put<{ id: string; alertaId: string }>('/:alertaId/atender', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await alertas.atender(usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.alertaId)));
});

alertasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const { canal, id } = alertaSchema.parse(req.body);
  res.status(201).json(await alertas.crear(usuarioId, idSchema.parse(req.params.id), canal, id));
});
