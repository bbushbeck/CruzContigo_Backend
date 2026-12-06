import { Router } from 'express';
import { z } from 'zod';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import * as alertas from './alertas.service';

const alertaSchema = z.object({
  canal: z.enum(['emergencias', 'contacto_emergencia', 'red_cuidado']),
}).strict();

export const alertasRouter = Router({ mergeParams: true });

alertasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const { canal } = alertaSchema.parse(req.body);
  res.status(201).json(await alertas.crear(usuarioId, idSchema.parse(req.params.id), canal));
});
