import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { requerirAcceso } from '../../common/utils/permisos';
import { idSchema } from '../personas/personas.schema';
import { medicamentoSchema } from './medicamentos.schema';
import * as medicamentos from './medicamentos.service';

export const medicamentosRouter = Router({ mergeParams: true });

medicamentosRouter.get<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId);
  res.json(await medicamentos.listar(personaId));
});

medicamentosRouter.post<{ id: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  res.status(201).json(await medicamentos.crear(personaId, medicamentoSchema.parse(req.body)));
});

medicamentosRouter.put<{ id: string; medicamentoId: string }>('/:medicamentoId', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  res.json(await medicamentos.actualizar(
    personaId, idSchema.parse(req.params.medicamentoId), medicamentoSchema.parse(req.body),
  ));
});

medicamentosRouter.delete<{ id: string; medicamentoId: string }>('/:medicamentoId', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId, { edicion: true });
  await medicamentos.eliminar(personaId, idSchema.parse(req.params.medicamentoId));
  res.status(204).end();
});
