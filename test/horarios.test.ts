import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fechaLocal, horariosATexto, horariosDesdeTexto, instanteLocal, tomasProgramadas, zonaValida,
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
