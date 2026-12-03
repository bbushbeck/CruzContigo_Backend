import { z } from 'zod';

const largoMaximoNota = 2000;

export const interpretarSchema = z.object({
  ultimoMensaje: z.string().trim().min(1).max(largoMaximoNota),
  detallesCubiertos: z.array(z.string().max(40)).max(20).default([]),
  respuestasRecientes: z.array(z.string().max(300)).max(4).default([]),
  relatoPrevio: z.string().max(largoMaximoNota).nullish(),
});

export const resumenSchema = z.object({
  turnos: z.array(z.string().max(largoMaximoNota)).min(2).max(60),
});

export const redactarSchema = z.object({
  ultimoMensaje: z.string().trim().min(1).max(largoMaximoNota),
  historial: z.array(z.object({
    deFrida: z.boolean(),
    texto: z.string().max(largoMaximoNota),
  })).max(8).default([]),
  tono: z.enum(['dificil', 'alegre', 'neutral']).default('neutral'),
  enfoque: z.enum(['normal', 'reconocerDetalle', 'reconocerPreocupacion', 'darEspacio']).default('normal'),
  pregunta: z.string().max(200).nullish(),
  respuestaGuia: z.string().max(500),
  recibeCuidados: z.boolean().default(false),
});

export type PedidoRedaccion = z.infer<typeof redactarSchema>;

export type PedidoInterpretacion = z.infer<typeof interpretarSchema>;

export const intenciones = [
  'medicamentos', 'recordatorios', 'contactosEmergencia', 'orientacionCuidado',
  'relato', 'guardarDiario', 'prepararDiario', 'consejoMedico', 'otro',
] as const;

const orientacionSchema = z.object({
  categoria: z.enum(['alimentacion', 'sueno', 'animo', 'incidencia', 'otro', 'ninguno']),
  detalle: z.enum(['hora', 'duracion', 'lugar', 'quePaso', 'comoSeSintio', 'queAyudo', 'quePesa', 'desdeCuando', 'ninguno']),
  tono: z.enum(['dificil', 'alegre', 'neutral']),
  tema: z.enum(['dinero', 'alimentacion', 'familia', 'responsabilidades', 'soledad', 'ninguno']),
  enfoque: z.enum(['normal', 'reconocerDetalle', 'reconocerPreocupacion', 'darEspacio']),
});

/** Lo que devuelve el modelo: solo códigos. El código de la app decide qué hacer con ellos. */
export const interpretacionModeloSchema = z.object({
  intencion: z.enum(intenciones),
  periodo: z.enum(['todos', 'hoy', 'manana', 'proximos']),
  pendientes: z.boolean(),
  accion: z.enum(['consultar', 'abrir']),
  familiar: z.string().max(80).nullable(),
  orientacion: orientacionSchema,
});

export const resumenModeloSchema = z.object({
  seleccion: z.array(z.number().int().positive()).max(60),
});

/** Esquemas JSON que Ollama usa para restringir la salida (equivalen a los @Generable de la app). */
export const esquemaInterpretacionJSON = {
  type: 'object',
  properties: {
    intencion: { type: 'string', enum: [...intenciones] },
    periodo: { type: 'string', enum: ['todos', 'hoy', 'manana', 'proximos'] },
    pendientes: { type: 'boolean' },
    accion: { type: 'string', enum: ['consultar', 'abrir'] },
    familiar: { type: ['string', 'null'] },
    orientacion: {
      type: 'object',
      properties: {
        categoria: { type: 'string', enum: ['alimentacion', 'sueno', 'animo', 'incidencia', 'otro', 'ninguno'] },
        detalle: { type: 'string', enum: ['hora', 'duracion', 'lugar', 'quePaso', 'comoSeSintio', 'queAyudo', 'quePesa', 'desdeCuando', 'ninguno'] },
        tono: { type: 'string', enum: ['dificil', 'alegre', 'neutral'] },
        tema: { type: 'string', enum: ['dinero', 'alimentacion', 'familia', 'responsabilidades', 'soledad', 'ninguno'] },
        enfoque: { type: 'string', enum: ['normal', 'reconocerDetalle', 'reconocerPreocupacion', 'darEspacio'] },
      },
      required: ['categoria', 'detalle', 'tono', 'tema', 'enfoque'],
    },
  },
  required: ['intencion', 'periodo', 'pendientes', 'accion', 'familiar', 'orientacion'],
} as const;

export const esquemaResumenJSON = {
  type: 'object',
  properties: { seleccion: { type: 'array', items: { type: 'integer' } } },
  required: ['seleccion'],
} as const;

export const redaccionModeloSchema = z.object({
  respuesta: z.string().trim().min(1).max(600),
});

export const esquemaRedaccionJSON = {
  type: 'object',
  properties: { respuesta: { type: 'string' } },
  required: ['respuesta'],
} as const;
