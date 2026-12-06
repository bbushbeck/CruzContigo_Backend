import { z } from 'zod';

export const alertaSchema = z
  .object({
    destino: z.enum(['emergencias', 'cruz_roja', 'persona', 'contacto']),
    detalle: z.string().trim().max(120).nullish(),
    ubicacion: z
      .object({
        latitud: z.number().min(-90).max(90),
        longitud: z.number().min(-180).max(180),
        precision: z.number().int().min(0).max(100_000).nullish(),
      })
      .strict()
      .nullish(),
  })
  .strict();

export type AlertaDto = z.infer<typeof alertaSchema>;
