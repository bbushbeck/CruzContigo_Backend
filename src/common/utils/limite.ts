import type { Response } from 'express';
import { HttpError } from './http-error';

type Ventana = { conteo: number; reinicia: number };

const ventanas = new Map<string, Ventana>();
const MAXIMO_CLAVES = 10_000;

export type Limite = { nombre: string; maximo: number; ventanaMs: number };

function limpiar(ahora: number) {
  if (ventanas.size < MAXIMO_CLAVES) return;
  for (const [clave, ventana] of ventanas) {
    if (ventana.reinicia <= ahora) ventanas.delete(clave);
  }
}

export function consumir(limite: Limite, clave: string, ahora = Date.now()): number {
  limpiar(ahora);
  const id = `${limite.nombre}:${clave}`;
  const ventana = ventanas.get(id);
  if (!ventana || ventana.reinicia <= ahora) {
    ventanas.set(id, { conteo: 1, reinicia: ahora + limite.ventanaMs });
    return 0;
  }
  if (ventana.conteo >= limite.maximo) return Math.ceil((ventana.reinicia - ahora) / 1000);
  ventana.conteo += 1;
  return 0;
}

export function exigirLimites(res: Response, intentos: [Limite, string][], mensaje: string) {
  const espera = Math.max(0, ...intentos.map(([limite, clave]) => consumir(limite, clave)));
  if (espera > 0) {
    res.setHeader('Retry-After', String(espera));
    throw new HttpError(429, mensaje);
  }
}

export function reiniciarLimites() {
  ventanas.clear();
}
