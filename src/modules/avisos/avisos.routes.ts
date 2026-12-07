import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import * as servicio from './avisos.service';

export const avisosRouter = Router();

avisosRouter.get('/', async (req, res) => {
  const usuarioId = await requerirUsuario(req);
  res.set('Cache-Control', 'no-store').json(await servicio.avisos(usuarioId));
});
