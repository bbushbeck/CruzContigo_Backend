import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../common/utils/http-error';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { requerirAcceso } from '../../common/utils/permisos';
import { idSchema } from '../personas/personas.schema';
import * as tomas from './tomas.service';

const registroSchema = z.object({
  estado: z.enum(['tomada', 'omitida', 'pospuesta']),
  programadaPara: z.string().datetime({ offset: true }).transform((fecha) => new Date(fecha)).optional(),
});

export const tomasRouter = Router({ mergeParams: true });

tomasRouter.get<{ id: string; medicamentoId: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  await requerirAcceso(personaId, usuarioId);
  res.json(await tomas.historial(personaId, idSchema.parse(req.params.medicamentoId)));
});

tomasRouter.post<{ id: string; medicamentoId: string }>('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  const personaId = idSchema.parse(req.params.id);
  const miembro = await requerirAcceso(personaId, usuarioId);
  if (miembro.rol === 'solo_lectura') throw new HttpError(403, 'Tu rol no permite editar esta información');
  const datos = registroSchema.parse(req.body);
  res.status(201).json(await tomas.registrar(
    usuarioId, personaId, idSchema.parse(req.params.medicamentoId),
    datos.estado, datos.programadaPara,
  ));
});
