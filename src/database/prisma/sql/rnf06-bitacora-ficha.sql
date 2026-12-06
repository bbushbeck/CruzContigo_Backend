-- RNF-06: dispositivo en la bitácora de la ficha (los triggers de solo inserción están en hu08-hu16-acceso-ficha.sql).
ALTER TABLE bitacora_acceso ADD COLUMN dispositivo VARCHAR(80) NULL AFTER sesion_id;
