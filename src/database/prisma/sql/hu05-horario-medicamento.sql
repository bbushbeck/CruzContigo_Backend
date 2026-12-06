-- HU-05 (RF-19): horario de la toma en formato HH:mm (hora local).
ALTER TABLE medicamento ADD COLUMN horario VARCHAR(5) NULL;
