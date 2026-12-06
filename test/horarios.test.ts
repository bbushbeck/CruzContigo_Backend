import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  diasRestantes, estadoDeToma, requiereResurtido, fechaLocal, finDelDiaLocal, horaLocal, horariosATexto, horariosDesdeTexto, inicioDelDiaLocal,
  instanteLocal, tomasProgramadas, zonaValida,
} from '../src/common/utils/horarios';

describe('Horarios de medicamentos (RF-19)', () => {
  it('convierte una hora local a UTC según la zona', () => {
    assert.equal(instanteLocal('2026-12-06', '08:00', 'America/Monterrey').toISOString(), '2026-12-06T14:00:00.000Z');
    assert.equal(instanteLocal('2026-07-01', '08:00', 'America/Tijuana').toISOString(), '2026-07-01T15:00:00.000Z');
    assert.equal(instanteLocal('2026-01-01', '23:30', 'UTC').toISOString(), '2026-01-01T23:30:00.000Z');
  });

  it('obtiene la fecha local de un instante', () => {
    assert.equal(fechaLocal(new Date('2026-12-07T03:00:00Z'), 'America/Monterrey'), '2026-12-06');
    assert.equal(fechaLocal(new Date('2026-12-07T03:00:00Z'), 'UTC'), '2026-12-07');
  });

  it('normaliza la lista de horarios', () => {
    assert.equal(horariosATexto(['20:00', '08:00', '08:00']), '08:00,20:00');
    assert.equal(horariosATexto([]), null);
    assert.deepEqual(horariosDesdeTexto('08:00,20:00'), ['08:00', '20:00']);
    assert.deepEqual(horariosDesdeTexto('08:00'), ['08:00']);
    assert.deepEqual(horariosDesdeTexto(null), []);
  });

  it('valida zonas horarias IANA', () => {
    assert.equal(zonaValida('America/Mexico_City'), true);
    assert.equal(zonaValida('Marte/Olympus'), false);
  });

  it('genera las tomas dentro del rango y respeta inicio y fin', () => {
    const tomas = tomasProgramadas(
      { horarios: ['08:00', '20:00'], zona: 'America/Monterrey', inicio: '2026-12-05', fin: '2026-12-06' },
      new Date('2026-12-04T00:00:00Z'),
      new Date('2026-12-08T00:00:00Z'),
    );
    assert.deepEqual(tomas.map((t) => t.toISOString()), [
      '2026-12-05T14:00:00.000Z',
      '2026-12-06T02:00:00.000Z',
      '2026-12-06T14:00:00.000Z',
      '2026-12-07T02:00:00.000Z',
    ]);
  });

  it('sin horarios no genera tomas', () => {
    assert.deepEqual(tomasProgramadas(
      { horarios: [], zona: 'UTC', inicio: '2026-01-01', fin: null },
      new Date('2026-01-01T00:00:00Z'), new Date('2026-01-02T00:00:00Z'),
    ), []);
  });
});

describe('Estado de cada toma programada (HU-18, RF-22)', () => {
  const programada = new Date('2026-12-06T14:00:00Z');
  const minutos = (n: number) => new Date(programada.getTime() + n * 60 * 1000);

  it('una toma sin registro queda pendiente dentro del margen y sin registrar después', () => {
    assert.equal(estadoDeToma(programada, undefined, 30, minutos(10)), 'pendiente');
    assert.equal(estadoDeToma(programada, undefined, 30, minutos(31)), 'sin_registrar');
  });

  it('una toma registrada conserva su estado aunque pase el margen', () => {
    assert.equal(estadoDeToma(programada, { estado: 'tomada', registradaEn: minutos(5) }, 30, minutos(300)), 'tomada');
    assert.equal(estadoDeToma(programada, { estado: 'omitida', registradaEn: minutos(5) }, 30, minutos(300)), 'omitida');
  });

  it('una toma pospuesta vuelve a avisar si pasa el margen desde que se pospuso', () => {
    const pospuesta = { estado: 'pospuesta' as const, registradaEn: minutos(20) };
    assert.equal(estadoDeToma(programada, pospuesta, 30, minutos(45)), 'pospuesta');
    assert.equal(estadoDeToma(programada, pospuesta, 30, minutos(51)), 'sin_registrar');
  });

  it('calcula los límites del día y la hora local', () => {
    const instante = new Date('2026-12-06T20:00:00Z');
    assert.equal(inicioDelDiaLocal(instante, 'America/Monterrey').toISOString(), '2026-12-06T06:00:00.000Z');
    assert.equal(finDelDiaLocal(instante, 'America/Monterrey').toISOString(), '2026-12-07T05:59:59.999Z');
    assert.equal(horaLocal(instante, 'America/Monterrey'), '14:00');
  });
});

describe('Inventario de medicamentos (HU-21)', () => {
  it('calcula los días de tratamiento según las tomas por día', () => {
    assert.equal(diasRestantes(20, 2), 10);
    assert.equal(diasRestantes(5, 2), 2);
    assert.equal(diasRestantes(7, 0), 7);
    assert.equal(diasRestantes(0, 3), 0);
    assert.equal(diasRestantes(null, 2), null);
  });

  it('avisa cuando los días restantes llegan al umbral', () => {
    assert.equal(requiereResurtido(5, 5), true);
    assert.equal(requiereResurtido(6, 5), false);
    assert.equal(requiereResurtido(null, 5), false);
  });
});
