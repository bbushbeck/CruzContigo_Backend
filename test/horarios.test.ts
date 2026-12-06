import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  estadoDeToma, fechaLocal, instanteLocal, leerRegla, normalizarHorarios, reglaMedicamento, sumarDias, tomasDelDia, zonaValida,
} from '../src/common/utils/horarios';

describe('Horarios de medicamentos', () => {
  it('convierte una hora local a UTC según la zona', () => {
    assert.equal(instanteLocal('2026-12-06', '08:00', 'America/Monterrey').toISOString(), '2026-12-06T14:00:00.000Z');
    assert.equal(instanteLocal('2026-07-01', '08:00', 'America/Tijuana').toISOString(), '2026-07-01T15:00:00.000Z');
    assert.equal(instanteLocal('2026-01-01', '23:30', 'UTC').toISOString(), '2026-01-01T23:30:00.000Z');
    assert.equal(instanteLocal('2026-03-29', '10:00', 'Europe/Madrid').toISOString(), '2026-03-29T08:00:00.000Z');
  });

  it('obtiene la fecha local y suma días', () => {
    assert.equal(fechaLocal(new Date('2026-12-07T03:00:00Z'), 'America/Monterrey'), '2026-12-06');
    assert.equal(fechaLocal(new Date('2026-12-07T03:00:00Z'), 'UTC'), '2026-12-07');
    assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  });

  it('normaliza horarios y valida zonas', () => {
    assert.deepEqual(normalizarHorarios(['20:00', '08:00', '08:00', '25:00', '8:00']), ['08:00', '20:00']);
    assert.equal(normalizarHorarios(Array.from({ length: 20 }, (_, i) => `${String(i).padStart(2, '0')}:00`)).length, 12);
    assert.equal(zonaValida('America/Mexico_City'), true);
    assert.equal(zonaValida('Marte/Olympus'), false);
    assert.equal(zonaValida(''), false);
  });

  it('guarda y lee la regla dentro de 255 caracteres', () => {
    const programacion = { horarios: Array.from({ length: 12 }, (_, i) => `${String(i + 10).padStart(2, '0')}:45`), zona: 'America/Argentina/ComodRivadavia' };
    const regla = reglaMedicamento(programacion);
    assert.ok(regla.length <= 255);
    assert.deepEqual(leerRegla(regla), programacion);
    assert.equal(leerRegla('X-CRUZCONTIGO-PROGRAMACION:1\r\nDTSTART:20260101T000000Z'), null);
    assert.equal(leerRegla('X-CRUZCONTIGO-MEDICAMENTO:1\r\nTZID:Marte/Olympus\r\nHORAS:08:00'), null);
    assert.equal(leerRegla('X-CRUZCONTIGO-MEDICAMENTO:1\r\nTZID:UTC\r\nHORAS:'), null);
  });

  it('genera las tomas de hoy y respeta inicio y fin', () => {
    const ahora = new Date('2026-12-06T18:00:00Z');
    const programacion = { horarios: ['08:00', '20:00'], zona: 'America/Monterrey' };
    assert.deepEqual(tomasDelDia(programacion, '2026-12-01', null, ahora).map((t) => [t.hora, t.programadaPara.toISOString()]), [
      ['08:00', '2026-12-06T14:00:00.000Z'],
      ['20:00', '2026-12-07T02:00:00.000Z'],
    ]);
    assert.equal(tomasDelDia(programacion, '2026-12-07', null, ahora).length, 0);
    assert.equal(tomasDelDia(programacion, '2026-12-01', '2026-12-05', ahora).length, 0);
    assert.equal(tomasDelDia(programacion, '2026-12-06', '2026-12-06', ahora).length, 2);
  });

  it('calcula el estado de cada toma con el margen de aviso', () => {
    const programada = new Date('2026-12-06T14:00:00Z');
    const antes = new Date('2026-12-06T14:20:00Z');
    const despues = new Date('2026-12-06T14:31:00Z');
    assert.equal(estadoDeToma(programada, undefined, 30, antes), 'pendiente');
    assert.equal(estadoDeToma(programada, undefined, 30, despues), 'sin_registrar');
    assert.equal(estadoDeToma(programada, 'tomada', 30, despues), 'tomada');
    assert.equal(estadoDeToma(programada, 'omitida', 30, despues), 'omitida');
    assert.equal(estadoDeToma(programada, 'pospuesta', 30, antes), 'pospuesta');
    assert.equal(estadoDeToma(programada, 'pospuesta', 30, despues), 'sin_registrar');
  });
});
