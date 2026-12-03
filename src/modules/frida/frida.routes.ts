import { Router } from 'express';
import { env } from '../../config/env';
import { requerirUsuario } from '../../common/utils/autenticacion';
import { interpretarSchema, redactarSchema, resumenSchema } from './frida.schema';
import * as frida from './frida.service';

/**
 * /frida: modelo servido por Ollama. Interpreta mensajes (devuelve códigos; la app decide qué
 * consultar y aplica los permisos de siempre) y redacta las respuestas de escucha de Frida.
 */
export const fridaRouter = Router();

fridaRouter.get('/estado', async (req, res) => {
  await requerirUsuario(req);
  res.json({ disponible: frida.servidorConfigurado(), modelo: frida.servidorConfigurado() ? env.FRIDA_LLM_MODELO : null });
});

fridaRouter.post('/interpretar', async (req, res) => {
  await requerirUsuario(req);
  res.json(await frida.interpretar(interpretarSchema.parse(req.body)));
});

fridaRouter.post('/resumen', async (req, res) => {
  await requerirUsuario(req);
  res.json(await frida.seleccionarResumen(resumenSchema.parse(req.body).turnos));
});

fridaRouter.post('/redactar', async (req, res) => {
  await requerirUsuario(req);
  res.json(await frida.redactar(redactarSchema.parse(req.body)));
});
