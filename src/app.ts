import express from 'express';
import { env } from './config/env';
import { manejadorErrores, rutaNoEncontrada } from './common/filters/errores';
import { accesosRouter } from './modules/accesos/accesos.routes';
import { avisosRouter } from './modules/avisos/avisos.routes';
import { authRouter } from './modules/auth/auth.routes';
import { contactosRouter } from './modules/contactos/contactos.routes';
import { citasRouter } from './modules/citas/citas.routes';
import { cuentaRouter } from './modules/cuenta/cuenta.routes';
import { diarioRouter } from './modules/diario/diario.routes';
import { fichaMedicaRouter } from './modules/ficha-medica/ficha-medica.routes';
import { medicamentosRouter } from './modules/medicamentos/medicamentos.routes';
import { recordatoriosRouter } from './modules/recordatorios/recordatorios.routes';
import { tomasRouter } from './modules/tomas/tomas.routes';
import { tareasRouter } from './modules/tareas/tareas.routes';
import { alertasRouter } from './modules/alertas/alertas.routes';
import { personasRouter } from './modules/personas/personas.routes';
import { invitacionesPersonaRouter, invitacionesRouter, redRouter } from './modules/red/red.routes';

export function crearApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(express.json({ limit: '100kb' }));

  app.get('/salud', (_req, res) => {
    res.json({ estado: 'ok' });
  });

  app.use('/auth', authRouter);
  app.use('/familiares/:id/ficha-medica', fichaMedicaRouter);
  app.use('/familiares/:id/accesos', accesosRouter);
  app.use('/familiares/:id/red', redRouter);
  app.use('/familiares/:id/invitaciones', invitacionesPersonaRouter);
  app.use('/familiares/:id/contactos', contactosRouter);
  app.use('/familiares/:id/citas', citasRouter);
  app.use('/familiares/:id/diario', diarioRouter);
  app.use('/familiares/:id/tareas', tareasRouter);
  app.use('/familiares/:id/alertas', alertasRouter);
  app.use('/familiares/:id/medicamentos', medicamentosRouter);
  app.use('/familiares/:id/medicamentos/:medicamentoId/tomas', tomasRouter);
  app.use('/familiares', personasRouter);
  app.use('/recordatorios', recordatoriosRouter);
  app.use('/avisos', avisosRouter);
  app.use('/cuenta', cuentaRouter);
  app.use('/invitaciones', invitacionesRouter);

  app.use(rutaNoEncontrada);
  app.use(manejadorErrores);

  return app;
}
