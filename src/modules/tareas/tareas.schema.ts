import { z } from 'zod';

const fecha = z.string().datetime({ offset: true }).transform((valor) => new Date(valor));

export const tareaSchema = z
  .object({
    tipo: z.enum(['tarea', 'turno']).default('tarea'),
    titulo: z.string({ required_error: 'Escribe un título' }).trim().min(1, 'Escribe un título').max(120),
    detalle: z.string().trim().max(1000, 'El detalle puede tener hasta 1000 caracteres').nullish(),
    responsableID: z.string().uuid('Responsable inválido').toLowerCase().nullish(),
    inicio: fecha,
    fin: fecha.nullish(),
    estado: z.enum(['pendiente', 'en_curso', 'hecha']).default('pendiente'),
  })
  .strict()
  .refine((d) => !d.fin || d.fin > d.inicio, { message: 'El fin debe ser posterior al inicio', path: ['fin'] })
  .refine((d) => d.tipo !== 'turno' || !!d.fin, { message: 'Un turno necesita hora de fin', path: ['fin'] });

export const estadoSchema = z.object({ estado: z.enum(['pendiente', 'en_curso', 'hecha']) }).strict();

export type TareaDto = z.infer<typeof tareaSchema>;
