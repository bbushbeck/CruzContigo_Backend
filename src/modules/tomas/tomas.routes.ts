import { Router } from 'express';
import { z } from 'zod';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import * as tomas from './tomas.service';

const registroSchema = z.object({
  estado: z.enum(['tomada', 'omitida', 'pospuesta']),
  programadaPara: z.string().datetime({ offset: true }).transform((fecha) => new Date(fecha)).optional(),
});

export const tomasRouter = Router({ mergeParams: true });

tomasRouter.get<{ id: string; medicamentoId: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await tomas.historial(usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.medicamentoId)));
});

tomasRouter.get<{ id: string; medicamentoId: string }>('/hoy', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await tomas.hoy(usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.medicamentoId)));
});

tomasRouter.post<{ id: string; medicamentoId: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = registroSchema.parse(req.body);
  res.status(201).json(await tomas.registrar(
    usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.medicamentoId),
    datos.estado, datos.programadaPara,
  ));
});
