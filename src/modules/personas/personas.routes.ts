import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { requerirAcceso, requerirGestor } from '../../common/utils/permisos';
import { crearPersonaSchema, idSchema } from './personas.schema';
import * as personas from './personas.service';

export const personasRouter = Router();

personasRouter.get('/', async (req, res) => {
  res.json(await personas.listar(await requerirUsuario(req)));
});

personasRouter.get('/:id', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const id = idSchema.parse(req.params.id);
  await requerirAcceso(id, usuarioId, { profesional: true });
  res.json(await personas.obtener(id, usuarioId));
});

personasRouter.post('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = crearPersonaSchema.parse(req.body);
  res.status(201).json(await personas.crear(datos, usuarioId));
});

personasRouter.put('/:id', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const datos = crearPersonaSchema.parse(req.body);
  const id = idSchema.parse(req.params.id);
  res.json(await personas.actualizar(id, datos, usuarioId));
});

personasRouter.delete('/:id', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const id = idSchema.parse(req.params.id);
  await requerirGestor(id, usuarioId);
  await personas.eliminar(id);
  res.status(204).end();
});
