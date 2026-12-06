const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const PREFIJO = 'X-CRUZCONTIGO-MEDICAMENTO:1';
const DIA_MS = 24 * 60 * 60 * 1000;

export const ZONA_PREDETERMINADA = 'America/Monterrey';
export const MAXIMO_HORARIOS = 12;

export type Programacion = { horarios: string[]; zona: string };
export type EstadoRegistro = 'tomada' | 'omitida' | 'pospuesta';
export type EstadoAgenda = EstadoRegistro | 'pendiente' | 'sin_registrar';

export function esHora(valor: string) {
  return HORA.test(valor);
}

export function zonaValida(zona: string) {
  if (!zona || zona.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

export function normalizarHorarios(horarios: string[]) {
  return [...new Set(horarios.filter(esHora))].sort().slice(0, MAXIMO_HORARIOS);
}

export function reglaMedicamento(programacion: Programacion) {
  return `${PREFIJO}\r\nTZID:${programacion.zona}\r\nHORAS:${programacion.horarios.join(',')}`;
}

export function leerRegla(regla: string): Programacion | null {
  const partes = regla.split('\r\n');
  if (partes.length !== 3 || partes[0] !== PREFIJO) return null;
  if (!partes[1].startsWith('TZID:') || !partes[2].startsWith('HORAS:')) return null;
  const zona = partes[1].slice(5);
  const horarios = normalizarHorarios(partes[2].slice(6).split(','));
  if (!zonaValida(zona) || !horarios.length) return null;
  return { horarios, zona };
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
  return { anio: valor('year'), mes: valor('month'), dia: valor('day'), hora: valor('hour'), minuto: valor('minute'), segundo: valor('second') };
}

function desfaseMs(instante: Date, zona: string) {
  const p = partesEnZona(instante, zona);
  return Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(instante.getTime() / 1000) * 1000;
}

export function fechaLocal(instante: Date, zona: string) {
  const p = partesEnZona(instante, zona);
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
}

export function instanteLocal(fecha: string, hora: string, zona: string) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const [h, m] = hora.split(':').map(Number);
  const local = Date.UTC(anio, mes - 1, dia, h, m);
  const aproximado = local - desfaseMs(new Date(local), zona);
  return new Date(local - desfaseMs(new Date(aproximado), zona));
}

export function horaLocal(instante: Date, zona: string) {
  const p = partesEnZona(instante, zona);
  return `${String(p.hora).padStart(2, '0')}:${String(p.minuto).padStart(2, '0')}`;
}

export function sumarDias(fecha: string, dias: number) {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

export function tomasDelDia(programacion: Programacion, inicio: string, fin: string | null, ahora: Date) {
  const hoy = fechaLocal(ahora, programacion.zona);
  if (hoy < inicio || (fin !== null && hoy > fin)) return [];
  return programacion.horarios.map((hora) => ({ hora, programadaPara: instanteLocal(hoy, hora, programacion.zona) }));
}

export function estadoDeToma(programada: Date, registro: EstadoRegistro | undefined, margenMin: number, ahora: Date): EstadoAgenda {
  if (registro === 'tomada' || registro === 'omitida') return registro;
  if (ahora.getTime() > programada.getTime() + margenMin * 60 * 1000) return 'sin_registrar';
  return registro ?? 'pendiente';
}
