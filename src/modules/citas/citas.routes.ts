import { Router } from 'express';
import { usuarioDeSesion } from '../auth/auth.service';
import { idSchema } from '../personas/personas.schema';
import { citaSchema } from './citas.schema';
import * as citas from './citas.service';

export const citasRouter = Router({ mergeParams: true });

citasRouter.get<{ id: string }>('/', async (req, res) => {
  const usuarioId = await usuarioDeSesion(req.header('authorization'));
  res.json(await citas.listar(idSchema.parse(req.params.id), usuarioId));
});

citasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await usuarioDeSesion(req.header('authorization'));
  res.status(201).json(await citas.crear(usuarioId, idSchema.parse(req.params.id), citaSchema.parse(req.body)));
});

citasRouter.put<{ id: string; citaId: string }>('/:citaId', async (req, res) => {
  const usuarioId = await usuarioDeSesion(req.header('authorization'));
  res.json(await citas.actualizar(
    usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.citaId), citaSchema.parse(req.body),
  ));
});
