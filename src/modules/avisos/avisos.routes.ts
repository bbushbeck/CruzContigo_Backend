import { Router } from 'express';
import { requerirUsuario } from '../../common/utils/autenticacion';
import * as avisos from './avisos.service';

export const avisosRouter = Router();

avisosRouter.get('/', async (req, res) => {
  res.json(await avisos.avisos(await requerirUsuario(req)));
});
