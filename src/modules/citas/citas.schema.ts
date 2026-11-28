import { z } from 'zod';

export const citaSchema = z.object({
  especialista: z.string().trim().min(1, 'Escribe el especialista').max(120),
  especialidad: z.string().trim().max(80).nullish(),
  lugar: z.string().trim().max(1000).nullish(),
  fechaHora: z.string().datetime({ offset: true }).transform((fecha) => new Date(fecha))
    .refine((fecha) => fecha.getUTCFullYear() >= 1000 && fecha.getUTCFullYear() <= 9999, 'Fecha fuera del rango admitido'),
  notas: z.string().trim().max(2000).nullish(),
});

export type CitaDto = z.infer<typeof citaSchema>;
