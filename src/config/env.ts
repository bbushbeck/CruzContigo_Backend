import 'dotenv/config';
import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  OTP_HMAC_SECRET: z.string().min(32),
  DB_CA_PATH: z.string().optional().transform((v) => (v ? v : undefined)),
  // Servidor de Ollama que interpreta los mensajes de Frida. Vacío: la app usa el modelo del iPhone.
  FRIDA_LLM_URL: z.string().optional().transform((v) => (v ? v.replace(/\/+$/, '') : undefined)),
  FRIDA_LLM_MODELO: z.string().min(1).default('qwen3:8b'),
  FRIDA_LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(5500),
  // Servicio otp-relay que reenvía los códigos de verificación a un teléfono. Vacío: solo se imprimen.
  OTP_RELAY_URL: z.string().optional().transform((v) => (v ? v.replace(/\/+$/, '') : undefined)),
  OTP_RELAY_SECRET: z.string().optional(),
});

const resultado = esquema.safeParse(process.env);

if (!resultado.success) {
  console.error('Variables de entorno inválidas:', resultado.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = resultado.data;
