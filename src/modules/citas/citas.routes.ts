import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { requerirAcceso } from '../../common/utils/permisos';
import { idSchema } from '../personas/personas.schema';
import { citaSchema } from './citas.schema';
import * as citas from './citas.service';

export const citasRouter = Router({ mergeParams: true });

citasRouter.get<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId);
  res.json(await citas.listar(personaId));
});

citasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  res.status(201).json(await citas.crear(usuarioId, personaId, citaSchema.parse(req.body)));
});

citasRouter.put<{ id: string; citaId: string }>('/:citaId', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  res.json(await citas.actualizar(personaId, idSchema.parse(req.params.citaId), citaSchema.parse(req.body)));
});
