ALTER TABLE `medicamento`
  ADD COLUMN `margen_omision_min` SMALLINT NOT NULL DEFAULT 30 AFTER `umbral_resurtido_dias`;
