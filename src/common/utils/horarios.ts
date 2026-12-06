const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIA_MS = 24 * 60 * 60 * 1000;

export function zonaValida(zona: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

export function horariosDesdeTexto(texto: string | null | undefined): string[] {
  if (!texto) return [];
  return texto.split(',').map((h) => h.trim()).filter((h) => HORA.test(h));
}

export function horariosATexto(horarios: string[]): string | null {
  const unicos = [...new Set(horarios)].sort();
  return unicos.length ? unicos.join(',') : null;
}

function partesEnZona(instante: Date, zona: string) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instante);
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value);
  return {
    anio: valor('year'),
    mes: valor('month'),
    dia: valor('day'),
    hora: valor('hour'),
    minuto: valor('minute'),
    segundo: valor('second'),
  };
}

function desfaseMs(instante: Date, zona: string) {
  const p = partesEnZona(instante, zona);
  const comoUTC = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  return comoUTC - Math.floor(instante.getTime() / 1000) * 1000;
}

export function fechaLocal(instante: Date, zona: string) {
  const p = partesEnZona(instante, zona);
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
}

export function instanteLocal(fecha: string, hora: string, zona: string) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const [h, m] = hora.split(':').map(Number);
  const local = Date.UTC(anio, mes - 1, dia, h, m);
  let instante = local - desfaseMs(new Date(local), zona);
  instante = local - desfaseMs(new Date(instante), zona);
  return new Date(instante);
}

function sumarDias(fecha: string, dias: number) {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

export type Programacion = {
  horarios: string[];
  zona: string;
  inicio: string;
  fin: string | null;
};

export function tomasProgramadas(programacion: Programacion, desde: Date, hasta: Date): Date[] {
  if (!programacion.horarios.length || hasta < desde) return [];
  const primero = sumarDias(fechaLocal(desde, programacion.zona), -1);
  const ultimo = sumarDias(fechaLocal(hasta, programacion.zona), 1);
  const resultado: Date[] = [];
  for (let dia = primero; dia <= ultimo; dia = sumarDias(dia, 1)) {
    if (dia < programacion.inicio) continue;
    if (programacion.fin && dia > programacion.fin) break;
    for (const hora of programacion.horarios) {
      const instante = instanteLocal(dia, hora, programacion.zona);
      if (instante >= desde && instante <= hasta) resultado.push(instante);
    }
  }
  return resultado.sort((a, b) => a.getTime() - b.getTime());
}

export const ZONA_PREDETERMINADA = 'America/Mexico_City';

export function horaLocal(instante: Date, zona: string) {
  const p = partesEnZona(instante, zona);
  return `${String(p.hora).padStart(2, '0')}:${String(p.minuto).padStart(2, '0')}`;
}

export function inicioDelDiaLocal(instante: Date, zona: string) {
  return instanteLocal(fechaLocal(instante, zona), '00:00', zona);
}

export function finDelDiaLocal(instante: Date, zona: string) {
  return new Date(instanteLocal(sumarDias(fechaLocal(instante, zona), 1), '00:00', zona).getTime() - 1);
}

export type EstadoRegistro = 'tomada' | 'omitida' | 'pospuesta';
export type EstadoAgenda = EstadoRegistro | 'pendiente' | 'sin_registrar';

export function estadoDeToma(
  programada: Date,
  registro: { estado: EstadoRegistro; registradaEn: Date } | undefined,
  margenMin: number,
  ahora: Date,
): EstadoAgenda {
  if (registro && registro.estado !== 'pospuesta') return registro.estado;
  const referencia = registro ? Math.max(registro.registradaEn.getTime(), programada.getTime()) : programada.getTime();
  if (ahora.getTime() > referencia + margenMin * 60 * 1000) return 'sin_registrar';
  return registro ? 'pospuesta' : 'pendiente';
}

export function diasRestantes(existencias: number | null, tomasPorDia: number): number | null {
  if (existencias === null || !Number.isFinite(existencias)) return null;
  return Math.floor(Math.max(existencias, 0) / Math.max(tomasPorDia, 1));
}

export function requiereResurtido(dias: number | null, umbral: number) {
  return dias !== null && dias <= umbral;
}
