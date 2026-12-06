import { z } from 'zod';

const fechaHora = z.string().datetime({ offset: true }).transform((fecha) => new Date(fecha))
  .refine((fecha) => fecha.getUTCFullYear() >= 2000 && fecha.getUTCFullYear() <= 2100, 'Fecha fuera del rango admitido');

export const tareaSchema = z.object({
  tipo: z.enum(['aseo', 'comida', 'traslado', 'acompanamiento', 'otro']),
  titulo: z.string().trim().min(1, 'Escribe un título').max(120),
  inicio: fechaHora,
  fin: fechaHora.nullish(),
  responsableID: z.string().uuid().nullish(),
}).strict().refine((datos) => !datos.fin || datos.fin >= datos.inicio, {
  message: 'El fin no puede ser antes del inicio',
  path: ['fin'],
});

export const estadoTareaSchema = z.object({
  estado: z.enum(['pendiente', 'en_curso', 'completada', 'cancelada']),
}).strict();

export type TareaDto = z.infer<typeof tareaSchema>;
