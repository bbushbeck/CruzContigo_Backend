-- Apellidos y notas de la persona cuidada. nombre conserva el nombre completo; apellidos permite separarlo sin adivinar.
ALTER TABLE persona_cuidada
  ADD COLUMN apellidos VARCHAR(60) NULL AFTER nombre,
  ADD COLUMN notas VARCHAR(500) NULL AFTER foto_url;
