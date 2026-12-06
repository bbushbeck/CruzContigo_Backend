import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { idSchema } from '../personas/personas.schema';
import { estadoTareaSchema, tareaSchema } from './tareas.schema';
import * as tareas from './tareas.service';

export const tareasRouter = Router({ mergeParams: true });

tareasRouter.get<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.json(await tareas.listar(usuarioId, idSchema.parse(req.params.id)));
});

tareasRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = tareaSchema.parse(req.body);
  res.status(201).json(await tareas.crear(usuarioId, idSchema.parse(req.params.id), datos));
});

tareasRouter.put<{ id: string; tareaId: string }>('/:tareaId', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = tareaSchema.parse(req.body);
  res.json(await tareas.actualizar(usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.tareaId), datos));
});

tareasRouter.put<{ id: string; tareaId: string }>('/:tareaId/estado', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const { estado } = estadoTareaSchema.parse(req.body);
  res.json(await tareas.cambiarEstado(usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.tareaId), estado));
});

tareasRouter.delete<{ id: string; tareaId: string }>('/:tareaId', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  await tareas.eliminar(usuarioId, idSchema.parse(req.params.id), idSchema.parse(req.params.tareaId));
  res.status(204).end();
});
